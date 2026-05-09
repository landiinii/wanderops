import { useParams, Link } from "wouter";
import {
  useListStagingItems,
  useDiscardStagingItem,
  getListStagingItemsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ChevronLeft,
  Check,
  X,
  AlertTriangle,
  Upload,
  FileUp,
  Loader2,
  FileText,
  Plus,
  Circle,
} from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";

type StepStatus = "pending" | "active" | "complete" | "error";

const STEP_TO_PIPELINE_INDEX: Record<string, number> = {
  "parse-itinerary-step": 1,
  "normalize-itinerary-step": 2,
  "to-staging-rows-step": 3,
};

const PIPELINE_STEPS = [
  {
    id: "prepare",
    title: "Prepare sources",
    detail: "Reading and combining attached files",
  },
  {
    id: "parse",
    title: "Parse itinerary",
    detail: "AI structured extraction",
  },
  {
    id: "normalize",
    title: "Normalize",
    detail: "Shape data for staging",
  },
  {
    id: "rows",
    title: "Build staging rows",
    detail: "Map to review queue format",
  },
  {
    id: "persist",
    title: "Save to buffer",
    detail: "Write staged items for this trip",
  },
] as const;

async function buildRawContentFromFiles(files: File[]): Promise<string> {
  const readFileAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });

  const readFileAsArrayBuffer = (file: File): Promise<ArrayBuffer> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(file);
    });

  const readPdfAsText = async (file: File): Promise<string> => {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const data = await readFileAsArrayBuffer(file);
    const loadingTask = getDocument({ data, disableWorker: true });
    const pdf = await loadingTask.promise;
    const pages: string[] = [];
    for (let pageIndex = 1; pageIndex <= pdf.numPages; pageIndex += 1) {
      const page = await pdf.getPage(pageIndex);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .trim();
      if (pageText) pages.push(pageText);
    }
    return pages.join("\n\n");
  };

  const chunks = await Promise.all(
    files.map(async (file) => {
      const isPdf =
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      try {
        const content = isPdf ? await readPdfAsText(file) : await readFileAsText(file);
        return `# ${file.name}\n${content}`;
      } catch {
        return `# ${file.name}\n[Could not extract text from file contents]`;
      }
    }),
  );
  return chunks.filter(Boolean).join("\n\n---\n\n");
}

function stepIdFromMastraChunk(chunk: Record<string, unknown>): string | undefined {
  const p = chunk.payload as Record<string, unknown> | undefined;
  if (!p) return undefined;
  const step = p.step as Record<string, unknown> | undefined;
  if (typeof step?.id === "string") return step.id;
  if (typeof p.stepId === "string") return p.stepId;
  if (typeof p.id === "string" && String(p.id).includes("step")) return p.id;
  return undefined;
}

function inferMastraStepPhase(chunk: Record<string, unknown>): "start" | "result" | undefined {
  const t = typeof chunk.type === "string" ? chunk.type.toLowerCase() : "";
  if (t.includes("step-start") || t.includes("step_start")) return "start";
  if (t.includes("step-result") || t.includes("step_result") || t.includes("step-finish")) return "result";
  return undefined;
}

function bumpPipelineFromMastra(
  setStepStatuses: React.Dispatch<React.SetStateAction<StepStatus[]>>,
  stepId: string | undefined,
  phase: "start" | "result" | undefined,
) {
  if (!stepId || !phase) return;
  const idx = STEP_TO_PIPELINE_INDEX[stepId];
  if (idx === undefined) return;
  setStepStatuses((prev) => {
    const next = [...prev];
    if (phase === "start") {
      for (let i = 0; i < idx; i++) next[i] = "complete";
      next[idx] = "active";
      for (let j = idx + 1; j < next.length; j++) {
        if (next[j] === "active") next[j] = "pending";
      }
    } else if (phase === "result") {
      next[idx] = "complete";
      if (idx + 1 < next.length) next[idx + 1] = "active";
    }
    return next;
  });
}

