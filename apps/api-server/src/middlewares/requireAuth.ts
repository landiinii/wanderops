import type { Request, Response, NextFunction } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { getSupabaseAdmin } from "../lib/supabaseAdmin";

declare global {
  namespace Express {
    interface Request {
      dbUserId?: number;
      dbUserRole?: string;
      supabaseUserId?: string;
    }
  }
}

type DbRole = "Admin" | "Advisor" | "Participant";
const VALID_ROLES: readonly DbRole[] = ["Admin", "Advisor", "Participant"];

function isValidRole(value: unknown): value is DbRole {
  return typeof value === "string" && (VALID_ROLES as readonly string[]).includes(value);
}

/**
 * Extract a Supabase access token from the Authorization header.
 */
function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

/**
 * Look up (or create) the row in our `users` table that corresponds to a
 * verified Supabase user. Synchronises `app_metadata.role` from the JWT
 * onto the local row so admins can promote/demote users via the Supabase
 * dashboard without touching our DB directly.
 */
async function syncUser(args: {
  supabaseUserId: string;
  email: string;
  metadataRole: string | undefined;
}): Promise<{ id: number; role: DbRole }> {
  const { supabaseUserId, email, metadataRole } = args;

  const overrideRole: DbRole | undefined = isValidRole(metadataRole) ? metadataRole : undefined;

  // 1. Match by Supabase id (the steady-state path).
  const [byId] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.supabaseUserId, supabaseUserId));

  if (byId) {
    if (overrideRole && overrideRole !== byId.role) {
      const [updated] = await db
        .update(usersTable)
        .set({ role: overrideRole, email })
        .where(eq(usersTable.id, byId.id))
        .returning();
      return { id: updated.id, role: updated.role as DbRole };
    }
    if (byId.email !== email) {
      await db.update(usersTable).set({ email }).where(eq(usersTable.id, byId.id));
    }
    return { id: byId.id, role: byId.role as DbRole };
  }

  // 2. Match by email — covers two cases:
  //    - Advisor pre-invited this person (placeholder row, supabaseUserId null)
  //    - User signed in with a different identity that resolves to the same email
  const [byEmail] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, email));

  if (byEmail) {
    const [updated] = await db
      .update(usersTable)
      .set({
        supabaseUserId,
        role: overrideRole ?? (byEmail.role as DbRole),
      })
      .where(eq(usersTable.id, byEmail.id))
      .returning();
    return { id: updated.id, role: updated.role as DbRole };
  }

  // 3. Brand-new user — default to Advisor (open sign-up; admins must be
  //    explicitly promoted via Supabase app_metadata).
  //
  // The first time a user signs in, the SPA fires several parallel API
  // requests (/users/me, /dashboard/summary, /trips?...) which all hit
  // this branch concurrently. Use ON CONFLICT DO NOTHING to make the
  // insert idempotent across racers, then re-read the winner.
  const inserted = await db
    .insert(usersTable)
    .values({
      supabaseUserId,
      email,
      role: overrideRole ?? "Advisor",
    })
    .onConflictDoNothing({ target: usersTable.supabaseUserId })
    .returning();

  if (inserted.length > 0) {
    return { id: inserted[0].id, role: inserted[0].role as DbRole };
  }

  const [winner] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.supabaseUserId, supabaseUserId));
  if (!winner) {
    throw new Error("User sync failed: row missing after conflict");
  }
  return { id: winner.id, role: winner.role as DbRole };
}

export const requireAuth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return;
  }

  let claims: Record<string, unknown>;
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims) {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }
    claims = data.claims as Record<string, unknown>;
  } catch (err) {
    req.log?.error({ err }, "supabase.auth.getClaims failed");
    res.status(401).json({ error: "Token verification failed" });
    return;
  }

  const supabaseUserId = typeof claims.sub === "string" ? claims.sub : null;
  const email = typeof claims.email === "string" ? claims.email : null;
  if (!supabaseUserId || !email) {
    res.status(401).json({ error: "Token is missing required claims (sub, email)" });
    return;
  }

  // Authorization-relevant role lives in app_metadata (admin-controlled).
  // Never trust user_metadata for this — it's user-editable.
  const appMetadata = (claims.app_metadata ?? {}) as Record<string, unknown>;
  const metadataRole = typeof appMetadata.role === "string" ? appMetadata.role : undefined;

  try {
    const { id, role } = await syncUser({ supabaseUserId, email, metadataRole });
    req.dbUserId = id;
    req.dbUserRole = role;
    req.supabaseUserId = supabaseUserId;
    next();
  } catch (err) {
    req.log?.error({ err }, "Failed to sync Supabase user into local users table");
    res.status(500).json({ error: "Failed to load user profile" });
  }
};
