import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db, itineraryItemsTable, activityLogTable, tripsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";

const router: IRouter = Router();

const CreateItineraryItemBody = z.object({
  type: z.enum(["Flight", "Lodging", "Activity"]),
  startTime: z.string(),
  endTime: z.string().nullable().optional(),
  location: z.string(),
  notes: z.string().nullable().optional(),
});

const UpdateItineraryItemBody = z.object({
  type: z.enum(["Flight", "Lodging", "Activity"]).optional(),
  startTime: z.string().optional(),
  endTime: z.string().nullable().optional(),
  location: z.string().optional(),
  notes: z.string().nullable().optional(),
});

const ListItineraryItemsQueryParams = z.object({
  type: z.string().optional(),
});

const AppendNoteBody = z.object({
  notes: z.string(),
});

const formatItem = (item: typeof itineraryItemsTable.$inferSelect) => ({
  id: item.id,
  tripId: item.tripId,
  type: item.type,
  startTime: item.startTime,
  endTime: item.endTime ?? null,
  location: item.location,
  notes: item.notes ?? null,
  rawDataSnapshot: item.rawDataSnapshot ?? null,
  createdAt: item.createdAt,
  createdByRole: item.createdByRole,
});

// List itinerary items
router.get("/trips/:tripId/itinerary", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  const qp = ListItineraryItemsQueryParams.safeParse(req.query);
  const type = qp.success ? qp.data.type : undefined;

  const items = await db
    .select()
    .from(itineraryItemsTable)
    .where(
      type
        ? and(eq(itineraryItemsTable.tripId, tripId), eq(itineraryItemsTable.type, type as "Flight" | "Lodging" | "Activity"))
        : eq(itineraryItemsTable.tripId, tripId),
    )
    .orderBy(itineraryItemsTable.startTime);

  res.json(items.map(formatItem));
});

// Create itinerary item
router.post("/trips/:tripId/itinerary", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create itinerary items directly." });
    return;
  }

  const parsed = CreateItineraryItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [item] = await db
    .insert(itineraryItemsTable)
    .values({
      tripId,
      type: parsed.data.type,
      startTime: new Date(parsed.data.startTime),
      endTime: parsed.data.endTime ? new Date(parsed.data.endTime) : null,
      location: parsed.data.location,
      notes: parsed.data.notes ?? null,
      createdByRole: req.dbUserRole as "Admin" | "Advisor",
    })
    .returning();

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  await db.insert(activityLogTable).values({
    type: "item_added",
    tripId,
    description: `${parsed.data.type} added to "${trip?.name ?? "trip"}" at ${parsed.data.location}`,
  });

  res.status(201).json(formatItem(item));
});

// Update itinerary item
router.patch("/trips/:tripId/itinerary/:itemId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawItem = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
  const tripId = parseInt(rawTrip, 10);
  const itemId = parseInt(rawItem, 10);

  const parsed = UpdateItineraryItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(itineraryItemsTable)
    .where(and(eq(itineraryItemsTable.id, itemId), eq(itineraryItemsTable.tripId, tripId)));

  if (!existing) {
    res.status(404).json({ error: "Itinerary item not found" });
    return;
  }

  const id = parsed.data;
  const itemUpdateSet: Record<string, unknown> = {};
  if (id.type !== undefined) itemUpdateSet.type = id.type;
  if (id.location !== undefined) itemUpdateSet.location = id.location;
  if (id.notes !== undefined) itemUpdateSet.notes = id.notes ?? null;
  if (id.startTime !== undefined) itemUpdateSet.startTime = new Date(id.startTime);
  itemUpdateSet.endTime = id.endTime ? new Date(id.endTime) : null;

  const [item] = await db
    .update(itineraryItemsTable)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .set(itemUpdateSet as any)
    .where(and(eq(itineraryItemsTable.id, itemId), eq(itineraryItemsTable.tripId, tripId)))
    .returning();

  res.json(formatItem(item));
});

// Delete itinerary item
router.delete("/trips/:tripId/itinerary/:itemId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawItem = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
  const tripId = parseInt(rawTrip, 10);
  const itemId = parseInt(rawItem, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete itinerary items" });
    return;
  }

  await db
    .delete(itineraryItemsTable)
    .where(and(eq(itineraryItemsTable.id, itemId), eq(itineraryItemsTable.tripId, tripId)));

  res.sendStatus(204);
});

// Append note
router.post("/trips/:tripId/itinerary/:itemId/notes", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawItem = Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;
  const tripId = parseInt(rawTrip, 10);
  const itemId = parseInt(rawItem, 10);

  const parsed = AppendNoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [existing] = await db
    .select()
    .from(itineraryItemsTable)
    .where(and(eq(itineraryItemsTable.id, itemId), eq(itineraryItemsTable.tripId, tripId)));

  if (!existing) {
    res.status(404).json({ error: "Itinerary item not found" });
    return;
  }

  const appendedNotes = existing.notes
    ? `${existing.notes}\n\n[Note]: ${parsed.data.notes}`
    : `[Note]: ${parsed.data.notes}`;

  const [item] = await db
    .update(itineraryItemsTable)
    .set({ notes: appendedNotes })
    .where(and(eq(itineraryItemsTable.id, itemId), eq(itineraryItemsTable.tripId, tripId)))
    .returning();

  res.status(201).json(formatItem(item));
});

export default router;
