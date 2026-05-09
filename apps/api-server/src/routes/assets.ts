import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, tripAssetsTable, locationsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { CreateTripAssetBody, UpdateTripAssetBody } from "@workspace/api-zod";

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

async function formatAsset(asset: typeof tripAssetsTable.$inferSelect) {
  let location = null;
  if (asset.locationId) {
    const [loc] = await db.select().from(locationsTable).where(eq(locationsTable.id, asset.locationId));
    location = loc ?? null;
  }
  return {
    id: asset.id,
    tripId: asset.tripId,
    locationId: asset.locationId ?? null,
    category: asset.category,
    title: asset.title,
    details: asset.details,
    location,
    createdAt: asset.createdAt,
  };
}

// List assets
router.get("/trips/:tripId/assets", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const category = req.query.category as string | undefined;

  const conditions = [eq(tripAssetsTable.tripId, tripId)];
  if (category) {
    conditions.push(eq(tripAssetsTable.category, category));
  }

  const assets = await db
    .select()
    .from(tripAssetsTable)
    .where(and(...conditions))
    .orderBy(tripAssetsTable.createdAt);

  const formatted = await Promise.all(assets.map(formatAsset));
  res.json(formatted);
});

// Create asset
router.post("/trips/:tripId/assets", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create trip assets" });
    return;
  }

  const parsed = CreateTripAssetBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const locationId = await resolveLocation(parsed.data);

  const [asset] = await db
    .insert(tripAssetsTable)
    .values({
      tripId,
      locationId,
      category: parsed.data.category,
      title: parsed.data.title,
      details: (parsed.data.details as Record<string, unknown>) ?? {},
    })
    .returning();

  res.status(201).json(await formatAsset(asset));
});

// Update asset
router.patch("/trips/:tripId/assets/:assetId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const assetId = parseInt(req.params.assetId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot edit trip assets" });
    return;
  }

  const parsed = UpdateTripAssetBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const data = parsed.data;
  const updateData: Partial<typeof tripAssetsTable.$inferInsert> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.category !== undefined) updateData.category = data.category;
  if (data.details !== undefined) updateData.details = data.details as Record<string, unknown>;

  if (data.locationName || data.locationId !== undefined) {
    const locationId = await resolveLocation(data);
    if (locationId !== null) updateData.locationId = locationId;
  }

  const [asset] = await db
    .update(tripAssetsTable)
    .set(updateData)
    .where(and(eq(tripAssetsTable.id, assetId), eq(tripAssetsTable.tripId, tripId)))
    .returning();

  if (!asset) {
    res.status(404).json({ error: "Asset not found" });
    return;
  }

  res.json(await formatAsset(asset));
});

// Delete asset
router.delete("/trips/:tripId/assets/:assetId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const assetId = parseInt(req.params.assetId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete trip assets" });
    return;
  }

  const [asset] = await db
    .delete(tripAssetsTable)
    .where(and(eq(tripAssetsTable.id, assetId), eq(tripAssetsTable.tripId, tripId)))
    .returning();

  if (!asset) {
    res.status(404).json({ error: "Asset not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
