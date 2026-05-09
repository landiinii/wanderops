import { pgTable, serial, integer, varchar, timestamp, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";
import { locationsTable } from "./locations";

export const itineraryEventsTable = pgTable("itinerary_events", {
  id: serial("event_id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  locationId: integer("location_id").references(() => locationsTable.id, { onDelete: "set null" }),
  title: varchar("title", { length: 255 }).notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(),
  endTime: timestamp("end_time", { withTimezone: true }),
  eventType: varchar("event_type", { length: 50 }).notNull(),
  isBackup: boolean("is_backup").notNull().default(false),
  details: jsonb("details").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertItineraryEventSchema = createInsertSchema(itineraryEventsTable).omit({ id: true, createdAt: true });
export type InsertItineraryEvent = z.infer<typeof insertItineraryEventSchema>;
export type ItineraryEvent = typeof itineraryEventsTable.$inferSelect;
