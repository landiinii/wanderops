import { Router, type IRouter } from "express";
import type { Response } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { db, stagingBufferTable, activityLogTable, tripsTable, participantsTable } from "@workspace/db";
import { parseMastraRecordStream } from "../lib/mastraWorkflowStream";
import { tryAutoCommitIngestEvent } from "../lib/ingestAutoCommitEvent";
import {
  extractTextFromMastraGenerate,
  extractToolTraceFromMastraGenerate,
  type MastraAgentGenerateResult,
} from "../lib/mastraAgentGenerate";

const router: IRouter = Router();

const chatBodySchema = z.object({
  message: z.string().min(1),
  /** When set (e.g. trip detail guest chat), concierge tools are scoped to this trip only. */
  tripId: z.coerce.number().int().positive().optional(),
});

const planningChatBodySchema = z.object({
  tripId: z.coerce.number().int().positive(),
  message: z.string().min(1),
});

const ingestAiIngestBodySchema = z
  .object({
    rawContent: z.string().optional(),
  })
  .refine((value) => Boolean((value.rawContent || "").trim()), {
    message: "rawContent is required",
  });

const stagingKindSchema = z.enum(["event", "asset", "opportunity", "note"]);

const mastraRowSchema = z.object({
  rawRow: z.string().optional(),
  stagingKind: stagingKindSchema.optional(),
  parsedPayload: z.record(z.string(), z.unknown()).optional(),
  proposedType: z.enum(["Flight", "Lodging", "Activity"]).nullable().optional(),
  proposedStartTime: z.string().nullable().optional(),
  proposedEndTime: z.string().nullable().optional(),
  proposedLocation: z.string().nullable().optional(),
  validationErrors: z.string().nullable().optional(),
});

type StagingInsertRow = {
  rawRow: string;
  stagingKind: z.infer<typeof stagingKindSchema> | null;
  parsedPayload: Record<string, unknown> | null;
  proposedType: "Flight" | "Lodging" | "Activity" | null;
  proposedStartTime: Date | null;
  proposedEndTime: Date | null;
  proposedLocation: string | null;
  validationErrors: string | null;
};

function normalizeWorkflowRow(row: unknown): StagingInsertRow | null {
  const r = mastraRowSchema.safeParse(row);
  if (!r.success) return null;
  const d = r.data;
  let rawRow = d.rawRow ?? "";
  let stagingKind = d.stagingKind ?? null;
  let parsedPayload = d.parsedPayload ? { ...d.parsedPayload } : null;

  if (stagingKind && parsedPayload) {
    /* new pipeline */
  } else if (rawRow.trim().startsWith("{")) {
    try {
      parsedPayload = JSON.parse(rawRow) as Record<string, unknown>;
      stagingKind = stagingKind ?? "event";
      rawRow = "";
    } catch {
      return null;
    }
  } else if (!stagingKind && !parsedPayload) {
    stagingKind = "event";
    parsedPayload = {
      title: [d.proposedType, d.proposedLocation].filter(Boolean).join(" — ") || "Event",
      category: d.proposedType === "Flight" ? "transportation_to_from" : "bookings",
      startTime: d.proposedStartTime ?? null,
      endTime: d.proposedEndTime ?? null,
      locationName: d.proposedLocation ?? null,
      details: {},
    };
  } else {
    return null;
  }

  return {
    rawRow,
    stagingKind,
    parsedPayload,
    proposedType: d.proposedType ?? null,
    proposedStartTime: d.proposedStartTime ? new Date(d.proposedStartTime) : null,
    proposedEndTime: d.proposedEndTime ? new Date(d.proposedEndTime) : null,
    proposedLocation: d.proposedLocation ?? null,
    validationErrors: d.validationErrors ?? null,
  };
}

const MAS_TRA_BASE_URL = process.env.MASTRA_API_BASE_URL || "http://localhost:4111/api";
const ITINERARY_WORKFLOW_ID = "itineraryWorkflow";

function normalizeWhitespace(input: string): string {
  return input.replace(/\r\n/g, "\n").trim();
}

function extractWorkflowRows(workflowResponse: Record<string, unknown>): unknown[] {
  return (
    (Array.isArray(workflowResponse.rows) && workflowResponse.rows) ||
    (Array.isArray((workflowResponse.result as Record<string, unknown> | undefined)?.rows) &&
      ((workflowResponse.result as Record<string, unknown>).rows as unknown[])) ||
    (Array.isArray(
      (
        workflowResponse.steps as Record<string, { output?: { rows?: unknown[] } }> | undefined
      )?.["to-staging-rows-step"]?.output?.rows,
    ) &&
      (
        workflowResponse.steps as Record<string, { output?: { rows?: unknown[] } }>
      )["to-staging-rows-step"].output!.rows) ||
    []
  );
}

