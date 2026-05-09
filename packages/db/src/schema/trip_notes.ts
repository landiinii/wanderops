import { pgTable, serial, integer, varchar, text, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";
import { locationsTable } from "./locations";
import { travelGroupsTable } from "./travel_groups";

export const tripNotesTable = pgTable("trip_notes", {
  id: serial("note_id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  locationId: integer("location_id").references(() => locationsTable.id, { onDelete: "set null" }),
  groupId: integer("group_id").references(() => travelGroupsTable.id, { onDelete: "set null" }),
  title: varchar("title", { length: 255 }),
  content: text("content").notNull(),
  isTask: boolean("is_task").notNull().default(false),
  dueAt: timestamp("due_at", { withTimezone: true }),
  details: jsonb("details").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertTripNoteSchema = createInsertSchema(tripNotesTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertTripNote = z.infer<typeof insertTripNoteSchema>;
export type TripNote = typeof tripNotesTable.$inferSelect;
