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
  tripId: z.number().describe('Trip id from CONCIERGE_TRIP_CONTEXT in the user message'),
  actorUserId: z.number().describe('User id from CONCIERGE_TRIP_CONTEXT'),
  actorRole: z
    .enum(['Advisor', 'Admin', 'Participant'])
    .describe('Role from CONCIERGE_TRIP_CONTEXT'),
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
      return { ok: false, error: 'You are not a guest on this expedition.' };
    }
    return { ok: true };
  }
  return { ok: false, error: 'Concierge trip tools are not available for this session.' };
}

export const getTripSummaryConciergeTool = createTool({
  id: 'get-trip-summary-concierge',
  description:
    'Read high-level details for the current expedition (name, dates, status, welcome blurb). Use CONCIERGE_TRIP_CONTEXT for ids — never guess tripId.',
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
    'List scheduled itinerary events for this trip only (times, titles, types, locations, notes in details). Read-only. Call when the traveler asks about the schedule, flights, lodging blocks, activities, or timing. Use CONCIERGE_TRIP_CONTEXT for tripId — never use another trip.',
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
