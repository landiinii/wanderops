import { Router, type IRouter } from "express";
import type { IncomingHttpHeaders } from "node:http";
import { eq } from "drizzle-orm";
import Surge from "@surgeapi/node";
import type { MessageReceivedWebhookEvent } from "@surgeapi/node/resources/webhooks.js";
import { db, surgeWebhookEventsTable, usersTable } from "@workspace/db";
import { callMastraAgent } from "../lib/mastraAgentCall";
import { buildConciergePromptForAllowedTrips, fetchParticipantTripIds } from "../lib/conciergeSession";
import { normalizePhoneE164Lookup } from "../lib/phoneE164";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const SMS_OUT_MAX = 1500;

function flattenHeaders(headers: IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    out[k] = Array.isArray(v) ? v[0]! : v;
  }
  return out;
}

function clipSms(body: string): string {
  if (body.length <= SMS_OUT_MAX) return body;
  return `${body.slice(0, SMS_OUT_MAX - 1)}…`;
}

function surgeClient(): Surge | null {
  const apiKey = process.env.SURGE_API_KEY;
  if (!apiKey) return null;
  const webhookSigningSecret =
    process.env.SURGE_WEBHOOK_SIGNING_SECRET ?? process.env.SURGE_WEBHOOK_SECRET ?? null;
  return new Surge({ apiKey, webhookSigningSecret });
}

function isMessageReceived(event: unknown): event is MessageReceivedWebhookEvent {
  return (
    typeof event === "object" &&
    event !== null &&
    (event as MessageReceivedWebhookEvent).type === "message.received"
  );
}

async function sendSmsReply(toE164: string, body: string): Promise<void> {
  const accountId = process.env.SURGE_ACCOUNT_ID;
  const client = surgeClient();
  if (!client || !accountId) {
    logger.warn("Surge SMS outbound skipped: SURGE_API_KEY or SURGE_ACCOUNT_ID not set");
    return;
  }
  await client.messages.create(accountId, {
    body: clipSms(body),
    conversation: { contact: { phone_number: toE164 } },
  });
}

router.post("/", async (req, res): Promise<void> => {
  const secret =
    process.env.SURGE_WEBHOOK_SIGNING_SECRET ?? process.env.SURGE_WEBHOOK_SECRET ?? null;
  if (!secret) {
    logger.error("Surge webhook rejected: set SURGE_WEBHOOK_SIGNING_SECRET or SURGE_WEBHOOK_SECRET");
    res.status(503).json({ error: "Webhook signing not configured" });
    return;
  }

  const buf = req.body;
  if (!Buffer.isBuffer(buf)) {
    res.status(400).json({ error: "Expected raw body" });
    return;
  }

  const rawString = buf.toString("utf8");
  const client = surgeClient();
  if (!client) {
    res.status(503).json({ error: "Surge API not configured" });
    return;
  }

  let event: unknown;
  try {
    event = client.webhooks.unwrap(rawString, { headers: flattenHeaders(req.headers) });
  } catch (err) {
    logger.warn({ err }, "Surge webhook signature verification failed");
    res.status(401).end();
    return;
  }

  if (!isMessageReceived(event)) {
    res.status(200).end();
    return;
  }

  const toPhone = event.data.conversation.contact.phone_number;
  const messageId = event.data.id;

  const inserted = await db
    .insert(surgeWebhookEventsTable)
    .values({ eventId: `surge:mr:${messageId}` })
    .onConflictDoNothing({ target: surgeWebhookEventsTable.eventId })
    .returning({ eventId: surgeWebhookEventsTable.eventId });

  if (inserted.length === 0) {
    res.status(200).end();
    return;
  }

  const inboundText = (event.data.body ?? "").trim();

  const normalized = normalizePhoneE164Lookup(toPhone);
  if (!normalized) {
    await sendSmsReply(
      toPhone,
      "We could not read your phone number. Please sign in to the Wander-Ops app and add a valid mobile number under Profile (E.164, e.g. +15551234567).",
    );
    res.status(200).end();
    return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.phoneE164, normalized));

  if (!user) {
    await sendSmsReply(
      toPhone,
      "We couldn't find an account for this number. Open the Wander-Ops app, sign in, and add this phone under Profile, then text again.",
    );
    res.status(200).end();
    return;
  }

  if (user.role !== "Participant") {
    await sendSmsReply(
      toPhone,
      "This SMS concierge is for travelers on active trips. Please use the Wander-Ops web app for advisor tools.",
    );
    res.status(200).end();
    return;
  }

  const tripIds = await fetchParticipantTripIds(user.id);

  try {
    let prompt: string;
    let memoryOpts: { memory: { thread: string; resource: string } };

    if (tripIds.length === 0) {
      prompt = `User ID: ${String(user.id)}\n\nMessage:\n${inboundText || "(empty message)"}`;
      memoryOpts = {
        memory: { thread: `sms:user:${user.id}`, resource: `user:${user.id}` },
      };
    } else {
      const parts = await buildConciergePromptForAllowedTrips(user.id, "Participant", tripIds, {
        thread: `sms:user:${user.id}`,
        resource: `user:${user.id}`,
      });
      prompt = `${parts.conciergeContext}${parts.advisorPlaybooks}User ID: ${String(user.id)}\n\nMessage:\n${inboundText || "(empty message)"}`;
      memoryOpts = { memory: parts.memory };
    }

    const { text: reply } = await callMastraAgent("concierge-agent", prompt, memoryOpts);
    await sendSmsReply(toPhone, reply || "Thanks for your message. Your concierge will follow up shortly.");
  } catch (err) {
    logger.error({ err, userId: user.id }, "Surge concierge Mastra or SMS send failed");
    try {
      await sendSmsReply(
        toPhone,
        "Your concierge is briefly unavailable. Please try again in a few minutes or open your trip in the app.",
      );
    } catch (sendErr) {
      logger.error({ err: sendErr }, "Surge fallback SMS failed");
    }
  }

  res.status(200).end();
});

export default router;