function extractNormalizedTripFromWorkflow(workflowState: Record<string, unknown>): Record<string, unknown> | null {
  type Norm = { normalizedData?: { trip?: Record<string, unknown> } };
  const steps = workflowState.steps as Record<string, { output?: Norm }> | undefined;
  const fromStep = steps?.["normalize-itinerary-step"]?.output?.normalizedData?.trip;
  if (fromStep && typeof fromStep === "object" && !Array.isArray(fromStep)) return fromStep;
  const result = workflowState.result as Record<string, unknown> | undefined;
  const nd = result?.normalizedData as Norm["normalizedData"] | undefined;
  const fromResult = nd?.trip;
  if (fromResult && typeof fromResult === "object" && !Array.isArray(fromResult)) return fromResult as Record<string, unknown>;
  return null;
}

function toTripIngestDateOnly(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === "string") {
    const m = v.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return null;
}

async function maybeUpdateTripFromIngest(
  tripId: number,
  workflowState: Record<string, unknown>,
): Promise<boolean> {
  const raw = extractNormalizedTripFromWorkflow(workflowState);
  if (!raw) return false;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const startDate = toTripIngestDateOnly(raw.startDate);
  const endDate = toTripIngestDateOnly(raw.endDate);
  if (name.length < 2 || !startDate || !endDate) return false;
  if (endDate < startDate) return false;

  const [existing] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!existing) return false;

  const [updated] = await db
    .update(tripsTable)
    .set({ name, startDate, endDate })
    .where(eq(tripsTable.id, tripId))
    .returning();

  return Boolean(updated);
}

export type IngestPersistResult = {
  /** Rows still pending in the staging buffer for human review */
  reviewQueueCount: number;
  /** Itinerary events inserted directly (high-confidence) */
  autoCommittedEventCount: number;
  /** Trip name/dates were updated from extracted `trip` in the workflow */
  tripMetaUpdated: boolean;
};

async function persistStagingIngest(
  tripId: number,
  rows: StagingInsertRow[],
  options?: { tripMetaUpdated?: boolean },
): Promise<IngestPersistResult> {
  if (rows.length === 0) {
    throw new Error("No valid rows produced by Mastra.");
  }

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  const tripName = trip?.name ?? "trip";

  let autoCommittedEventCount = 0;
  const toStage: typeof rows = [];

  for (const row of rows) {
    const { committed } = await tryAutoCommitIngestEvent(
      tripId,
      {
        rawRow: row.rawRow,
        stagingKind: row.stagingKind,
        parsedPayload: row.parsedPayload,
        validationErrors: row.validationErrors,
      },
      { tripDisplayName: tripName },
    );
    if (committed) autoCommittedEventCount += 1;
    else toStage.push(row);
  }

  const inserted =
    toStage.length === 0
      ? []
      : await Promise.all(
          toStage.map(async (row) => {
            const [item] = await db
              .insert(stagingBufferTable)
              .values({
                tripId,
                rawRow: row.rawRow || "",
                stagingKind: row.stagingKind,
                parsedPayload: row.parsedPayload,
                proposedType: row.proposedType ?? null,
                proposedStartTime: row.proposedStartTime,
                proposedEndTime: row.proposedEndTime,
                proposedLocation: row.proposedLocation ?? null,
                status: "Pending",
                validationErrors: row.validationErrors ?? null,
              })
              .returning();
            return item;
          }),
        );
  const parts: string[] = [];
  if (options?.tripMetaUpdated) {
    parts.push("Trip name/dates updated from file");
  }
  if (autoCommittedEventCount > 0) {
    parts.push(`${autoCommittedEventCount} event(s) auto-committed`);
  }
  if (inserted.length > 0) {
    parts.push(`${inserted.length} row(s) staged for review`);
  }
  await db.insert(activityLogTable).values({
    type: "csv_uploaded",
    tripId,
    description: `${parts.join("; ")} on "${tripName}"`,
  });

  return {
    reviewQueueCount: inserted.length,
    autoCommittedEventCount,
    tripMetaUpdated: Boolean(options?.tripMetaUpdated),
  };
}

