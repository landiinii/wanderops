import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, tripNotesTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { requireTripAccess } from "../middlewares/requireTripAccess";
import { CreateTripNoteBody, UpdateTripNoteBody } from "@workspace/api-zod";

const router: IRouter = Router();

function formatNote(note: typeof tripNotesTable.$inferSelect) {
  return {
    id: note.id,
    tripId: note.tripId,
    locationId: note.locationId ?? null,
    groupId: note.groupId ?? null,
    title: note.title ?? null,
    content: note.content,
    isTask: note.isTask,
    dueAt: note.dueAt ? note.dueAt.toISOString() : null,
    details: note.details,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
  };
}

// List trip notes
router.get("/trips/:tripId/notes", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);

  const notes = await db
    .select()
    .from(tripNotesTable)
    .where(eq(tripNotesTable.tripId, tripId))
    .orderBy(tripNotesTable.createdAt);

  res.json(notes.map(formatNote));
});

// Create trip note
router.post("/trips/:tripId/notes", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot create notes" });
    return;
  }

  const parsed = CreateTripNoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const d = parsed.data;
  const [note] = await db
    .insert(tripNotesTable)
    .values({
      tripId,
      title: d.title ?? null,
      content: d.content,
      isTask: d.isTask ?? false,
      dueAt: d.dueAt ? new Date(d.dueAt) : null,
      details: (d.details as Record<string, unknown>) ?? {},
      locationId: d.locationId ?? null,
      groupId: d.groupId ?? null,
    })
    .returning();

  res.status(201).json(formatNote(note));
});

// Update trip note
router.patch("/trips/:tripId/notes/:noteId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const noteId = parseInt(req.params.noteId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot edit notes" });
    return;
  }

  const parsed = UpdateTripNoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const d = parsed.data;
  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (d.title !== undefined) updateData.title = d.title;
  if (d.content !== undefined) updateData.content = d.content;
  if (d.isTask !== undefined) updateData.isTask = d.isTask;
  if ("dueAt" in d) updateData.dueAt = d.dueAt ? new Date(d.dueAt) : null;
  if (d.details !== undefined) updateData.details = d.details;
  if (d.locationId !== undefined) updateData.locationId = d.locationId;
  if (d.groupId !== undefined) updateData.groupId = d.groupId;

  const [note] = await db
    .update(tripNotesTable)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .set(updateData as any)
    .where(and(eq(tripNotesTable.id, noteId), eq(tripNotesTable.tripId, tripId)))
    .returning();

  if (!note) {
    res.status(404).json({ error: "Note not found" });
    return;
  }

  res.json(formatNote(note));
});

// Delete trip note
router.delete("/trips/:tripId/notes/:noteId", requireAuth, requireTripAccess, async (req, res): Promise<void> => {
  const tripId = parseInt(req.params.tripId as string, 10);
  const noteId = parseInt(req.params.noteId as string, 10);

  if (req.dbUserRole === "Participant") {
    res.status(403).json({ error: "Participants cannot delete notes" });
    return;
  }

  const [note] = await db
    .delete(tripNotesTable)
    .where(and(eq(tripNotesTable.id, noteId), eq(tripNotesTable.tripId, tripId)))
    .returning();

  if (!note) {
    res.status(404).json({ error: "Note not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
