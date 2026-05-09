import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, opportunitiesTable, locationsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { CreateOpportunityBody, UpdateOpportunityBody } from "@workspace/api-zod";

const router: IRouter = Router();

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

async function formatOpportunity(opp: typeof opportunitiesTable.$inferSelect) {
  let location = null;
  if (opp.locationId) {
    const [loc] = await db.select().from(locationsTable).where(eq(locationsTable.id, opp.locationId));
    location = loc ?? null;
  }
  return {
    id: opp.id,
    tripId: opp.tripId,
    locationId: opp.locationId ?? null,
    title: opp.title,
    details: opp.details,
    location,
    createdAt: opp.createdAt,
  };
}

// List opportunities
router.get("/trips/:tripId/opportunities", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);

  const opps = await db
    .select()
    .from(opportunitiesTable)
    .where(eq(opportunitiesTable.tripId, tripId))
    .orderBy(opportunitiesTable.createdAt);

  const formatted = await Promise.all(opps.map(formatOpportunity));
  res.json(formatted);
});

// Create opportunity
router.post("/trips/:tripId/opportunities", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create opportunities" });
    return;
  }

  const parsed = CreateOpportunityBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const locationId = await resolveLocation(parsed.data);

  const [opp] = await db
    .insert(opportunitiesTable)
    .values({
      tripId,
      locationId,
      title: parsed.data.title,
      details: (parsed.data.details as Record<string, unknown>) ?? {},
    })
    .returning();

  res.status(201).json(await formatOpportunity(opp));
});

// Update opportunity
router.patch("/trips/:tripId/opportunities/:oppId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const oppId = parseInt(req.params.oppId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot edit opportunities" });
    return;
  }

  const parsed = UpdateOpportunityBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;
  const updateData: Partial<typeof opportunitiesTable.$inferInsert> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.details !== undefined) updateData.details = data.details as Record<string, unknown>;

  if (data.locationName || data.locationId !== undefined) {
    const locationId = await resolveLocation(data);
    if (locationId !== null) updateData.locationId = locationId;
  }

  const [opp] = await db
    .update(opportunitiesTable)
    .set(updateData)
    .where(and(eq(opportunitiesTable.id, oppId), eq(opportunitiesTable.tripId, tripId)))
    .returning();

  if (!opp) {
    res.status(404).json({ error: "Opportunity not found" });
    return;
  }

  res.json(await formatOpportunity(opp));
});

// Delete opportunity
router.delete("/trips/:tripId/opportunities/:oppId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const oppId = parseInt(req.params.oppId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete opportunities" });
    return;
  }

  const [opp] = await db
    .delete(opportunitiesTable)
    .where(and(eq(opportunitiesTable.id, oppId), eq(opportunitiesTable.tripId, tripId)))
    .returning();

  if (!opp) {
    res.status(404).json({ error: "Opportunity not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