async function completeWorkflowIngest(
  tripId: number,
  workflowState: Record<string, unknown>,
): Promise<IngestPersistResult> {
  const tripMetaUpdated = await maybeUpdateTripFromIngest(tripId, workflowState);
  const workflowRows = extractWorkflowRows(workflowState);
  const rows = workflowRows.flatMap((row) => {
    const n = normalizeWorkflowRow(row);
    return n ? [n] : [];
  });

  if (rows.length === 0) {
    if (!tripMetaUpdated) {
      throw new Error("No valid rows produced by Mastra.");
    }
    const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
    const tripLabel = trip?.name ?? "trip";
    await db.insert(activityLogTable).values({
      type: "csv_uploaded",
      tripId,
      description: `Trip name/dates updated from intake on "${tripLabel}"`,
    });
    return { reviewQueueCount: 0, autoCommittedEventCount: 0, tripMetaUpdated: true };
  }

  const persistResult = await persistStagingIngest(tripId, rows, { tripMetaUpdated });
  return {
    ...persistResult,
    tripMetaUpdated: tripMetaUpdated || persistResult.tripMetaUpdated,
  };
}

function writeSse(res: Response, data: unknown): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

async function userCanAccessTripForConciergeChat(
  tripId: number,
  userId: number,
  role: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) return { ok: false, error: "Trip not found" };
  if (role === "Admin") return { ok: true };
  if (role === "Advisor") {
    if (trip.advisorId !== userId) return { ok: false, error: "You do not have access to this trip" };
    return { ok: true };
  }
  if (role === "Participant") {
    const [row] = await db
      .select()
      .from(participantsTable)
      .where(and(eq(participantsTable.tripId, tripId), eq(participantsTable.userId, userId)));
    if (!row) return { ok: false, error: "You are not a guest on this trip" };
    return { ok: true };
  }
  return { ok: false, error: "Concierge chat is not available for this role" };
}

function initSse(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof (res as Response & { flushHeaders?: () => void }).flushHeaders === "function") {
    (res as Response & { flushHeaders: () => void }).flushHeaders();
  }
}

async function callMastraAgent(agentId: string, prompt: string): Promise<MastraAgentGenerateResult> {
  const endpoint = `${MAS_TRA_BASE_URL}/agents/${agentId}/generate`;

  const payloads: Array<Record<string, unknown>> = [
    { messages: [{ role: "user", content: prompt }] },
    { prompt },
    { input: prompt },
  ];

  let lastError: string | null = null;

  for (const payload of payloads) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const bodyText = await response.text();
        lastError = `Mastra returned ${response.status}: ${bodyText}`;
        continue;
      }

      const data = (await response.json()) as Record<string, unknown>;
      const text = extractTextFromMastraGenerate(data);
      const toolTrace = extractToolTraceFromMastraGenerate(data);

      if (text.trim()) {
        return { text: text.trim(), toolTrace };
      }

      lastError = "Mastra response did not include text output.";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Unknown error";
    }
  }

  throw new Error(lastError || "Unable to call Mastra agent.");
}

async function callMastraWorkflow(
  workflowId: string,
  inputData: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const endpoint = `${MAS_TRA_BASE_URL}/workflows/${workflowId}/start-async`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ inputData }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`Mastra workflow failed (${response.status}): ${bodyText}`);
  }

  return (await response.json()) as Record<string, unknown>;
}

router.post("/ai/chat", requireAuth, async (req, res): Promise<void> => {
  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { message, tripId } = parsed.data;

  if (tripId !== undefined) {
    const access = await userCanAccessTripForConciergeChat(
      tripId,
      req.dbUserId!,
      req.dbUserRole ?? "",
    );
    if (!access.ok) {
      res.status(403).json({ error: access.error });
      return;
    }
  }

  const contextBlock =
    tripId !== undefined
      ? `CONCIERGE_TRIP_CONTEXT: ${JSON.stringify({
          tripId,
          actorUserId: req.dbUserId!,
          actorRole: req.dbUserRole,
        })}\n\n`
      : "";

  const prompt = `${contextBlock}User ID: ${String(req.dbUserId)}\n\nMessage:\n${message}`;

  try {
    const { text: reply, toolTrace } = await callMastraAgent("concierge-agent", prompt);
    res.json({
      reply,
      ...(tripId !== undefined ? { toolTrace } : {}),
    });
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "Chat service unavailable",
    });
  }
});

