import { pgTable, text, serial, integer, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const stagingKindEnum = ["event", "asset", "opportunity", "note"] as const;
export type StagingKind = (typeof stagingKindEnum)[number];

export const stagingBufferTable = pgTable("staging_buffer", {
  id: serial("id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  /** Verbatim source line/snippet from the uploaded file (not the structured JSON). */
  rawRow: text("raw_row").notNull(),
  stagingKind: text("staging_kind", { enum: stagingKindEnum }),
  /** Normalized structured record for review/edit (events, assets, opportunities, notes). */
  parsedPayload: jsonb("parsed_payload").$type<Record<string, unknown> | null>(),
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
