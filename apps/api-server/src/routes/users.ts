import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";
import { UpdateMeBody } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/users/me", requireAuth, async (req, res): Promise<void> => {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.dbUserId!));
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  res.json({
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  });
});

router.patch("/users/me", requireAuth, async (req, res): Promise<void> => {
  const parsed = UpdateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  // Self-service role changes are blocked: roles are managed via Supabase
  // app_metadata (admin-only) and synced into our users table on each sign-in.
  if (parsed.data.role !== undefined) {
    res.status(403).json({
      error: "Roles are managed via Supabase app_metadata; ask an admin to change your role.",
    });
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.dbUserId!));

  res.json({
    id: user.id,
    supabaseUserId: user.supabaseUserId,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  });
});

export default router;
