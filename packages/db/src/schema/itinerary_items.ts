import { pgTable, text, serial, integer, timestamp, json } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const itineraryItemsTable = pgTable("itinerary_items", {
  id: serial("id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["Flight", "Lodging", "Activity"] }).notNull(),
  startTime: timestamp("start_time", { withTimezone: true }).notNull(),
  endTime: timestamp("end_time", { withTimezone: true }),
  location: text("location").notNull(),
  notes: text("notes"),
  rawDataSnapshot: text("raw_data_snapshot"),
  createdByRole: text("created_by_role", { enum: ["Admin", "Advisor", "Participant"] }).notNull().default("Advisor"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertItineraryItemSchema = createInsertSchema(itineraryItemsTable).omit({ id: true, createdAt: true });
export type InsertItineraryItem = z.infer<typeof insertItineraryItemSchema>;
export type ItineraryItem = typeof itineraryItemsTable.$inferSelect;
