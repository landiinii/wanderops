import type { Request, Response, NextFunction } from "express";
import { and, eq } from "drizzle-orm";
import { db, tripsTable, participantsTable } from "@workspace/db";

declare global {
  namespace Express {
    interface Request {
      /** Whether the current user is the advisor (owner) of `req.params.tripId`. */
      isTripAdvisor?: boolean;
    }
  }
}

/**
 * Trip-level access gate. Must run AFTER `requireAuth` so `req.dbUserId`
 * and `req.dbUserRole` are populated.
 *
 * Access rules:
 *   - Admin: full access to every trip.
 *   - Advisor (owner): full access to trips where trips.advisor_id === req.dbUserId.
 *   - Other Advisors / Participants: read access if they are in the
 *     participants table for this trip; otherwise 403.
 *
 * Per-handler write/role restrictions (e.g. "Participants cannot create
 * trips") still apply on top of this.
 */
export const requireTripAccess = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isInteger(tripId) || tripId <= 0) {
    res.status(400).json({ error: "Invalid tripId" });
    return;
  }

  if (req.dbUserId === undefined) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  if (req.dbUserRole === "Admin") {
    req.isTripAdvisor = true;
    next();
    return;
  }

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  if (trip.advisorId === req.dbUserId) {
    req.isTripAdvisor = true;
    next();
    return;
  }

  const [participant] = await db
    .select({ id: participantsTable.id })
    .from(participantsTable)
    .where(
      and(eq(participantsTable.tripId, tripId), eq(participantsTable.userId, req.dbUserId)),
    );

  if (participant) {
    req.isTripAdvisor = false;
    next();
    return;
  }

  res.status(403).json({ error: "You do not have access to this trip" });
};