/** Advisor-side chat: conversational + tools to edit itinerary events (Mastra planning-agent). */
router.post("/ai/planning-chat", requireAuth, async (req, res): Promise<void> => {
  const parsed = planningChatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Planning assistant is only available to advisors." });
    return;
  }

  const { tripId, message } = parsed.data;

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  if (req.dbUserRole === "Advisor" && trip.advisorId !== req.dbUserId) {
    res.status(403).json({ error: "You do not manage this trip" });
    return;
  }

  const context = {
    tripId,
    actorUserId: req.dbUserId!,
    actorRole: req.dbUserRole as "Admin" | "Advisor",
  };

  const prompt = `TRIP_PLANNER_CONTEXT: ${JSON.stringify(context)}

Message:\n${message}`;

  try {
    const { text: reply, toolTrace } = await callMastraAgent("planning-agent", prompt);
    res.json({ reply, toolTrace });
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "Planning assistant unavailable",
    });
  }
});

router.post("/trips/:tripId/staging/ai-ingest", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = Number.parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot upload CSV" });
    return;
  }

  const parsed = ingestAiIngestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const rawContent = normalizeWhitespace(parsed.data.rawContent || "");
  if (!rawContent) {
    res.status(400).json({ error: "Raw content is required" });
    return;
  }

  try {
    const workflowResponse = await callMastraWorkflow(ITINERARY_WORKFLOW_ID, {
      userId: String(req.dbUserId),
      rawContent,
    });

    const { reviewQueueCount, autoCommittedEventCount, tripMetaUpdated } = await completeWorkflowIngest(
      tripId,
      workflowResponse,
    );
    res.status(201).json({
      insertedCount: reviewQueueCount,
      autoCommittedEventCount,
      tripMetaUpdated,
    });
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "AI ingest failed",
    });
  }
});

/**
 * Same ingest as ai-ingest, but proxies Mastra workflow stream to the client as SSE, then persists rows.
 */
router.post("/trips/:tripId/staging/ai-ingest-stream", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = Number.parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot upload CSV" });
    return;
  }

  const parsed = ingestAiIngestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const rawContent = normalizeWhitespace(parsed.data.rawContent || "");
  if (!rawContent) {
    res.status(400).json({ error: "Raw content is required" });
    return;
  }

  initSse(res);

  const end = (fn: () => void) => {
    try {
      fn();
    } finally {
      res.end();
    }
  };

  try {
    const createRes = await fetch(`${MAS_TRA_BASE_URL}/workflows/${ITINERARY_WORKFLOW_ID}/create-run?`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    if (!createRes.ok) {
      const text = await createRes.text();
      end(() => writeSse(res, { kind: "error", message: `Mastra create-run failed: ${text}` }));
      return;
    }

    const createJson = (await createRes.json()) as { runId?: string };
    const runId = createJson.runId;
    if (!runId) {
      end(() => writeSse(res, { kind: "error", message: "Mastra create-run returned no runId." }));
      return;
    }

    const streamUrl = `${MAS_TRA_BASE_URL}/workflows/${ITINERARY_WORKFLOW_ID}/stream?runId=${encodeURIComponent(runId)}`;
    const streamRes = await fetch(streamUrl, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream, application/json" },
      body: JSON.stringify({
        inputData: {
          userId: String(req.dbUserId),
          rawContent,
        },
      }),
    });

    if (!streamRes.ok) {
      const text = await streamRes.text();
      end(() =>
        writeSse(res, { kind: "error", message: `Mastra stream failed (${streamRes.status}): ${text}` }),
      );
      return;
    }
    if (!streamRes.body) {
      end(() => writeSse(res, { kind: "error", message: "Mastra stream returned no body." }));
      return;
    }

    for await (const chunk of parseMastraRecordStream(streamRes.body)) {
      writeSse(res, { kind: "mastra", chunk });
    }

    const runStateRes = await fetch(
      `${MAS_TRA_BASE_URL}/workflows/${ITINERARY_WORKFLOW_ID}/runs/${encodeURIComponent(runId)}?fields=result,steps`,
      { headers: { accept: "application/json" } },
    );

    if (!runStateRes.ok) {
      const text = await runStateRes.text();
      end(() =>
        writeSse(res, {
          kind: "error",
          message: `Could not load workflow result (${runStateRes.status}): ${text}`,
        }),
      );
      return;
    }

    const workflowState = (await runStateRes.json()) as Record<string, unknown>;
    const { reviewQueueCount, autoCommittedEventCount, tripMetaUpdated } = await completeWorkflowIngest(
      tripId,
      workflowState,
    );
    writeSse(res, {
      kind: "complete",
      insertedCount: reviewQueueCount,
      autoCommittedEventCount,
      tripMetaUpdated,
    });
    res.end();
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI ingest failed";
    end(() => writeSse(res, { kind: "error", message }));
  }
});

export default router;
