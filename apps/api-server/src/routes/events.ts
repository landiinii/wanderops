import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import {
  db,
  itineraryEventsTable,
  eventResourcesTable,
  locationsTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import {
  CreateItineraryEventBody,
  UpdateItineraryEventBody,
  CreateEventResourceBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

async function formatEvent(event: typeof itineraryEventsTable.$inferSelect) {
  let location = null;
  if (event.locationId) {
    const [loc] = await db
      .select()
      .from(locationsTable)
      .where(eq(locationsTable.id, event.locationId));
    location = loc ?? null;
  }

  const resources = await db
    .select()
    .from(eventResourcesTable)
    .where(eq(eventResourcesTable.eventId, event.id));

  return {
    id: event.id,
    tripId: event.tripId,
    locationId: event.locationId ?? null,
    title: event.title,
    startTime: event.startTime,
    endTime: event.endTime ?? null,
    eventType: event.eventType,
    isBackup: event.isBackup,
    details: event.details,
    location,
    resources,
    createdAt: event.createdAt,
  };
}

async function resolveLocation(data: {
  locationId?: number | null;
  locationName?: string;
  locationAddress?: string;
  locationGoogleMapsUrl?: string;
  locationNotes?: string;
}): Promise<number | null> {
  if (data.locationId) return data.locationId;
  if (data.locationName) {
    const [loc] = await db
      .insert(locationsTable)
      .values({
        name: data.locationName,
        address: data.locationAddress ?? null,
        googleMapsUrl: data.locationGoogleMapsUrl ?? null,
        notes: data.locationNotes ?? null,
      })
      .returning();
    return loc.id;
  }
  return null;
}

// List events
router.get("/trips/:tripId/events", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  const events = await db
    .select()
    .from(itineraryEventsTable)
    .where(eq(itineraryEventsTable.tripId, tripId))
    .orderBy(itineraryEventsTable.startTime);

  const formatted = await Promise.all(events.map(formatEvent));
  res.json(formatted);
});

// Create event
router.post("/trips/:tripId/events", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create itinerary events" });
    return;
  }

  const parsed = CreateItineraryEventBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const locationId = await resolveLocation(parsed.data);

  const [event] = await db
    .insert(itineraryEventsTable)
    .values({
      tripId,
      locationId,
      title: parsed.data.title,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime ?? null,
      eventType: parsed.data.eventType,
      isBackup: parsed.data.isBackup ?? false,
      details: parsed.data.details ?? {},
    })
    .returning();

  res.status(201).json(await formatEvent(event));
});

// Update event
router.patch("/trips/:tripId/events/:eventId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawEvent = Array.isArray(req.params.eventId) ? req.params.eventId[0] : req.params.eventId;
  const tripId = parseInt(rawTrip, 10);
  const eventId = parseInt(rawEvent, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot edit itinerary events" });
    return;
  }

  const parsed = UpdateItineraryEventBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;

  const updateData: Partial<typeof itineraryEventsTable.$inferInsert> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.eventType !== undefined) updateData.eventType = data.eventType;
  if (data.startTime !== undefined) updateData.startTime = data.startTime;
  if ("endTime" in data) {
    const et = data.endTime as string | null | undefined;
    updateData.endTime = et ? new Date(et) : null;
  }
  if (data.isBackup !== undefined) updateData.isBackup = data.isBackup;
  if (data.details !== undefined) updateData.details = data.details as Record<string, unknown>;

  if (data.locationName || data.locationId !== undefined) {
    const locationId = await resolveLocation(data);
    if (locationId !== null) updateData.locationId = locationId;
  }

  const [event] = await db
    .update(itineraryEventsTable)
    .set(updateData)
    .where(and(eq(itineraryEventsTable.id, eventId), eq(itineraryEventsTable.tripId, tripId)))
    .returning();

  if (!event) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  res.json(await formatEvent(event));
});

// Delete event
router.delete("/trips/:tripId/events/:eventId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawEvent = Array.isArray(req.params.eventId) ? req.params.eventId[0] : req.params.eventId;
  const tripId = parseInt(rawTrip, 10);
  const eventId = parseInt(rawEvent, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete events" });
    return;
  }

  const [event] = await db
    .delete(itineraryEventsTable)
    .where(and(eq(itineraryEventsTable.id, eventId), eq(itineraryEventsTable.tripId, tripId)))
    .returning();

  if (!event) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  res.sendStatus(204);
});

// List resources
router.get("/trips/:tripId/events/:eventId/resources", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawEvent = Array.isArray(req.params.eventId) ? req.params.eventId[0] : req.params.eventId;
  const eventId = parseInt(rawEvent, 10);
  const resources = await db
    .select()
    .from(eventResourcesTable)
    .where(eq(eventResourcesTable.eventId, eventId));
  res.json(resources);
});

// Add resource
router.post("/trips/:tripId/events/:eventId/resources", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawEvent = Array.isArray(req.params.eventId) ? req.params.eventId[0] : req.params.eventId;
  const eventId = parseInt(rawEvent, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot add resources" });
    return;
  }

  const parsed = CreateEventResourceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [resource] = await db
    .insert(eventResourcesTable)
    .values({ eventId, label: parsed.data.label, url: parsed.data.url })
    .returning();

  res.status(201).json(resource);
});

// Delete resource
router.delete("/trips/:tripId/events/:eventId/resources/:resourceId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawRes = Array.isArray(req.params.resourceId) ? req.params.resourceId[0] : req.params.resourceId;
  const resourceId = parseInt(rawRes, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete resources" });
    return;
  }

  const [resource] = await db
    .delete(eventResourcesTable)
    .where(eq(eventResourcesTable.id, resourceId))
    .returning();

  if (!resource) {
    res.status(404).json({ error: "Resource not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
