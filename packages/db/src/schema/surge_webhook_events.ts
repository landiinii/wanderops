import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Processed Surge webhook event ids (idempotency / dedup on retries). */
export const surgeWebhookEventsTable = pgTable("surge_webhook_events", {
  eventId: text("event_id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SurgeWebhookEvent = typeof surgeWebhookEventsTable.$inferSelect;
