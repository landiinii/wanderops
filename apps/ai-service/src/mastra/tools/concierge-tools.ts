import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import {
  db,
  itineraryEventsTable,
  locationsTable,
  participantsTable,
  tripsTable,
} from '@workspace/db';

const conciergeContextSchema = z.object({
  tripId: z
    .number()
    .describe('Trip id to load — must be listed in allowedTripIds from CONCIERGE_TRIP_CONTEXT'),
  actorUserId: z.number().describe('User id from CONCIERGE_TRIP_CONTEXT'),
  actorRole: z
    .enum(['Advisor', 'Admin', 'Participant'])
    .describe('Role from CONCIERGE_TRIP_CONTEXT'),
  allowedTripIds: z
    .array(z.number())
    .describe('Copy the allowedTripIds array verbatim from CONCIERGE_TRIP_CONTEXT on every call'),
});

export async function assertConciergeTripAccess(
  tripId: number,
  actorUserId: number,
  actorRole: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) return { ok: false, error: 'Trip not found.' };
  if (actorRole === 'Admin') return { ok: true };
  if (actorRole === 'Advisor') {
    if (trip.advisorId !== actorUserId) {
      return { ok: false, error: 'You do not have access to this trip.' };
    }
    return { ok: true };
  }
  if (actorRole === 'Participant') {
    const [row] = await db
      .select()
      .from(participantsTable)
      .where(and(eq(participantsTable.tripId, tripId), eq(participantsTable.userId, actorUserId)));
    if (!row) {
      return { ok: false, error: 'You are not a guest on this trip.' };
    }
    return { ok: true };
  }
  return { ok: false, error: 'Concierge trip tools are not available for this session.' };
}

function assertTripIdAllowed(
  tripId: number,
  allowedTripIds: number[],
): { ok: true } | { ok: false; error: string } {
  if (allowedTripIds.length === 0) {
    return {
      ok: false,
      error: 'No trips are in scope for this conversation. Do not call concierge trip tools.',
    };
  }
  if (!allowedTripIds.includes(tripId)) {
    return {
      ok: false,
      error: `Trip id ${tripId} is not permitted. Use only ids from allowedTripIds.`,
    };
  }
  return { ok: true };
}

export const getTripSummaryConciergeTool = createTool({
  id: 'get-trip-summary-concierge',
  description:
    'Read high-level details for one trip (name, dates, status, welcome blurb). For tripId, choose any id from allowedTripIds. You may call this tool multiple times in one turn for different trips.',
  inputSchema: conciergeContextSchema,
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    trip: z
      .object({
        id: z.number(),
        name: z.string(),
        startDate: z.string(),
        endDate: z.string(),
        status: z.string(),
        hypeDescription: z.string().nullable(),
      })
      .optional(),
  }),
  execute: async (inputData) => {
    const allowed = assertTripIdAllowed(inputData.tripId, inputData.allowedTripIds);
    if (!allowed.ok) {
      return { success: false, message: allowed.error };
    }
    const access = await assertConciergeTripAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) {
      return { success: false, message: access.error };
    }

    const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, inputData.tripId));
    if (!trip) {
      return { success: false, message: 'Trip not found.' };
    }

    return {
      success: true,
      message: 'Trip summary loaded.',
      trip: {
        id: trip.id,
        name: trip.name,
        startDate:
          trip.startDate instanceof Date
            ? trip.startDate.toISOString().slice(0, 10)
            : String(trip.startDate),
        endDate:
          trip.endDate instanceof Date ? trip.endDate.toISOString().slice(0, 10) : String(trip.endDate),
        status: trip.status,
        hypeDescription: trip.hypeDescription ?? null,
      },
    };
  },
});

export const listTripItineraryConciergeTool = createTool({
  id: 'list-trip-itinerary-concierge',
  description:
    'List scheduled itinerary events for one trip (times, titles, types, locations). Read-only. For tripId, choose any id from allowedTripIds. Call again with a different tripId to compare or combine schedules.',
  inputSchema: conciergeContextSchema,
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    events: z
      .array(
        z.object({
          id: z.number(),
          title: z.string(),
          eventType: z.string(),
          startTime: z.string(),
          endTime: z.string().nullable(),
          locationName: z.string().nullable(),
          isBackup: z.boolean(),
          details: z.record(z.string(), z.unknown()),
        }),
      )
      .optional(),
  }),
  execute: async (inputData) => {
    const allowed = assertTripIdAllowed(inputData.tripId, inputData.allowedTripIds);
    if (!allowed.ok) {
      return { success: false, message: allowed.error };
    }
    const access = await assertConciergeTripAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) {
      return { success: false, message: access.error };
    }

    const events = await db
      .select()
      .from(itineraryEventsTable)
      .where(eq(itineraryEventsTable.tripId, inputData.tripId))
      .orderBy(itineraryEventsTable.startTime);

    const rows = await Promise.all(
      events.map(async (e) => {
        let locationName: string | null = null;
        if (e.locationId) {
          const [loc] = await db
            .select()
            .from(locationsTable)
            .where(eq(locationsTable.id, e.locationId));
          locationName = loc?.name ?? null;
        }
        return {
          id: e.id,
          title: e.title,
          eventType: e.eventType,
          startTime: e.startTime.toISOString(),
          endTime: e.endTime ? e.endTime.toISOString() : null,
          locationName,
          isBackup: e.isBackup,
          details: (e.details && typeof e.details === 'object' ? e.details : {}) as Record<
            string,
            unknown
          >,
        };
      }),
    );

    return {
      success: true,
      message: rows.length ? `${rows.length} scheduled item(s).` : 'No events published for this trip yet.',
      events: rows,
    };
  },
});

export const conciergeTripTools = {
  getTripSummaryConcierge: getTripSummaryConciergeTool,
  listTripItineraryConcierge: listTripItineraryConciergeTool,
};
