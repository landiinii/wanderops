/**
 * Helpers for Mastra HTTP agent /generate responses.
 * @see https://mastra.ai/reference/agents/generate — tool data uses chunk wrappers with `payload`.
 */

export type PlanningToolTraceEntry = {
  /** Short label for the UI */
  label: string;
  /** Mastra / SDK tool name when known */
  toolName?: string;
  /** One-line outcome (e.g. tool message or success/failure) */
  summary: string;
};

type ToolCallChunk = {
  type?: string;
  payload?: {
    toolCallId?: string;
    toolName?: string;
    args?: Record<string, unknown>;
  };
};

type ToolResultChunk = {
  type?: string;
  payload?: {
    toolCallId?: string;
    toolName?: string;
    result?: unknown;
  };
};

const TOOL_LABELS: Record<string, string> = {
  listTripItineraryEvents: "List itinerary",
  createTripItineraryEvent: "Create event",
  updateTripItineraryEvent: "Update event",
  deleteTripItineraryEvent: "Delete event",
  "list-trip-itinerary-events": "List itinerary",
  "create-trip-itinerary-event": "Create event",
  "update-trip-itinerary-event": "Update event",
  "delete-trip-itinerary-event": "Delete event",
  getTripSummaryConcierge: "Trip summary",
  listTripItineraryConcierge: "List itinerary (guest)",
  "get-trip-summary-concierge": "Trip summary",
  "list-trip-itinerary-concierge": "List itinerary (guest)",
  listTripAssets: "List assets",
  createTripAsset: "Create asset",
  updateTripAsset: "Update asset",
  deleteTripAsset: "Delete asset",
  "list-trip-assets": "List assets",
  "create-trip-asset": "Create asset",
  "update-trip-asset": "Update asset",
  "delete-trip-asset": "Delete asset",
  listTripOpportunities: "List opportunities",
  createTripOpportunity: "Create opportunity",
  updateTripOpportunity: "Update opportunity",
  deleteTripOpportunity: "Delete opportunity",
  "list-trip-opportunities": "List opportunities",
  "create-trip-opportunity": "Create opportunity",
  "update-trip-opportunity": "Update opportunity",
  "delete-trip-opportunity": "Delete opportunity",
  listTripNotes: "List notes",
  createTripNote: "Create note",
  updateTripNote: "Update note",
  deleteTripNote: "Delete note",
  "list-trip-notes": "List notes",
  "create-trip-note": "Create note",
  "update-trip-note": "Update note",
  "delete-trip-note": "Delete note",
};

function labelForToolName(raw: string | undefined): string {
  if (!raw) return "Tool";
  if (TOOL_LABELS[raw]) return TOOL_LABELS[raw];
  const spaced = raw
    .replace(/[-_]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return spaced.length ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : raw;
}

function summarizeToolResult(result: unknown): string {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    const r = result as Record<string, unknown>;
    if (typeof r.message === "string") {
      const prefix = r.success === false ? "Failed: " : "";
      return `${prefix}${r.message}`;
    }
  }
  if (result === undefined || result === null) return "";
  try {
    const s = JSON.stringify(result);
    return s.length > 220 ? `${s.slice(0, 220)}…` : s;
  } catch {
    return String(result);
  }
}

function buildCallMap(calls: ToolCallChunk[]): Map<string, { toolName?: string }> {
  const map = new Map<string, { toolName?: string }>();
  for (const tc of calls) {
    const id = tc.payload?.toolCallId;
    if (id) map.set(id, { toolName: tc.payload?.toolName });
  }
  return map;
}

function pairsFromCallsAndResults(
  calls: ToolCallChunk[],
  results: ToolResultChunk[],
): PlanningToolTraceEntry[] {
  const callMap = buildCallMap(calls);
  const out: PlanningToolTraceEntry[] = [];
  for (const tr of results) {
    const id = tr.payload?.toolCallId;
    const toolName =
      tr.payload?.toolName ?? (id ? callMap.get(id)?.toolName : undefined) ?? undefined;
    const summary = summarizeToolResult(tr.payload?.result);
    out.push({
      label: labelForToolName(toolName),
      toolName,
      summary: summary || "(no result payload)",
    });
  }
  if (out.length === 0 && calls.length > 0 && results.length === 0) {
    for (const tc of calls) {
      const toolName = tc.payload?.toolName;
      out.push({
        label: labelForToolName(toolName),
        toolName,
        summary: "Called (result not in response)",
      });
    }
  }
  if (out.length === 0 && calls.length === results.length) {
    for (let i = 0; i < calls.length; i += 1) {
      const toolName = calls[i]?.payload?.toolName ?? results[i]?.payload?.toolName;
      const summary = summarizeToolResult(results[i]?.payload?.result);
      out.push({
        label: labelForToolName(toolName),
        toolName,
        summary: summary || "(no result payload)",
      });
    }
  }
  return out;
}

function collectFromStep(step: unknown): PlanningToolTraceEntry[] {
  if (!step || typeof step !== "object") return [];
  const s = step as Record<string, unknown>;
  const calls = Array.isArray(s.toolCalls) ? (s.toolCalls as ToolCallChunk[]) : [];
  const results = Array.isArray(s.toolResults) ? (s.toolResults as ToolResultChunk[]) : [];
  return pairsFromCallsAndResults(calls, results);
}

function dedupeEntries(entries: PlanningToolTraceEntry[]): PlanningToolTraceEntry[] {
  const seen = new Set<string>();
  const out: PlanningToolTraceEntry[] = [];
  for (const e of entries) {
    const key = `${e.toolName ?? e.label}\0${e.summary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

function maybeUnwrapNestedBody(data: Record<string, unknown>): Record<string, unknown> {
  const nested = data.data ?? data.result;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const inner = nested as Record<string, unknown>;
    if (typeof inner.text === "string" || Array.isArray(inner.steps) || Array.isArray(inner.toolCalls)) {
      return inner;
    }
  }
  return data;
}

export function extractToolTraceFromMastraGenerate(data: Record<string, unknown>): PlanningToolTraceEntry[] {
  data = maybeUnwrapNestedBody(data);
  const steps = data.steps;
  if (Array.isArray(steps) && steps.length > 0) {
    const fromSteps = steps.flatMap((step) => collectFromStep(step));
    if (fromSteps.length > 0) return dedupeEntries(fromSteps);
  }

  const calls = Array.isArray(data.toolCalls) ? (data.toolCalls as ToolCallChunk[]) : [];
  const results = Array.isArray(data.toolResults) ? (data.toolResults as ToolResultChunk[]) : [];
  return dedupeEntries(pairsFromCallsAndResults(calls, results));
}

export function extractTextFromMastraGenerate(data: Record<string, unknown>): string {
  data = maybeUnwrapNestedBody(data);
  const textCandidate =
    (typeof data.text === "string" && data.text) ||
    (typeof data.response === "string" && data.response) ||
    (typeof data.output === "string" && data.output) ||
    (typeof data.content === "string" && data.content) ||
    "";

  if (textCandidate.trim()) return textCandidate.trim();

  if (Array.isArray(data.messages)) {
    const lastAssistant = [...data.messages]
      .reverse()
      .find(
        (m) =>
          m &&
          typeof m === "object" &&
          (m as Record<string, unknown>).role === "assistant" &&
          typeof (m as Record<string, unknown>).content === "string",
      ) as { content?: string } | undefined;
    if (lastAssistant?.content) return lastAssistant.content.trim();
  }

  return "";
}

export type MastraAgentGenerateResult = {
  text: string;
  toolTrace: PlanningToolTraceEntry[];
};