type IngestCompleteSummary = {
  reviewQueueCount: number;
  autoCommittedEventCount: number;
  tripMetaUpdated: boolean;
};

async function consumeIngestSse(
  response: Response,
  setStepStatuses: React.Dispatch<React.SetStateAction<StepStatus[]>>,
): Promise<IngestCompleteSummary> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");
  const decoder = new TextDecoder();
  let buffer = "";
  let reviewQueueCount = 0;
  let autoCommittedEventCount = 0;
  let tripMetaUpdated = false;
  let sawComplete = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      for (const line of block.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        const raw = line.slice(6).trim();
        if (!raw) continue;
        const evt = JSON.parse(raw) as {
          kind?: string;
          message?: string;
          insertedCount?: number;
          autoCommittedEventCount?: number;
          tripMetaUpdated?: boolean;
          chunk?: unknown;
        };
        if (evt.kind === "error") {
          throw new Error(evt.message || "Ingest failed");
        }
        if (evt.kind === "complete" && typeof evt.insertedCount === "number") {
          sawComplete = true;
          reviewQueueCount = evt.insertedCount;
          autoCommittedEventCount =
            typeof evt.autoCommittedEventCount === "number" ? evt.autoCommittedEventCount : 0;
          tripMetaUpdated = evt.tripMetaUpdated === true;
          continue;
        }
        if (evt.kind === "mastra" && evt.chunk && typeof evt.chunk === "object") {
          const c = evt.chunk as Record<string, unknown>;
          bumpPipelineFromMastra(setStepStatuses, stepIdFromMastraChunk(c), inferMastraStepPhase(c));
        }
      }
    }
  }

  if (!sawComplete) {
    throw new Error("Connection closed before ingest finished.");
  }

  return { reviewQueueCount, autoCommittedEventCount, tripMetaUpdated };
}

type StagingKind = "event" | "asset" | "opportunity" | "note";

type StagingListItem = {
  id: number;
  tripId: number;
  rawRow: string;
  stagingKind?: StagingKind | null;
  parsedPayload?: Record<string, unknown> | null;
  proposedType?: string | null;
  proposedStartTime?: string | null;
  proposedEndTime?: string | null;
  proposedLocation?: string | null;
  status: string;
  validationErrors?: string | null;
  createdAt: string;
};

const RESERVED_DRAFT_KEYS: Record<StagingKind, Set<string>> = {
  event: new Set([
    "title",
    "category",
    "eventType",
    "startTime",
    "endTime",
    "locationName",
    "details",
    "sourceExcerpt",
  ]),
  asset: new Set(["title", "category", "locationName", "details", "sourceExcerpt"]),
  opportunity: new Set(["title", "locationName", "details", "sourceExcerpt"]),
  note: new Set([
    "title",
    "content",
    "isTask",
    "dueAt",
    "locationName",
    "groupName",
    "details",
    "sourceExcerpt",
  ]),
};

function inferStagingKindFromPayload(p: unknown): StagingKind | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const o = p as Record<string, unknown>;
  if (typeof o.content === "string") return "note";
  if (o.category === "lodging" || o.category === "transportation_local") return "asset";
  if (
    typeof o.startTime === "string" &&
    (o.category === "transportation_to_from" || o.category === "bookings")
  ) {
    return "event";
  }
  if (
    typeof o.title === "string" &&
    o.startTime == null &&
    o.content == null &&
    o.category !== "lodging" &&
    o.category !== "transportation_local" &&
    o.category !== "transportation_to_from" &&
    o.category !== "bookings"
  ) {
    return "opportunity";
  }
  return null;
}

function effectiveStagingKind(item: StagingListItem): StagingKind {
  if (
    item.stagingKind === "event" ||
    item.stagingKind === "asset" ||
    item.stagingKind === "opportunity" ||
    item.stagingKind === "note"
  ) {
    return item.stagingKind;
  }
  const inferred = inferStagingKindFromPayload(item.parsedPayload);
  if (inferred) return inferred;
  return "event";
}

