import { pgTable, serial, integer, varchar, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";
import { locationsTable } from "./locations";

export const tripAssetsTable = pgTable("trip_assets", {
  id: serial("asset_id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  locationId: integer("location_id").references(() => locationsTable.id, { onDelete: "set null" }),
  category: varchar("category", { length: 50 }).notNull(), // 'lodging' | 'transportation_local'
  title: varchar("title", { length: 255 }).notNull(),
  details: jsonb("details").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertTripAssetSchema = createInsertSchema(tripAssetsTable).omit({ id: true, createdAt: true });
export type InsertTripAsset = z.infer<typeof insertTripAssetSchema>;
export type TripAsset = typeof tripAssetsTable.$inferSelect;
