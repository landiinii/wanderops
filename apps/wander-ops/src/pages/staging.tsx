import { useParams, Link } from "wouter";
import {
  useListStagingItems,
  useConfirmStagingItem,
  useDiscardStagingItem,
  getListStagingItemsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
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
import { useState, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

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

async function consumeIngestSse(
  response: Response,
  setStepStatuses: React.Dispatch<React.SetStateAction<StepStatus[]>>,
): Promise<number> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No response body");
  const decoder = new TextDecoder();
  let buffer = "";
  let insertedCount = 0;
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
          chunk?: unknown;
        };
        if (evt.kind === "error") {
          throw new Error(evt.message || "Ingest failed");
        }
        if (evt.kind === "complete" && typeof evt.insertedCount === "number") {
          sawComplete = true;
          insertedCount = evt.insertedCount;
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

  return insertedCount;
}

export default function Staging() {
  const { tripId } = useParams();
  const id = Number(tripId);
  const { data: items, isLoading } = useListStagingItems(id, {
    query: { enabled: !!id, queryKey: getListStagingItemsQueryKey(id) },
  });
  const confirmItem = useConfirmStagingItem();
  const discardItem = useDiscardStagingItem();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [stepStatuses, setStepStatuses] = useState<StepStatus[]>(() =>
    PIPELINE_STEPS.map(() => "pending"),
  );

  const pendingItems = items?.filter((i) => i.status === "Pending") || [];

  const handleConfirm = (itemId: number, item: any) => {
    if (!item.proposedStartTime || !item.proposedLocation) {
      toast({ title: "Validation error", description: "Item is missing required fields.", variant: "destructive" });
      return;
    }
    const eventType = (item.proposedType || "activity").toLowerCase();
    const title = `${item.proposedType || "Event"} at ${item.proposedLocation}`;

    confirmItem.mutate(
      {
        tripId: id,
        stagingId: itemId,
        data: {
          title,
          eventType,
          startTime: item.proposedStartTime,
          endTime: item.proposedEndTime ?? null,
          locationName: item.proposedLocation,
          details: {},
        },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListStagingItemsQueryKey(id) });
          toast({ title: "Committed", description: `"${title}" added to itinerary.` });
        },
        onError: () => {
          toast({ title: "Error", description: "Could not commit this item.", variant: "destructive" });
        },
      },
    );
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

      const response = await fetch(`/api/trips/${id}/staging/ai-ingest-stream`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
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

      const insertedCount = await consumeIngestSse(response, setStepStatuses);

      setStepStatuses(PIPELINE_STEPS.map(() => "complete"));

      queryClient.invalidateQueries({ queryKey: getListStagingItemsQueryKey(id) });
      setUploadedFiles([]);
      toast({
        title: "Data ingested",
        description: `${insertedCount} rows staged for review.`,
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
                {pendingItems.map((item) => (
                  <div
                    key={item.id}
                    className="border border-primary/15 bg-primary/4 p-4 rounded-md relative overflow-hidden"
                  >
                    <div className="absolute top-0 left-0 w-0.5 h-full bg-primary/40 rounded-l-md" />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="text-muted-foreground mb-1.5 font-mono text-[10px] uppercase tracking-widest">
                          Raw Row
                        </div>
                        <div className="p-2.5 bg-background/60 text-foreground break-all border border-border rounded font-mono text-[11px] leading-relaxed">
                          {item.rawRow}
                        </div>
                        {item.validationErrors && (
                          <div className="text-destructive mt-2 text-[10px] font-mono flex items-start gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                            {item.validationErrors}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col">
                        <div className="text-muted-foreground mb-1.5 font-mono text-[10px] uppercase tracking-widest">
                          Parsed Mapping
                        </div>
                        <div className="flex-1 bg-background/40 p-2.5 border border-border rounded text-xs font-mono grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 items-center content-start">
                          <span className="text-muted-foreground">Type:</span>
                          <span className="text-primary font-medium">{item.proposedType || "—"}</span>
                          <span className="text-muted-foreground">Location:</span>
                          <span className="text-foreground truncate">{item.proposedLocation || "—"}</span>
                          <span className="text-muted-foreground">Start:</span>
                          <span className="text-foreground text-[10px]">
                            {item.proposedStartTime
                              ? new Date(item.proposedStartTime).toLocaleString()
                              : "—"}
                          </span>
                        </div>
                        <div className="flex gap-2 mt-3">
                          <button
                            type="button"
                            onClick={() => handleConfirm(item.id, item)}
                            disabled={!item.proposedStartTime || confirmItem.isPending}
                            className="flex-1 bg-primary/10 text-primary border border-primary/25 hover:bg-primary/20 py-2 rounded-md flex items-center justify-center gap-1.5 text-xs font-medium font-sans disabled:opacity-50 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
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
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
