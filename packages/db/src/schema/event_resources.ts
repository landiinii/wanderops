import { pgTable, serial, integer, varchar, text } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { itineraryEventsTable } from "./itinerary_events";

export const eventResourcesTable = pgTable("event_resources", {
  id: serial("resource_id").primaryKey(),
  eventId: integer("event_id")
    .notNull()
    .references(() => itineraryEventsTable.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 100 }).notNull(),
  url: text("url").notNull(),
});

export const insertEventResourceSchema = createInsertSchema(eventResourcesTable).omit({ id: true });
export type InsertEventResource = z.infer<typeof insertEventResourceSchema>;
export type EventResource = typeof eventResourcesTable.$inferSelect;
