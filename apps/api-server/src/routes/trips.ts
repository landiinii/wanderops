import { Router, type IRouter } from "express";
import { eq, and, count, inArray, or, sql } from "drizzle-orm";
import {
  db,
  tripsTable,
  participantsTable,
  itineraryItemsTable,
  usersTable,
  activityLogTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import {
  CreateTripBody,
  UpdateTripBody,
  GetTripParams,
  UpdateTripParams,
  DeleteTripParams,
  ListTripsQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

// List trips
router.get("/trips", requireAuth, async (req, res): Promise<void> => {
  const params = ListTripsQueryParams.safeParse(req.query);
  const status = params.success ? params.data.status : undefined;

  // Visibility:
  //   Admin     → every trip
  //   Advisor   → trips they own, plus any they were added to as a participant
  //   Participant → trips they were added to
  let scopeFilter;
  if (req.dbUserRole === "Admin") {
    scopeFilter = undefined;
  } else {
    const memberTrips = await db
      .select({ tripId: participantsTable.tripId })
      .from(participantsTable)
      .where(eq(participantsTable.userId, req.dbUserId!));
    const memberIds = memberTrips.map((p) => p.tripId);

    if (req.dbUserRole === "Advisor") {
      scopeFilter = memberIds.length
        ? or(eq(tripsTable.advisorId, req.dbUserId!), inArray(tripsTable.id, memberIds))
        : eq(tripsTable.advisorId, req.dbUserId!);
    } else {
      // Participant
      if (memberIds.length === 0) {
        res.json([]);
        return;
      }
      scopeFilter = inArray(tripsTable.id, memberIds);
    }
  }

  const where = status
    ? scopeFilter
      ? and(scopeFilter, eq(tripsTable.status, status))
      : eq(tripsTable.status, status)
    : scopeFilter;

  const trips = await db.select().from(tripsTable).where(where).orderBy(tripsTable.createdAt);

  const tripsWithCounts = await Promise.all(
    trips.map(async (trip) => {
      const [pCount] = await db
        .select({ count: count() })
        .from(participantsTable)
        .where(eq(participantsTable.tripId, trip.id));
      const [iCount] = await db
        .select({ count: count() })
        .from(itineraryItemsTable)
        .where(eq(itineraryItemsTable.tripId, trip.id));
      return {
        ...trip,
        participantCount: Number(pCount?.count ?? 0),
        itemCount: Number(iCount?.count ?? 0),
      };
    }),
  );

  res.json(tripsWithCounts);
});

// Create trip
router.post("/trips", requireAuth, async (req, res): Promise<void> => {
  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create trips" });
    return;
  }

  const parsed = CreateTripBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const d = parsed.data;
  const [trip] = await db
    .insert(tripsTable)
    .values({
      ...d,
      advisorId: req.dbUserId!,
      startDate: d.startDate instanceof Date ? d.startDate.toISOString().slice(0, 10) : String(d.startDate),
      endDate: d.endDate instanceof Date ? d.endDate.toISOString().slice(0, 10) : String(d.endDate),
    })
    .returning();

  await db.insert(activityLogTable).values({
    type: "trip_created",
    tripId: trip.id,
    description: `Trip "${trip.name}" created`,
  });

  res.status(201).json({ ...trip, participantCount: 0, itemCount: 0 });
});

// Get trip by ID
router.get("/trips/:tripId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  const participants = await db
    .select({
      id: participantsTable.id,
      tripId: participantsTable.tripId,
      userId: participantsTable.userId,
      email: usersTable.email,
      role: usersTable.role,
      joinedAt: participantsTable.joinedAt,
    })
    .from(participantsTable)
    .innerJoin(usersTable, eq(participantsTable.userId, usersTable.id))
    .where(eq(participantsTable.tripId, tripId));

  const itineraryItems = await db
    .select()
    .from(itineraryItemsTable)
    .where(eq(itineraryItemsTable.tripId, tripId))
    .orderBy(itineraryItemsTable.startTime);

  res.json({
    ...trip,
    participants,
    itineraryItems: itineraryItems.map((item) => ({
      ...item,
      endTime: item.endTime ?? null,
      notes: item.notes ?? null,
      rawDataSnapshot: item.rawDataSnapshot ?? null,
    })),
  });
});

// Update trip
router.patch("/trips/:tripId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  // Only the trip's owning advisor (or an admin) can edit the trip itself.
  if (req.dbUserRole !== "Admin" && !req.isTripAdvisor) {
    res.status(403).json({ error: "Only the trip's advisor (or an admin) can update this trip" });
    return;
  }

  const parsed = UpdateTripBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const ud = parsed.data;
  const updateSet: Record<string, unknown> = {};
  if (ud.name !== undefined) updateSet.name = ud.name;
  if (ud.status !== undefined) updateSet.status = ud.status;
  if (ud.hypeDescription !== undefined) updateSet.hypeDescription = ud.hypeDescription;
  if (ud.startDate !== undefined) updateSet.startDate = ud.startDate instanceof Date ? ud.startDate.toISOString().slice(0, 10) : String(ud.startDate);
  if (ud.endDate !== undefined) updateSet.endDate = ud.endDate instanceof Date ? ud.endDate.toISOString().slice(0, 10) : String(ud.endDate);

  const [trip] = await db
    .update(tripsTable)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .set(updateSet as any)
    .where(eq(tripsTable.id, tripId))
    .returning();

  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  const [pCount] = await db.select({ count: count() }).from(participantsTable).where(eq(participantsTable.tripId, tripId));
  const [iCount] = await db.select({ count: count() }).from(itineraryItemsTable).where(eq(itineraryItemsTable.tripId, tripId));

  res.json({ ...trip, participantCount: Number(pCount?.count ?? 0), itemCount: Number(iCount?.count ?? 0) });
});

// Delete trip
router.delete("/trips/:tripId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  if (req.dbUserRole !== "Admin" && !req.isTripAdvisor) {
    res.status(403).json({ error: "Only the trip's advisor (or an admin) can delete this trip" });
    return;
  }

  const [trip] = await db.delete(tripsTable).where(eq(tripsTable.id, tripId)).returning();
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
