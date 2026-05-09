import { Router, type IRouter } from "express";
import { eq, and, count, inArray, sql } from "drizzle-orm";
import {
  db,
  tripsTable,
  participantsTable,
  stagingBufferTable,
  activityLogTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

/**
 * Resolve the set of trip IDs the current user is allowed to see in
 * dashboard aggregates. Returns `null` to mean "all trips" (admins).
 */
async function getAccessibleTripIds(userId: number, role: string | undefined): Promise<number[] | null> {
  if (role === "Admin") return null;

  const ownedTrips =
    role === "Advisor"
      ? await db
          .select({ id: tripsTable.id })
          .from(tripsTable)
          .where(eq(tripsTable.advisorId, userId))
      : [];

  const memberTrips = await db
    .select({ id: participantsTable.tripId })
    .from(participantsTable)
    .where(eq(participantsTable.userId, userId));

  const ids = new Set<number>();
  ownedTrips.forEach((t) => ids.add(t.id));
  memberTrips.forEach((t) => ids.add(t.id));
  return Array.from(ids);
}

router.get("/dashboard/summary", requireAuth, async (req, res): Promise<void> => {
  const accessible = await getAccessibleTripIds(req.dbUserId!, req.dbUserRole);

  if (accessible !== null && accessible.length === 0) {
    res.json({
      totalTrips: 0,
      activeTrips: 0,
      upcomingTrips: 0,
      totalParticipants: 0,
      pendingStagingItems: 0,
      tripsThisMonth: 0,
    });
    return;
  }

  const tripScope = accessible === null ? undefined : inArray(tripsTable.id, accessible);
  const stagingScope = accessible === null ? undefined : inArray(stagingBufferTable.tripId, accessible);
  const partScope = accessible === null ? undefined : inArray(participantsTable.tripId, accessible);

  const [totalTrips] = await db.select({ count: count() }).from(tripsTable).where(tripScope);
  const [activeTrips] = await db
    .select({ count: count() })
    .from(tripsTable)
    .where(tripScope ? and(tripScope, eq(tripsTable.status, "active")) : eq(tripsTable.status, "active"));
  const [upcomingTrips] = await db
    .select({ count: count() })
    .from(tripsTable)
    .where(tripScope ? and(tripScope, eq(tripsTable.status, "upcoming")) : eq(tripsTable.status, "upcoming"));
  const [totalParticipants] = await db.select({ count: count() }).from(participantsTable).where(partScope);
  const [pendingStaging] = await db
    .select({ count: count() })
    .from(stagingBufferTable)
    .where(
      stagingScope
        ? and(stagingScope, eq(stagingBufferTable.status, "Pending"))
        : eq(stagingBufferTable.status, "Pending"),
    );

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split("T")[0];
  const monthFilter = sql`${tripsTable.startDate} >= ${startOfMonth} AND ${tripsTable.startDate} <= ${endOfMonth}`;
  const [tripsThisMonth] = await db
    .select({ count: count() })
    .from(tripsTable)
    .where(tripScope ? and(tripScope, monthFilter) : monthFilter);

  res.json({
    totalTrips: Number(totalTrips?.count ?? 0),
    activeTrips: Number(activeTrips?.count ?? 0),
    upcomingTrips: Number(upcomingTrips?.count ?? 0),
    totalParticipants: Number(totalParticipants?.count ?? 0),
    pendingStagingItems: Number(pendingStaging?.count ?? 0),
    tripsThisMonth: Number(tripsThisMonth?.count ?? 0),
  });
});

router.get("/dashboard/activity", requireAuth, async (req, res): Promise<void> => {
  const accessible = await getAccessibleTripIds(req.dbUserId!, req.dbUserRole);

  if (accessible !== null && accessible.length === 0) {
    res.json([]);
    return;
  }

  const scope = accessible === null ? undefined : inArray(activityLogTable.tripId, accessible);

  const activity = await db
    .select({
      id: activityLogTable.id,
      type: activityLogTable.type,
      tripId: activityLogTable.tripId,
      tripName: tripsTable.name,
      description: activityLogTable.description,
      timestamp: activityLogTable.timestamp,
    })
    .from(activityLogTable)
    .innerJoin(tripsTable, eq(activityLogTable.tripId, tripsTable.id))
    .where(scope)
    .orderBy(sql`${activityLogTable.timestamp} DESC`)
    .limit(20);

  res.json(activity);
});

export default router;
