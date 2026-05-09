import { pgTable, text, serial, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const usersTable = pgTable("users", {
  id: serial("id").primaryKey(),
  // Nullable so an advisor can invite a participant by email before they sign up.
  // On first sign-in we look the row up by email and stamp the Supabase auth.users.id here.
  supabaseUserId: uuid("supabase_user_id").unique(),
  email: text("email").notNull().unique(),
  role: text("role", { enum: ["Admin", "Advisor", "Participant"] }).notNull().default("Participant"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
