import { pgTable, text, serial, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  // Nullable so an advisor can invite a participant by email before they sign up.
  // On first sign-in we look the row up by email and stamp the Supabase auth.users.id here.
  supabaseUserId: uuid("supabase_user_id").unique(),
  email: text("email").notNull().unique(),
  /** E.164 (e.g. +15551234567). Used to match inbound Surge SMS to a user. */
  phoneE164: text("phone_e164").unique(),
  role: text("role", { enum: ["Admin", "Advisor", "Participant"] }).notNull().default("Participant"),
  /**
   * Free-form notes the advisor maintains (recommended restaurants by area, airline/hotel contacts, etc.).
   * Injected into AI prompts for trip planning, concierge, and ingest — not shown to travelers via API.
   */
  advisorContext: text("advisor_context"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
