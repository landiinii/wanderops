import { Router, type IRouter } from "express";
import { eq, count, sql } from "drizzle-orm";
import {
  db,
  tripsTable,
  participantsTable,
  stagingBufferTable,
  activityLogTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.get("/dashboard/summary", requireAuth, async (req, res): Promise<void> => {
  const [totalTrips] = await db.select({ count: count() }).from(tripsTable);
  const [activeTrips] = await db.select({ count: count() }).from(tripsTable).where(eq(tripsTable.status, "active"));
  const [upcomingTrips] = await db.select({ count: count() }).from(tripsTable).where(eq(tripsTable.status, "upcoming"));
  const [totalParticipants] = await db.select({ count: count() }).from(participantsTable);
  const [pendingStaging] = await db.select({ count: count() }).from(stagingBufferTable).where(eq(stagingBufferTable.status, "Pending"));

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split("T")[0];
  const [tripsThisMonth] = await db
    .select({ count: count() })
    .from(tripsTable)
    .where(sql`${tripsTable.startDate} >= ${startOfMonth} AND ${tripsTable.startDate} <= ${endOfMonth}`);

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
    .orderBy(sql`${activityLogTable.timestamp} DESC`)
    .limit(20);

  res.json(activity);
});

export default router;
