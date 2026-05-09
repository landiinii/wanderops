import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, travelGroupsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { CreateTravelGroupBody } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/trips/:tripId/groups", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);
  const groups = await db
    .select()
    .from(travelGroupsTable)
    .where(eq(travelGroupsTable.tripId, tripId));
  res.json(groups.map((g) => ({ id: g.id, tripId: g.tripId, name: g.name })));
});

router.post("/trips/:tripId/groups", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create travel groups" });
    return;
  }

  const parsed = CreateTravelGroupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [group] = await db
    .insert(travelGroupsTable)
    .values({ tripId, name: parsed.data.name })
    .returning();

  res.status(201).json({ id: group.id, tripId: group.tripId, name: group.name });
});

router.delete("/trips/:tripId/groups/:groupId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawGroup = Array.isArray(req.params.groupId) ? req.params.groupId[0] : req.params.groupId;
  const tripId = parseInt(rawTrip, 10);
  const groupId = parseInt(rawGroup, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete travel groups" });
    return;
  }

  const [group] = await db
    .delete(travelGroupsTable)
    .where(and(eq(travelGroupsTable.id, groupId), eq(travelGroupsTable.tripId, tripId)))
    .returning();

  if (!group) {
    res.status(404).json({ error: "Group not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
