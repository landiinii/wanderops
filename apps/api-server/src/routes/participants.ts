import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, participantsTable, usersTable, activityLogTable, tripsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { InviteParticipantBody } from "@workspace/api-zod";

const router: IRouter = Router();

// List participants
router.get("/trips/:tripId/participants", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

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

  res.json(participants);
});

// Invite participant
router.post("/trips/:tripId/participants", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const tripId = parseInt(raw, 10);

  // Only the trip's owning advisor (or an admin) can add participants.
  if (req.dbUserRole !== "Admin" && !req.isTripAdvisor) {
    res.status(403).json({ error: "Only the trip's advisor (or an admin) can invite participants" });
    return;
  }

  const parsed = InviteParticipantBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { email } = parsed.data;

  // Look up the user by email, or create a placeholder
  let [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
  if (!user) {
    // Placeholder for invitees who haven't signed up yet.
    // supabaseUserId stays null until they complete first sign-in (see requireAuth).
    const [created] = await db
      .insert(usersTable)
      .values({ email, role: "Participant" })
      .returning();
    user = created;
  }

  // Check if already a participant
  const [existing] = await db
    .select()
    .from(participantsTable)
    .where(and(eq(participantsTable.tripId, tripId), eq(participantsTable.userId, user.id)));

  if (existing) {
    res.status(409).json({ error: "User is already a participant" });
    return;
  }

  const [participant] = await db
    .insert(participantsTable)
    .values({ tripId, userId: user.id })
    .returning();

  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  await db.insert(activityLogTable).values({
    type: "participant_invited",
    tripId,
    description: `${email} invited to "${trip?.name ?? "trip"}"`,
  });

  res.status(201).json({
    id: participant.id,
    tripId: participant.tripId,
    userId: participant.userId,
    email: user.email,
    role: user.role,
    joinedAt: participant.joinedAt,
  });
});

// Remove participant
router.delete("/trips/:tripId/participants/:participantId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const rawTrip = Array.isArray(req.params.tripId) ? req.params.tripId[0] : req.params.tripId;
  const rawPart = Array.isArray(req.params.participantId) ? req.params.participantId[0] : req.params.participantId;
  const tripId = parseInt(rawTrip, 10);
  const participantId = parseInt(rawPart, 10);

  if (req.dbUserRole !== "Admin" && !req.isTripAdvisor) {
    res.status(403).json({ error: "Only the trip's advisor (or an admin) can remove participants" });
    return;
  }

  const [p] = await db
    .delete(participantsTable)
    .where(and(eq(participantsTable.id, participantId), eq(participantsTable.tripId, tripId)))
    .returning();

  if (!p) {
    res.status(404).json({ error: "Participant not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
