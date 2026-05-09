import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  stagingBufferTable,
  itineraryEventsTable,
  locationsTable,
  activityLogTable,
  tripsTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { UploadCsvBody, ConfirmStagingItemBody } from "@workspace/api-zod";

const router: IRouter = Router();

const formatStaging = (item: typeof stagingBufferTable.$inferSelect) => ({
  id: item.id,
  tripId: item.tripId,
  rawRow: item.rawRow,
  proposedType: item.proposedType ?? null,
  proposedStartTime: item.proposedStartTime ?? null,
  proposedEndTime: item.proposedEndTime ?? null,
  proposedLocation: item.proposedLocation ?? null,
  status: item.status,
  validationErrors: item.validationErrors ?? null,
  createdAt: item.createdAt,
});

function parseCsvRow(row: string, headers: string[]): {
  proposedType?: string;
  proposedStartTime?: Date;
  proposedEndTime?: Date;
  proposedLocation?: string;
  validationErrors?: string;
} {
  const values = row.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
  const obj: Record<string, string> = {};
  headers.forEach((h, i) => {
    obj[h.toLowerCase().trim()] = values[i] ?? "";
  });

  const errors: string[] = [];
  const type = obj["type"] || obj["category"] || obj["event_type"];
  const startTime = obj["start_time"] || obj["start"] || obj["departure"] || obj["date"];
  const endTime = obj["end_time"] || obj["end"] || obj["arrival"];
  const location = obj["location"] || obj["place"] || obj["venue"] || obj["destination"];

  let parsedType: string | undefined;
  if (type) {
    const normalized = type.toLowerCase();
    if (normalized.includes("flight") || normalized.includes("air")) parsedType = "Flight";
    else if (normalized.includes("hotel") || normalized.includes("lodge") || normalized.includes("accommodation")) parsedType = "Lodging";
    else if (normalized.includes("hike") || normalized.includes("trail")) parsedType = "Hike";
    else if (normalized.includes("activity") || normalized.includes("tour") || normalized.includes("experience")) parsedType = "Activity";
    else errors.push(`Unknown type: ${type}`);
  } else {
    errors.push("Missing type/category field");
  }

  let parsedStart: Date | undefined;
  if (startTime) {
    parsedStart = new Date(startTime);
    if (isNaN(parsedStart.getTime())) {
      errors.push(`Invalid start time: ${startTime}`);
      parsedStart = undefined;
    }
  } else {
    errors.push("Missing start time");
  }

  let parsedEnd: Date | undefined;
  if (endTime) {
    parsedEnd = new Date(endTime);
    if (isNaN(parsedEnd.getTime())) parsedEnd = undefined;
  }

  if (!location) errors.push("Missing location");

  return {
    proposedType: parsedType,
    proposedStartTime: parsedStart,
    proposedEndTime: parsedEnd,
    proposedLocation: location || undefined,
    validationErrors: errors.length > 0 ? errors.join("; ") : undefined,
  };
}

// List staging items
router.get("/trips/:tripId/staging", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  const items = await db
    .select()
    .from(stagingBufferTable)
    .where(eq(stagingBufferTable.tripId, tripId))
    .orderBy(stagingBufferTable.createdAt);

  res.json(items.map(formatStaging));
});

// Upload CSV
router.post("/trips/:tripId/staging", requireAuth, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot upload CSV" });
    return;
  }

  const parsed = UploadCsvBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const lines = parsed.data.rawContent.trim().split("\n").filter(Boolean);
  if (lines.length < 2) {
    res.status(400).json({ error: "CSV must have a header row and at least one data row" });
    return;
  }

  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const dataRows = lines.slice(1);

  const insertedItems = await Promise.all(
    dataRows.map(async (row) => {
      const analyzed = parseCsvRow(row, headers);
      const [item] = await db
        .insert(stagingBufferTable)
        .values({
          tripId,
          rawRow: row,
          proposedType: (analyzed.proposedType as "Flight" | "Lodging" | "Activity") ?? null,
          proposedStartTime: analyzed.proposedStartTime ?? null,
          proposedEndTime: analyzed.proposedEndTime ?? null,
          proposedLocation: analyzed.proposedLocation ?? null,
          status: "Pending",
          validationErrors: analyzed.validationErrors ?? null,
        })
        .returning();
      return item;
    }),
  );

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  await db.insert(activityLogTable).values({
    type: "csv_uploaded",
    tripId,
    description: `${dataRows.length} rows uploaded to "${trip?.name ?? "trip"}" for review`,
  });

  res.status(201).json(insertedItems.map(formatStaging));
});

// Confirm staging item — now commits to itinerary_events
router.post("/trips/:tripId/staging/:stagingId/confirm", requireAuth, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawStg = Array.isArray(req.params.stagingId) ? req.params.stagingId[0] : req.params.stagingId;
  const tripId = parseInt(rawTrip, 10);
  const stagingId = parseInt(rawStg, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot confirm staging items" });
    return;
  }

  const parsed = ConfirmStagingItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [staging] = await db
    .update(stagingBufferTable)
    .set({ status: "Confirmed" })
    .where(and(eq(stagingBufferTable.id, stagingId), eq(stagingBufferTable.tripId, tripId)))
    .returning();

  if (!staging) {
    res.status(404).json({ error: "Staging item not found" });
    return;
  }

  // Create location from locationName
  let locationId: number | null = null;
  if (parsed.data.locationName) {
    const [loc] = await db
      .insert(locationsTable)
      .values({ name: parsed.data.locationName })
      .returning();
    locationId = loc.id;
  }

  // Commit to itinerary_events
  const [event] = await db
    .insert(itineraryEventsTable)
    .values({
      tripId,
      locationId,
      title: parsed.data.title,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime ?? null,
      eventType: parsed.data.eventType,
      isBackup: false,
      details: parsed.data.details ?? {},
    })
    .returning();

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  await db.insert(activityLogTable).values({
    type: "item_confirmed",
    tripId,
    description: `"${parsed.data.title}" confirmed for "${trip?.name ?? "trip"}"`,
  });

  res.status(201).json({
    id: event.id,
    tripId: event.tripId,
    locationId: event.locationId ?? null,
    title: event.title,
    startTime: event.startTime,
    endTime: event.endTime ?? null,
    eventType: event.eventType,
    isBackup: event.isBackup,
    details: event.details,
    location: null,
    resources: [],
    createdAt: event.createdAt,
  });
});

// Discard staging item
router.delete("/trips/:tripId/staging/:stagingId", requireAuth, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawStg = Array.isArray(req.params.stagingId) ? req.params.stagingId[0] : req.params.stagingId;
  const tripId = parseInt(rawTrip, 10);
  const stagingId = parseInt(rawStg, 10);

  const [item] = await db
    .update(stagingBufferTable)
    .set({ status: "Discarded" })
    .where(and(eq(stagingBufferTable.id, stagingId), eq(stagingBufferTable.tripId, tripId)))
    .returning();

  if (!item) {
    res.status(404).json({ error: "Staging item not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
