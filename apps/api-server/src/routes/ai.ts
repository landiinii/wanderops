import { Router, type IRouter } from "express";
import type { Response } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/requireAuth";
import { db, stagingBufferTable, activityLogTable, tripsTable } from "@workspace/db";
import { parseMastraRecordStream } from "../lib/mastraWorkflowStream";

const router: IRouter = Router();

const chatBodySchema = z.object({
  message: z.string().min(1),
});

const ingestAiIngestBodySchema = z
  .object({
    rawContent: z.string().optional(),
  })
  .refine((value) => Boolean((value.rawContent || "").trim()), {
    message: "rawContent is required",
  });

const mastraRowSchema = z.object({
  rawRow: z.string().optional(),
  proposedType: z.enum(["Flight", "Lodging", "Activity"]).nullable().optional(),
  proposedStartTime: z.string().nullable().optional(),
  proposedEndTime: z.string().nullable().optional(),
  proposedLocation: z.string().nullable().optional(),
  validationErrors: z.string().nullable().optional(),
});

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

async function persistStagingIngest(tripId: number, workflowRows: unknown[]): Promise<number> {
  const rows = workflowRows.flatMap((row) => {
    const r = mastraRowSchema.safeParse(row);
    return r.success ? [r.data] : [];
  });

  if (rows.length === 0) {
    throw new Error("No valid rows produced by Mastra.");
  }

  const inserted = await Promise.all(
    rows.map(async (row) => {
      const [item] = await db
        .insert(stagingBufferTable)
        .values({
          tripId,
          rawRow: row.rawRow || "",
          proposedType: row.proposedType ?? null,
          proposedStartTime: row.proposedStartTime ? new Date(row.proposedStartTime) : null,
          proposedEndTime: row.proposedEndTime ? new Date(row.proposedEndTime) : null,
          proposedLocation: row.proposedLocation ?? null,
          status: "Pending",
          validationErrors: row.validationErrors ?? null,
        })
        .returning();
      return item;
    }),
  );

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  await db.insert(activityLogTable).values({
    type: "csv_uploaded",
    tripId,
    description: `${inserted.length} rows AI-staged for "${trip?.name ?? "trip"}"`,
  });

  return inserted.length;
}

function writeSse(res: Response, data: unknown): void {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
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

async function callMastraAgent(agentId: string, prompt: string): Promise<string> {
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
      const textCandidate =
        (typeof data.text === "string" && data.text) ||
        (typeof data.response === "string" && data.response) ||
        (typeof data.output === "string" && data.output) ||
        (typeof data.content === "string" && data.content) ||
        "";

      if (textCandidate.trim()) {
        return textCandidate.trim();
      }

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
        if (lastAssistant?.content) {
          return lastAssistant.content.trim();
        }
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

  try {
    const reply = await callMastraAgent(
      "concierge-agent",
      `User ID: ${String(req.dbUserId)}\n\nMessage:\n${parsed.data.message}`,
    );
    res.json({ reply });
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "Chat service unavailable",
    });
  }
});

router.post("/trips/:tripId/staging/ai-ingest", requireAuth, async (req, res): Promise<void> => {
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

    const workflowRows = extractWorkflowRows(workflowResponse);
    const insertedCount = await persistStagingIngest(tripId, workflowRows);
    res.status(201).json({ insertedCount });
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : "AI ingest failed",
    });
  }
});

/**
 * Same ingest as ai-ingest, but proxies Mastra workflow stream to the client as SSE, then persists rows.
 */
router.post("/trips/:tripId/staging/ai-ingest-stream", requireAuth, async (req, res): Promise<void> => {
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
    const workflowRows = extractWorkflowRows(workflowState);
    const insertedCount = await persistStagingIngest(tripId, workflowRows);
    writeSse(res, { kind: "complete", insertedCount });
    res.end();
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI ingest failed";
    end(() => writeSse(res, { kind: "error", message }));
  }
});

export default router;
