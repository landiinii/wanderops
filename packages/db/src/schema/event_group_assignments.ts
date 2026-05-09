import { pgTable, integer, primaryKey } from "drizzle-orm/pg-core";
import { itineraryEventsTable } from "./itinerary_events";
import { travelGroupsTable } from "./travel_groups";

export const eventGroupAssignmentsTable = pgTable(
  "event_group_assignments",
  {
    eventId: integer("event_id")
      .notNull()
      .references(() => itineraryEventsTable.id, { onDelete: "cascade" }),
    groupId: integer("group_id")
      .notNull()
      .references(() => travelGroupsTable.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.groupId] })],
);
