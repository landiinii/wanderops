import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { UpdateMeBody } from "@workspace/api-zod";
import { normalizePhoneE164ForDb } from "../lib/phoneE164";

const router: IRouter = Router();

function meJson(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    email: user.email,
    role: user.role,
    advisorContext: user.advisorContext ?? null,
    phoneE164: user.phoneE164 ?? null,
    createdAt: user.createdAt,
  };
}

router.get("/users/me", requireAuth, async (req, res): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.dbUserId!));
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json(meJson(user));
});

router.patch("/users/me", requireAuth, async (req, res): Promise<void> => {
  const parsed = UpdateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  if (parsed.data.role !== undefined) {
    res.status(403).json({
      error: "Roles are managed via Supabase app_metadata; ask an admin to change your role.",
    });
    return;
  }

  const hasAdvisor = parsed.data.advisorContext !== undefined;
  const hasPhone = parsed.data.phoneE164 !== undefined;

  if (!hasAdvisor && !hasPhone) {
    res.status(400).json({ error: "No updatable fields provided." });
    return;
  }

  if (hasAdvisor) {
    const role = req.dbUserRole;
    if (role !== "Advisor" && role !== "Admin") {
      res.status(403).json({ error: "Only advisors can update advisor context." });
      return;
    }
  }

  let phoneValue: string | null | undefined;
  if (hasPhone) {
    const normalized = normalizePhoneE164ForDb(parsed.data.phoneE164!);
    if (!normalized.ok) {
      res.status(400).json({ error: normalized.error });
      return;
    }
    phoneValue = normalized.value;
  }

  const updates: { advisorContext?: string | null; phoneE164?: string | null } = {};
  if (hasAdvisor) {
    updates.advisorContext = parsed.data.advisorContext ?? null;
  }
  if (hasPhone) {
    updates.phoneE164 = phoneValue!;
  }

  try {
    const [updated] = await db
      .update(usersTable)
      .set(updates)
      .where(eq(usersTable.id, req.dbUserId!))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json(meJson(updated));
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: string }).code === "23505"
    ) {
      res.status(409).json({ error: "That phone number is already registered to another account." });
      return;
    }
    throw err;
  }
});

export default router;
