import type { Request, Response, NextFunction } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";

declare global {
  namespace Express {
    interface Request {
      dbUserId?: number;
      dbUserRole?: string;
    }
  }
}

/**
 * Dev-mode passthrough — skips authentication entirely.
 * TODO: Replace with Supabase JWT verification when auth is set up.
 */
export const requireAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  // Ensure a deterministic dev user exists so FK-bound inserts succeed.
  const devClerkId = "dev-user-1";
  const devEmail = "dev@wanderops.local";

  const [existingUser] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.clerkId, devClerkId));

  if (existingUser) {
    req.dbUserId = existingUser.id;
    req.dbUserRole = existingUser.role;
    next();
    return;
  }

  const [createdUser] = await db
    .insert(usersTable)
    .values({
      clerkId: devClerkId,
      email: devEmail,
      role: "Admin",
    })
    .returning();

  req.dbUserId = createdUser.id;
  req.dbUserRole = createdUser.role;
  next();
};
