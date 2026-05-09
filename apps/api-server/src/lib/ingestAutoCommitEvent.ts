import {
  commitDiscriminatedToTrip,
  getTripDisplayName,
  type CommitDiscriminatedBody,
} from "./stagingCommit";

export type IngestRowForAutoCommit = {
  rawRow: string;
  stagingKind: "event" | "asset" | "opportunity" | "note" | null;
  parsedPayload: Record<string, unknown> | null;
  validationErrors: string | null;
};

const VAGUE_TITLE = /^(tbd|tba|todo|pending|n\/a|none|null|\.\.\.|…)$/i;

function isVagueTitle(s: string): boolean {
  const t = s.trim();
  return t.length < 2 || VAGUE_TITLE.test(t);
}

function parseIsoDate(v: unknown): Date | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function inferEventType(payload: Record<string, unknown>): string | null {
  const et = payload.eventType;
  if (typeof et === "string" && et.trim()) return et.trim();
  const cat = payload.category;
  if (cat === "transportation_to_from") return "flight";
  if (cat === "bookings") return "activity";
  return null;
}

function normalizeLocationName(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

const EVENT_PAYLOAD_RESERVED = new Set([
  "title",
  "category",
  "eventType",
  "startTime",
  "endTime",
  "locationName",
  "details",
  "sourceExcerpt",
]);

function eventDetailsFromPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const details: Record<string, unknown> = {};
  const base = payload.details;
  if (base && typeof base === "object" && !Array.isArray(base)) {
    Object.assign(details, base as Record<string, unknown>);
  }
  for (const [k, v] of Object.entries(payload)) {
    if (EVENT_PAYLOAD_RESERVED.has(k)) continue;
    details[k] = v;
  }
  return details;
}

function tryBuildHighConfidenceEventBody(
  row: IngestRowForAutoCommit,
): Extract<CommitDiscriminatedBody, { kind: "event" }> | null {
  if (row.stagingKind !== "event" || !row.parsedPayload) return null;
  const p = row.parsedPayload;
  const title = typeof p.title === "string" ? p.title.trim() : "";
  if (!title) return null;
  const start = parseIsoDate(p.startTime);
  if (!start) return null;
  const eventType = inferEventType(p);
  if (!eventType) return null;
  let end: Date | null = null;
  if (p.endTime != null && String(p.endTime).trim()) {
    const parsedEnd = parseIsoDate(p.endTime);
    if (!parsedEnd) return null;
    end = parsedEnd;
  }
  return {
    kind: "event",
    title,
    eventType,
    startTime: start,
    endTime: end,
    locationName: normalizeLocationName(p.locationName),
    details: eventDetailsFromPayload(p),
  };
}

function eventNeedsHumanReview(
  row: IngestRowForAutoCommit,
  body: Extract<CommitDiscriminatedBody, { kind: "event" }>,
): boolean {
  if (row.validationErrors?.trim()) return true;
  if (isVagueTitle(body.title)) return true;
  const excerpt = row.rawRow?.trim() ?? "";
  const hasAnchor = Boolean(excerpt) || Boolean(body.locationName);
  if (!hasAnchor && body.title.length < 12) return true;
  return false;
}

/**
 * Inserts a high-confidence itinerary event immediately during AI ingest (skips staging).
 * Non-events and uncertain events stay on the review queue.
 */
export async function tryAutoCommitIngestEvent(
  tripId: number,
  row: IngestRowForAutoCommit,
  options?: { tripDisplayName?: string },
): Promise<{ committed: boolean }> {
  const body = tryBuildHighConfidenceEventBody(row);
  if (!body) return { committed: false };
  if (eventNeedsHumanReview(row, body)) return { committed: false };
  try {
    const tripLabel = options?.tripDisplayName ?? (await getTripDisplayName(tripId));
    await commitDiscriminatedToTrip(tripId, body, { tripDisplayName: tripLabel });
    return { committed: true };
  } catch {
    return { committed: false };
  }
}