function extraDraftKeys(kind: StagingKind, draft: Record<string, unknown>): string[] {
  const reserved = RESERVED_DRAFT_KEYS[kind];
  return Object.keys(draft).filter((k) => !reserved.has(k));
}

function formatExtraValue(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function parseExtraInput(prior: unknown, text: string): unknown {
  if (prior !== null && typeof prior === "object") {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  if (typeof prior === "boolean" || prior === true || prior === false) {
    const t = text.trim().toLowerCase();
    if (t === "true") return true;
    if (t === "false") return false;
  }
  if (typeof prior === "number" && text.trim() !== "" && !Number.isNaN(Number(text))) {
    return Number(text);
  }
  return text;
}

/** Top-level fields not mapped to typed columns are merged into `details` on commit. */
function detailsWithExtras(kind: StagingKind, draft: Record<string, unknown>): Record<string, string> {
  const base = coerceDetailsRecord(draft.details);
  const reserved = RESERVED_DRAFT_KEYS[kind];
  for (const [k, v] of Object.entries(draft)) {
    if (reserved.has(k)) continue;
    base[k] = formatExtraValue(v);
  }
  return base;
}

function coerceDetailsRecord(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    out[k] = val == null ? "" : String(val);
  }
  return out;
}

function buildInitialDraft(item: StagingListItem): Record<string, unknown> {
  if (item.parsedPayload && typeof item.parsedPayload === "object") {
    return { ...item.parsedPayload };
  }
  const title =
    [item.proposedType, item.proposedLocation].filter(Boolean).join(" — ") || "Event";
  return {
    title,
    category: item.proposedType === "Flight" ? "transportation_to_from" : "bookings",
    startTime: item.proposedStartTime ?? null,
    endTime: item.proposedEndTime ?? null,
    locationName: item.proposedLocation ?? null,
    eventType: (item.proposedType || "activity").toLowerCase(),
    details: {},
  };
}

function inferEventType(draft: Record<string, unknown>): string {
  const et = draft.eventType;
  if (typeof et === "string" && et.trim()) return et.trim();
  const cat = draft.category;
  if (cat === "transportation_to_from") return "flight";
  if (cat === "bookings") return "activity";
  return "activity";
}

function parseDateVal(v: unknown): Date {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  if (typeof v === "string" && v.trim()) {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return new Date(NaN);
}

function buildConfirmBody(kind: StagingKind, draft: Record<string, unknown>): unknown {
  const d = detailsWithExtras(kind, draft);
  switch (kind) {
    case "event":
      return {
        kind: "event",
        title: String(draft.title ?? "Untitled event"),
        eventType: inferEventType(draft),
        startTime: parseDateVal(draft.startTime),
        endTime: draft.endTime ? parseDateVal(draft.endTime) : null,
        locationName:
          draft.locationName != null && String(draft.locationName).trim()
            ? String(draft.locationName)
            : null,
        details: d,
      };
    case "asset":
      return {
        kind: "asset",
        category: draft.category === "transportation_local" ? "transportation_local" : "lodging",
        title: String(draft.title ?? "Untitled asset"),
        locationName:
          draft.locationName != null && String(draft.locationName).trim()
            ? String(draft.locationName)
            : null,
        details: d,
      };
    case "opportunity":
      return {
        kind: "opportunity",
        title: String(draft.title ?? "Untitled opportunity"),
        locationName:
          draft.locationName != null && String(draft.locationName).trim()
            ? String(draft.locationName)
            : null,
        details: d,
      };
    case "note":
      return {
        kind: "note",
        title:
          draft.title != null && String(draft.title).trim() ? String(draft.title) : null,
        content: String(draft.content ?? ""),
        isTask: Boolean(draft.isTask),
        dueAt: draft.dueAt ? parseDateVal(draft.dueAt) : null,
        locationName:
          draft.locationName != null && String(draft.locationName).trim()
            ? String(draft.locationName)
            : null,
        groupName:
          draft.groupName != null && String(draft.groupName).trim()
            ? String(draft.groupName)
            : null,
        details: d,
      };
  }
}

function toDatetimeLocal(v: unknown): string {
  const d = parseDateVal(v);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function kindLabel(kind: StagingKind): string {
  switch (kind) {
    case "event":
      return "Event";
    case "asset":
      return "Asset";
    case "opportunity":
      return "Opportunity";
    case "note":
      return "Note";
  }
}

export default function Staging() {
  const { tripId } = useParams();
  const id = Number(tripId);
  const { data: items, isLoading } = useListStagingItems(id, {
    query: { enabled: !!id, queryKey: getListStagingItemsQueryKey(id) },
  });
  const discardItem = useDiscardStagingItem();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [stepStatuses, setStepStatuses] = useState<StepStatus[]>(() =>
    PIPELINE_STEPS.map(() => "pending"),
  );
  const [drafts, setDrafts] = useState<Record<number, Record<string, unknown>>>({});
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const pendingItems =
    (items?.filter((i) => i.status === "Pending") as StagingListItem[] | undefined) || [];

  useEffect(() => {
    if (!items?.length) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of items) {
        if (item.status !== "Pending") continue;
        if (next[item.id] == null) {
          next[item.id] = buildInitialDraft(item as StagingListItem);
        }
      }
      return next;
    });
  }, [items]);

  const patchDraft = (itemId: number, patch: Record<string, unknown>) => {
    setDrafts((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], ...patch },
    }));
  };

  const handleConfirm = async (item: StagingListItem) => {
    const kind = effectiveStagingKind(item);
    const draft = drafts[item.id] ?? buildInitialDraft(item);

    if (kind === "event") {
      if (!draft.startTime || isNaN(parseDateVal(draft.startTime).getTime())) {
        toast({
          title: "Start time required",
          description: "Set a valid start time before committing this event.",
          variant: "destructive",
        });
        return;
      }
    }
    if (kind === "note" && !String(draft.content ?? "").trim()) {
      toast({
        title: "Content required",
        description: "Add note content before committing.",
        variant: "destructive",
      });
      return;
    }

    const body = buildConfirmBody(kind, draft);
    setConfirmingId(item.id);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch(`/api/trips/${id}/staging/${item.id}/confirm`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Commit failed");
      }
      queryClient.invalidateQueries({ queryKey: getListStagingItemsQueryKey(id) });
      setDrafts((prev) => {
        const n = { ...prev };
        delete n[item.id];
        return n;
      });
      toast({
        title: "Committed",
        description: `${kindLabel(kind)} saved.`,
      });
    } catch (e: unknown) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Could not commit.",
        variant: "destructive",
      });
    } finally {
      setConfirmingId(null);
    }
  };

  const handleDiscard = (itemId: number) => {
    discardItem.mutate(
      { tripId: id, stagingId: itemId },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListStagingItemsQueryKey(id) });
        },
      },
    );
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setUploadedFiles((prev) => [...prev, ...files]);
    e.target.value = "";
  };

  const removeFileAt = (index: number) => {
    setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleProcess = async () => {
    if (uploadedFiles.length === 0) {
      toast({
        title: "Nothing to process",
        description: "Attach at least one file first.",
        variant: "destructive",
      });
      return;
    }

    setIsProcessing(true);
    const initial: StepStatus[] = PIPELINE_STEPS.map(() => "pending");
    initial[0] = "active";
    setStepStatuses(initial);

    try {
      const rawContent = await buildRawContentFromFiles(uploadedFiles);
      if (!rawContent.trim()) {
        throw new Error("No text could be read from the attached files.");
      }

      setStepStatuses((prev) => {
        const next = [...prev];
        next[0] = "complete";
        next[1] = "active";
        return next;
      });

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "text/event-stream",
      };
      if (token) headers.authorization = `Bearer ${token}`;

      const response = await fetch(`/api/trips/${id}/staging/ai-ingest-stream`, {
        method: "POST",
        headers,
        body: JSON.stringify({ rawContent }),
      });

      if (!response.ok) {
        const text = await response.text();
        let msg = "AI ingest failed.";
        try {
          const j = JSON.parse(text) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          if (text.trim()) msg = text;
        }
        throw new Error(msg);
      }

      const { reviewQueueCount, autoCommittedEventCount, tripMetaUpdated } = await consumeIngestSse(
        response,
        setStepStatuses,
      );

      setStepStatuses(PIPELINE_STEPS.map(() => "complete"));

      queryClient.invalidateQueries({ queryKey: getListStagingItemsQueryKey(id) });
      setUploadedFiles([]);
      const ingestParts: string[] = [];
      if (autoCommittedEventCount > 0) {
        ingestParts.push(
          `${autoCommittedEventCount} event${autoCommittedEventCount === 1 ? "" : "s"} added to the itinerary`,
        );
      }
      if (reviewQueueCount > 0) {
        ingestParts.push(`${reviewQueueCount} in review queue`);
      }
      if (tripMetaUpdated) {
        ingestParts.push("trip name/dates updated");
      }
      if (ingestParts.length === 0) {
        ingestParts.push("No rows to stage or commit");
      }
      toast({
        title: "Data ingested",
        description: ingestParts.join(" · "),
      });
    } catch (error: unknown) {
      setStepStatuses((prev) => {
        const next = [...prev];
        const activeIdx = next.findIndex((s) => s === "active");
        const errIdx = activeIdx === -1 ? next.length - 1 : activeIdx;
        for (let i = 0; i < errIdx; i++) next[i] = "complete";
        next[errIdx] = "error";
        return next;
      });

      toast({
        title: "Parse error",
        description: error instanceof Error ? error.message : "Check files and AI service status.",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="p-6 h-[calc(100vh-0px)] flex flex-col gap-6">
      <header className="flex items-center justify-between border-b border-border pb-5 shrink-0">
        <div className="flex items-center gap-4">
          <Link
            href={`/trips/${id}`}
            className="p-2 hover:bg-muted/40 rounded-md border border-transparent hover:border-border transition-colors"
          >
            <ChevronLeft className="w-4 h-4 text-muted-foreground" />
          </Link>
          <div>
            <h1 className="font-serif font-light text-2xl text-foreground">Data Intake</h1>
            <p className="text-muted-foreground text-xs mt-0.5 font-mono">
              Trip #{id} — Staging Buffer
            </p>
          </div>
        </div>
        <div className="text-xs font-mono text-muted-foreground border border-border px-3 py-1.5 bg-card rounded-md">
          Pending:{" "}
          <span className="text-primary font-medium">{pendingItems.length}</span>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-5 min-h-0">
        {/* Input + pipeline progress */}
        <div className="flex flex-col gap-3 border border-border bg-card rounded-md overflow-hidden min-h-0">
          <div className="px-4 py-3 border-b border-border flex items-center gap-2 shrink-0">
            <Upload className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-sans font-medium text-foreground">Intake</h2>
          </div>

          <div className="p-4 flex flex-col gap-3 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFileSelect}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="w-full border border-dashed border-border hover:border-primary/40 bg-muted/20 hover:bg-primary/5 py-3 rounded-md flex items-center justify-center gap-2 text-xs text-muted-foreground hover:text-primary transition-all font-sans disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Attach files
            </button>

            {uploadedFiles.length > 0 && (
              <ul className="space-y-1 max-h-24 overflow-y-auto">
                {uploadedFiles.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="flex items-center justify-between gap-2 text-[10px] font-mono text-muted-foreground bg-muted/30 px-2 py-1 rounded"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <FileText className="w-3 h-3 shrink-0" />
                      <span className="truncate">{f.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFileAt(i)}
                      disabled={isProcessing}
                      className="shrink-0 p-0.5 rounded hover:bg-destructive/15 text-muted-foreground hover:text-destructive disabled:opacity-40"
                      aria-label={`Remove ${f.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => void handleProcess()}
              disabled={isProcessing || uploadedFiles.length === 0}
              className="w-full bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 py-2.5 rounded-full text-sm font-medium font-sans transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileUp className="w-4 h-4" />
              )}
              Process
            </button>
          </div>

          <div className="flex-1 min-h-0 border-t border-border bg-muted/10 flex flex-col">
            <div className="px-4 py-2 border-b border-border/80 shrink-0">
              <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                Workflow progress
              </p>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {PIPELINE_STEPS.map((step, i) => {
                const status = stepStatuses[i] ?? "pending";
                return (
                  <div
                    key={step.id}
                    className={cn(
                      "rounded-md border px-3 py-2.5 transition-colors",
                      status === "pending" && "border-border/60 bg-card/40 opacity-70",
                      status === "active" && "border-primary/35 bg-primary/5",
                      status === "complete" && "border-emerald-500/25 bg-emerald-500/5",
                      status === "error" && "border-destructive/40 bg-destructive/5",
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 shrink-0">
                        {status === "complete" && (
                          <Check className="w-4 h-4 text-emerald-500" aria-hidden />
                        )}
                        {status === "active" && (
                          <Loader2 className="w-4 h-4 text-primary animate-spin" aria-hidden />
                        )}
                        {status === "error" && (
                          <X className="w-4 h-4 text-destructive" aria-hidden />
                        )}
                        {status === "pending" && (
                          <Circle className="w-4 h-4 text-muted-foreground/35" aria-hidden />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-sans font-medium text-foreground leading-tight">
                          {step.title}
                        </p>
                        <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                          {step.detail}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Review Column */}
        <div className="lg:col-span-2 flex flex-col border border-border bg-card rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex justify-between items-center shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-sans font-medium text-foreground">
                Review Queue
              </h2>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-4">
            {isLoading ? (
              <div className="flex items-center justify-center h-full text-primary">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            ) : pendingItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 text-center p-8">
                <div className="w-12 h-12 bg-muted/30 rounded-full flex items-center justify-center">
                  <Check className="w-5 h-5 text-muted-foreground/40" />
                </div>
                <p className="text-muted-foreground font-sans text-sm">
                  Queue is empty
                </p>
                <p className="text-muted-foreground/60 font-sans text-xs max-w-[200px]">
                  All items have been reviewed. Attach files and process to add more.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {pendingItems.map((item) => {
                  const kind = effectiveStagingKind(item);
                  const draft = drafts[item.id] ?? buildInitialDraft(item);
                  const detailsMap = coerceDetailsRecord(draft.details);
                  return (
                    <div
                      key={item.id}
                      className="border border-primary/15 bg-primary/4 p-4 rounded-md relative overflow-hidden"
                    >
                      <div className="absolute top-0 left-0 w-0.5 h-full bg-primary/40 rounded-l-md" />
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded border border-border bg-muted/30">
                          {kindLabel(kind)}
                        </span>
                        {item.validationErrors ? (
                          <span className="text-destructive text-[10px] font-mono flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {item.validationErrors}
                          </span>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div>
                          <div className="text-muted-foreground mb-1.5 font-mono text-[10px] uppercase tracking-widest">
                            Source (from file)
                          </div>
                          <div className="p-2.5 bg-background/60 text-foreground border border-border rounded font-mono text-[11px] leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
                            {item.rawRow?.trim() ? item.rawRow : "—"}
                          </div>
                        </div>
                        <div className="flex flex-col gap-3 min-w-0">
                          <div className="text-muted-foreground font-mono text-[10px] uppercase tracking-widest">
                            Parsed — edit before commit
                          </div>
                          <div className="space-y-2.5 border border-border rounded-md p-3 bg-background/40">
                            {kind === "event" ? (
                              <>
                                <div>
                                  <Label className="text-[10px]">Title</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.title ?? "")}
                                    onChange={(e) => patchDraft(item.id, { title: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Category</Label>
                                  <select
                                    className="mt-0.5 w-full h-8 text-xs rounded-md border border-input bg-background px-2"
                                    value={String(draft.category ?? "bookings")}
                                    onChange={(e) => patchDraft(item.id, { category: e.target.value })}
                                  >
                                    <option value="transportation_to_from">transportation_to_from</option>
                                    <option value="bookings">bookings</option>
                                  </select>
                                </div>
                                <div>
                                  <Label className="text-[10px]">Event type (DB)</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.eventType ?? inferEventType(draft))}
                                    onChange={(e) => patchDraft(item.id, { eventType: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Start</Label>
                                  <Input
                                    type="datetime-local"
                                    className="h-8 text-xs mt-0.5"
                                    value={toDatetimeLocal(draft.startTime)}
                                    onChange={(e) =>
                                      patchDraft(item.id, {
                                        startTime: e.target.value
                                          ? new Date(e.target.value).toISOString()
                                          : null,
                                      })
                                    }
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">End</Label>
                                  <Input
                                    type="datetime-local"
                                    className="h-8 text-xs mt-0.5"
                                    value={toDatetimeLocal(draft.endTime)}
                                    onChange={(e) =>
                                      patchDraft(item.id, {
                                        endTime: e.target.value
                                          ? new Date(e.target.value).toISOString()
                                          : null,
                                      })
                                    }
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Location name</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.locationName ?? "")}
                                    onChange={(e) => patchDraft(item.id, { locationName: e.target.value })}
                                  />
                                </div>
                              </>
                            ) : null}
                            {kind === "asset" ? (
                              <>
                                <div>
                                  <Label className="text-[10px]">Title</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.title ?? "")}
                                    onChange={(e) => patchDraft(item.id, { title: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Category</Label>
                                  <select
                                    className="mt-0.5 w-full h-8 text-xs rounded-md border border-input bg-background px-2"
                                    value={String(draft.category ?? "lodging")}
                                    onChange={(e) => patchDraft(item.id, { category: e.target.value })}
                                  >
                                    <option value="lodging">lodging</option>
                                    <option value="transportation_local">transportation_local</option>
                                  </select>
                                </div>
                                <div>
                                  <Label className="text-[10px]">Location name</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.locationName ?? "")}
                                    onChange={(e) => patchDraft(item.id, { locationName: e.target.value })}
                                  />
                                </div>
                              </>
                            ) : null}
                            {kind === "opportunity" ? (
                              <>
                                <div>
                                  <Label className="text-[10px]">Title</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.title ?? "")}
                                    onChange={(e) => patchDraft(item.id, { title: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Location name</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.locationName ?? "")}
                                    onChange={(e) => patchDraft(item.id, { locationName: e.target.value })}
                                  />
                                </div>
                              </>
                            ) : null}
                            {kind === "note" ? (
                              <>
                                <div>
                                  <Label className="text-[10px]">Title</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.title ?? "")}
                                    onChange={(e) => patchDraft(item.id, { title: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Content</Label>
                                  <Textarea
                                    className="text-xs min-h-[72px] mt-0.5"
                                    value={String(draft.content ?? "")}
                                    onChange={(e) => patchDraft(item.id, { content: e.target.value })}
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <Checkbox
                                    id={`task-${item.id}`}
                                    checked={Boolean(draft.isTask)}
                                    onCheckedChange={(c) => patchDraft(item.id, { isTask: Boolean(c) })}
                                  />
                                  <Label htmlFor={`task-${item.id}`} className="text-[10px] cursor-pointer">
                                    Task
                                  </Label>
                                </div>
                                <div>
                                  <Label className="text-[10px]">Due</Label>
                                  <Input
                                    type="datetime-local"
                                    className="h-8 text-xs mt-0.5"
                                    value={toDatetimeLocal(draft.dueAt)}
                                    onChange={(e) =>
                                      patchDraft(item.id, {
                                        dueAt: e.target.value
                                          ? new Date(e.target.value).toISOString()
                                          : null,
                                      })
                                    }
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Location name</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.locationName ?? "")}
                                    onChange={(e) => patchDraft(item.id, { locationName: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <Label className="text-[10px]">Group name</Label>
                                  <Input
                                    className="h-8 text-xs mt-0.5"
                                    value={String(draft.groupName ?? "")}
                                    onChange={(e) => patchDraft(item.id, { groupName: e.target.value })}
                                  />
                                </div>
                              </>
                            ) : null}
                            {extraDraftKeys(kind, draft).length > 0 ? (
                              <div className="space-y-2 pt-1 border-t border-border/60">
                                <p className="text-[10px] text-muted-foreground leading-snug">
                                  Other fields from extraction (merged into{" "}
                                  <span className="font-mono">details</span> on commit).
                                </p>
                                {extraDraftKeys(kind, draft).map((ek) => {
                                  const val = draft[ek];
                                  const isComplex = val !== null && typeof val === "object";
                                  return (
                                    <div key={`${item.id}-extra-${ek}`}>
                                      <Label className="text-[10px] font-mono text-muted-foreground">
                                        {ek}
                                      </Label>
                                      {isComplex ? (
                                        <Textarea
                                          className="text-[10px] font-mono min-h-[56px] mt-0.5"
                                          value={formatExtraValue(val)}
                                          onChange={(e) =>
                                            patchDraft(item.id, {
                                              [ek]: parseExtraInput(val, e.target.value),
                                            })
                                          }
                                        />
                                      ) : (
                                        <Input
                                          className="h-8 text-xs mt-0.5 font-mono"
                                          value={formatExtraValue(val)}
                                          onChange={(e) =>
                                            patchDraft(item.id, {
                                              [ek]: parseExtraInput(val, e.target.value),
                                            })
                                          }
                                        />
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                            <div>
                              <Label className="text-[10px]">Details (key / value)</Label>
                              <div className="mt-1.5 space-y-1.5">
                                {Object.entries(detailsMap).map(([k, v]) => (
                                  <div key={`${item.id}-${k}`} className="flex gap-1.5">
                                    <Input
                                      className="h-8 text-[10px] font-mono flex-1"
                                      value={k}
                                      onChange={(e) => {
                                        const nk = e.target.value;
                                        const next = { ...detailsMap };
                                        delete next[k];
                                        next[nk] = v;
                                        patchDraft(item.id, { details: next });
                                      }}
                                    />
                                    <Input
                                      className="h-8 text-[10px] font-mono flex-[2]"
                                      value={v}
                                      onChange={(e) =>
                                        patchDraft(item.id, {
                                          details: { ...detailsMap, [k]: e.target.value },
                                        })
                                      }
                                    />
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  className="text-[10px] text-primary hover:underline"
                                  onClick={() =>
                                    patchDraft(item.id, { details: { ...detailsMap, "": "" } })
                                  }
                                >
                                  + Add detail field
                                </button>
                              </div>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleConfirm(item)}
                              disabled={confirmingId === item.id}
                              className="flex-1 bg-primary/10 text-primary border border-primary/25 hover:bg-primary/20 py-2 rounded-md flex items-center justify-center gap-1.5 text-xs font-medium font-sans disabled:opacity-50 transition-colors"
                            >
                              {confirmingId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Commit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDiscard(item.id)}
                              disabled={discardItem.isPending}
                              className="flex-1 bg-destructive/10 text-destructive border border-destructive/25 hover:bg-destructive/20 py-2 rounded-md flex items-center justify-center gap-1.5 text-xs font-medium font-sans disabled:opacity-50 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                              Discard
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
