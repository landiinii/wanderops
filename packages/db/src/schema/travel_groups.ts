import { pgTable, serial, integer, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { tripsTable } from "./trips";

export const travelGroupsTable = pgTable("travel_groups", {
  id: serial("group_id").primaryKey(),
  tripId: integer("trip_id").notNull().references(() => tripsTable.id, { onDelete: "cascade" }),
  name: varchar("group_name", { length: 100 }).notNull(),
});

export const insertTravelGroupSchema = createInsertSchema(travelGroupsTable).omit({ id: true });
export type InsertTravelGroup = z.infer<typeof insertTravelGroupSchema>;
export type TravelGroup = typeof travelGroupsTable.$inferSelect;
