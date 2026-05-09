import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const stagingBufferTable = pgTable("staging_buffer", {
  id: serial("id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  rawRow: text("raw_row").notNull(),
  proposedType: text("proposed_type", { enum: ["Flight", "Lodging", "Activity"] }),
  proposedStartTime: timestamp("proposed_start_time", { withTimezone: true }),
  proposedEndTime: timestamp("proposed_end_time", { withTimezone: true }),
  proposedLocation: text("proposed_location"),
  status: text("status", { enum: ["Pending", "Confirmed", "Discarded"] }).notNull().default("Pending"),
  validationErrors: text("validation_errors"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertStagingItemSchema = createInsertSchema(stagingBufferTable).omit({ id: true, createdAt: true });
export type InsertStagingItem = z.infer<typeof insertStagingItemSchema>;
export type StagingItem = typeof stagingBufferTable.$inferSelect;
