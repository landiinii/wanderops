import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import {
  db,
  itineraryEventsTable,
  locationsTable,
  opportunitiesTable,
  tripAssetsTable,
  tripNotesTable,
  tripsTable,
} from '@workspace/db';

const plannerContextSchema = z.object({
  tripId: z.number().describe('Trip id from TRIP_PLANNER_CONTEXT'),
  actorUserId: z.number().describe('User id from TRIP_PLANNER_CONTEXT'),
  actorRole: z.enum(['Advisor', 'Admin', 'Participant']).describe('Role from TRIP_PLANNER_CONTEXT'),
});

async function assertPlannerAccess(
  tripId: number,
  actorUserId: number,
  actorRole: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (actorRole === 'Participant') {
    return { ok: false, error: 'Planning tools are not available for participant sessions.' };
  }
  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  if (!trip) return { ok: false, error: 'Trip not found.' };
  if (actorRole === 'Admin') return { ok: true };
  if (trip.advisorId !== actorUserId) {
    return { ok: false, error: 'You do not manage this trip.' };
  }
  return { ok: true };
}

async function resolveLocationId(data: {
  locationId?: number | null;
  locationName?: string | null;
  locationAddress?: string | null;
  locationGoogleMapsUrl?: string | null;
  locationNotes?: string | null;
}): Promise<number | null> {
  if (data.locationId != null) return data.locationId;
  if (data.locationName?.trim()) {
    const [loc] = await db
      .insert(locationsTable)
      .values({
        name: data.locationName.trim(),
        address: data.locationAddress?.trim() ?? null,
        googleMapsUrl: data.locationGoogleMapsUrl?.trim() ?? null,
        notes: data.locationNotes?.trim() ?? null,
      })
      .returning();
    return loc.id;
  }
  return null;
}

export const listTripItineraryEventsTool = createTool({
  id: 'list-trip-itinerary-events',
  description:
    'Load the full current itinerary for this trip (ordered by time). ALWAYS call this before creating or moving events when the user gives relative timing ("when we land", "after the hike", "that morning") so you can anchor start/end times to real events (e.g. use an arrival flight’s end time as pickup time). Also use to disambiguate which event to edit. Do not ask the user to restate times you can take from these rows.',
  inputSchema: plannerContextSchema,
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
    const access = await assertPlannerAccess(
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
      message: rows.length ? `Found ${rows.length} event(s).` : 'No events on this trip yet.',
      events: rows,
    };
  },
});

export const createTripItineraryEventTool = createTool({
  id: 'create-trip-itinerary-event',
  description:
    'Create a time-boxed itinerary row. eventType decides the UI column: (A) Transportation · To & From — ONLY flight, transfer, transportation_to_from (flights, inter-city/airport legs). (B) Bookings — activity, hike, experience, bookings (timed tours, meals, hikes). Do NOT use for hotels (create-trip-asset lodging) or car rentals/local cars (create-trip-asset transportation_local). Put flight_number, confirmation, gate in details for flights. Times ISO 8601 with offset.',
  inputSchema: plannerContextSchema.extend({
    title: z.string().min(1),
    eventType: z.string().min(1),
    startTime: z.string().min(1),
    endTime: z.string().nullable().optional(),
    isBackup: z.boolean().optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    eventId: z.number().optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) {
      return { success: false, message: access.error };
    }

    const locationId = await resolveLocationId({
      locationName: inputData.locationName,
      locationAddress: inputData.locationAddress,
      locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
    });

    const [event] = await db
      .insert(itineraryEventsTable)
      .values({
        tripId: inputData.tripId,
        locationId,
        title: inputData.title,
        startTime: new Date(inputData.startTime),
        endTime: inputData.endTime ? new Date(inputData.endTime) : null,
        eventType: inputData.eventType,
        isBackup: inputData.isBackup ?? false,
        details: (inputData.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    return {
      success: true,
      message: `Created event #${event.id}: "${event.title}".`,
      eventId: event.id,
    };
  },
});

export const updateTripItineraryEventTool = createTool({
  id: 'update-trip-itinerary-event',
  description:
    'Update an itinerary timeline event by id. If changing eventType, keep to/from legs as flight|transfer|transportation_to_from and timed activities as activity|hike|experience|bookings. Moving a hotel or car rental should use update-trip-asset instead.',
  inputSchema: plannerContextSchema.extend({
    eventId: z.number(),
    title: z.string().optional(),
    eventType: z.string().optional(),
    startTime: z.string().optional(),
    endTime: z.string().nullable().optional(),
    isBackup: z.boolean().optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) {
      return { success: false, message: access.error };
    }

    const [existing] = await db
      .select()
      .from(itineraryEventsTable)
      .where(
        and(
          eq(itineraryEventsTable.id, inputData.eventId),
          eq(itineraryEventsTable.tripId, inputData.tripId),
        ),
      );

    if (!existing) {
      return { success: false, message: 'Event not found on this trip.' };
    }

    const updateData: Partial<typeof itineraryEventsTable.$inferInsert> = {};
    if (inputData.title !== undefined) updateData.title = inputData.title;
    if (inputData.eventType !== undefined) updateData.eventType = inputData.eventType;
    if (inputData.startTime !== undefined) updateData.startTime = new Date(inputData.startTime);
    if ('endTime' in inputData) {
      updateData.endTime = inputData.endTime ? new Date(inputData.endTime) : null;
    }
    if (inputData.isBackup !== undefined) updateData.isBackup = inputData.isBackup;
    if (inputData.details !== undefined) {
      updateData.details = inputData.details as Record<string, unknown>;
    }

    if (inputData.locationName !== undefined || inputData.locationAddress !== undefined) {
      const locationId = await resolveLocationId({
        locationName: inputData.locationName,
        locationAddress: inputData.locationAddress,
        locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
      });
      if (locationId !== null) updateData.locationId = locationId;
    }

    if (Object.keys(updateData).length === 0) {
      return { success: false, message: 'No fields to update.' };
    }

    await db
      .update(itineraryEventsTable)
      .set(updateData)
      .where(
        and(
          eq(itineraryEventsTable.id, inputData.eventId),
          eq(itineraryEventsTable.tripId, inputData.tripId),
        ),
      );

    return {
      success: true,
      message: `Updated event #${inputData.eventId}.`,
    };
  },
});

export const deleteTripItineraryEventTool = createTool({
  id: 'delete-trip-itinerary-event',
  description: 'Delete an itinerary event by id from this trip.',
  inputSchema: plannerContextSchema.extend({
    eventId: z.number(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) {
      return { success: false, message: access.error };
    }

    const [removed] = await db
      .delete(itineraryEventsTable)
      .where(
        and(
          eq(itineraryEventsTable.id, inputData.eventId),
          eq(itineraryEventsTable.tripId, inputData.tripId),
        ),
      )
      .returning();

    if (!removed) {
      return { success: false, message: 'Event not found on this trip.' };
    }

    return {
      success: true,
      message: `Removed event #${inputData.eventId} (${removed.title}).`,
    };
  },
});

// ─── Trip assets (Lodging + Local transport in UI) ─────────────────────────────

export const listTripAssetsTool = createTool({
  id: 'list-trip-assets',
  description:
    'List trip assets: lodging (hotels/villas) and transportation_local (car rentals, local drivers, day vehicles). Use before editing assets. IDs are required for update/delete.',
  inputSchema: plannerContextSchema,
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    assets: z
      .array(
        z.object({
          id: z.number(),
          category: z.string(),
          title: z.string(),
          locationName: z.string().nullable(),
          details: z.record(z.string(), z.unknown()),
        }),
      )
      .optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const assets = await db
      .select()
      .from(tripAssetsTable)
      .where(eq(tripAssetsTable.tripId, inputData.tripId))
      .orderBy(tripAssetsTable.title);

    const rows = await Promise.all(
      assets.map(async (a) => {
        let locationName: string | null = null;
        if (a.locationId) {
          const [loc] = await db
            .select()
            .from(locationsTable)
            .where(eq(locationsTable.id, a.locationId));
          locationName = loc?.name ?? null;
        }
        return {
          id: a.id,
          category: a.category,
          title: a.title,
          locationName,
          details: (a.details && typeof a.details === 'object' ? a.details : {}) as Record<string, unknown>,
        };
      }),
    );

    return {
      success: true,
      message: rows.length ? `${rows.length} asset(s).` : 'No lodging or local transport assets yet.',
      assets: rows,
    };
  },
});

export const createTripAssetTool = createTool({
  id: 'create-trip-asset',
  description:
    'Create lodging or local transportation asset. category=lodging for hotels/villas/resorts (use details: confirmation, wifi_password, check_out_rules). category=transportation_local for rental cars, chauffeurs, tuk-tuks (details: vehicle_type, pickup_notes, driver_contact). This is how the UI fills Lodging and Transportation · Local — NOT create-trip-itinerary-event.',
  inputSchema: plannerContextSchema.extend({
    category: z.enum(['lodging', 'transportation_local']),
    title: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    assetId: z.number().optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const locationId = await resolveLocationId({
      locationName: inputData.locationName,
      locationAddress: inputData.locationAddress,
      locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
    });

    const [asset] = await db
      .insert(tripAssetsTable)
      .values({
        tripId: inputData.tripId,
        locationId,
        category: inputData.category,
        title: inputData.title,
        details: (inputData.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    return {
      success: true,
      message: `Created ${inputData.category} asset #${asset.id}: "${asset.title}".`,
      assetId: asset.id,
    };
  },
});

export const updateTripAssetTool = createTool({
  id: 'update-trip-asset',
  description: 'Update a trip asset by id (from list-trip-assets). Merges details with existing JSON when details is provided.',
  inputSchema: plannerContextSchema.extend({
    assetId: z.number(),
    category: z.enum(['lodging', 'transportation_local']).optional(),
    title: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
  }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [existing] = await db
      .select()
      .from(tripAssetsTable)
      .where(and(eq(tripAssetsTable.id, inputData.assetId), eq(tripAssetsTable.tripId, inputData.tripId)));

    if (!existing) return { success: false, message: 'Asset not found on this trip.' };

    const updateData: Partial<typeof tripAssetsTable.$inferInsert> = {};
    if (inputData.category !== undefined) updateData.category = inputData.category;
    if (inputData.title !== undefined) updateData.title = inputData.title;
    if (inputData.details !== undefined) {
      const prev = (existing.details && typeof existing.details === 'object' ? existing.details : {}) as Record<
        string,
        unknown
      >;
      updateData.details = { ...prev, ...inputData.details };
    }

    if (
      inputData.locationName !== undefined ||
      inputData.locationAddress !== undefined ||
      inputData.locationGoogleMapsUrl !== undefined
    ) {
      const locationId = await resolveLocationId({
        locationName: inputData.locationName,
        locationAddress: inputData.locationAddress,
        locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
      });
      if (locationId !== null) updateData.locationId = locationId;
    }

    if (Object.keys(updateData).length === 0) {
      return { success: false, message: 'No fields to update.' };
    }

    await db
      .update(tripAssetsTable)
      .set(updateData)
      .where(and(eq(tripAssetsTable.id, inputData.assetId), eq(tripAssetsTable.tripId, inputData.tripId)));

    return { success: true, message: `Updated asset #${inputData.assetId}.` };
  },
});

export const deleteTripAssetTool = createTool({
  id: 'delete-trip-asset',
  description: 'Delete a lodging or local transport asset by id.',
  inputSchema: plannerContextSchema.extend({ assetId: z.number() }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [removed] = await db
      .delete(tripAssetsTable)
      .where(and(eq(tripAssetsTable.id, inputData.assetId), eq(tripAssetsTable.tripId, inputData.tripId)))
      .returning();

    if (!removed) return { success: false, message: 'Asset not found on this trip.' };
    return { success: true, message: `Removed asset #${inputData.assetId} (${removed.title}).` };
  },
});

// ─── Opportunities ─────────────────────────────────────────────────────────────

export const listTripOpportunitiesTool = createTool({
  id: 'list-trip-opportunities',
  description: 'List optional add-on opportunities for this trip (titles, cost hints, URLs).',
  inputSchema: plannerContextSchema,
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    opportunities: z
      .array(
        z.object({
          id: z.number(),
          title: z.string(),
          locationName: z.string().nullable(),
          details: z.record(z.string(), z.unknown()),
        }),
      )
      .optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const opps = await db
      .select()
      .from(opportunitiesTable)
      .where(eq(opportunitiesTable.tripId, inputData.tripId))
      .orderBy(opportunitiesTable.title);

    const rows = await Promise.all(
      opps.map(async (o) => {
        let locationName: string | null = null;
        if (o.locationId) {
          const [loc] = await db
            .select()
            .from(locationsTable)
            .where(eq(locationsTable.id, o.locationId));
          locationName = loc?.name ?? null;
        }
        return {
          id: o.id,
          title: o.title,
          locationName,
          details: (o.details && typeof o.details === 'object' ? o.details : {}) as Record<string, unknown>,
        };
      }),
    );

    return {
      success: true,
      message: rows.length ? `${rows.length} opportunity(ies).` : 'No opportunities yet.',
      opportunities: rows,
    };
  },
});

export const createTripOpportunityTool = createTool({
  id: 'create-trip-opportunity',
  description:
    'Create an opportunity/add-on. details may include description, estimated_cost, booking_url, notes (snake_case keys match the app).',
  inputSchema: plannerContextSchema.extend({
    title: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    opportunityId: z.number().optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const locationId = await resolveLocationId({
      locationName: inputData.locationName,
      locationAddress: inputData.locationAddress,
      locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
    });

    const [opp] = await db
      .insert(opportunitiesTable)
      .values({
        tripId: inputData.tripId,
        locationId,
        title: inputData.title,
        details: (inputData.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    return {
      success: true,
      message: `Created opportunity #${opp.id}: "${opp.title}".`,
      opportunityId: opp.id,
    };
  },
});

export const updateTripOpportunityTool = createTool({
  id: 'update-trip-opportunity',
  description: 'Update an opportunity by id. Merges details when provided.',
  inputSchema: plannerContextSchema.extend({
    opportunityId: z.number(),
    title: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
    locationName: z.string().nullable().optional(),
    locationAddress: z.string().nullable().optional(),
    locationGoogleMapsUrl: z.string().nullable().optional(),
  }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [existing] = await db
      .select()
      .from(opportunitiesTable)
      .where(
        and(eq(opportunitiesTable.id, inputData.opportunityId), eq(opportunitiesTable.tripId, inputData.tripId)),
      );

    if (!existing) return { success: false, message: 'Opportunity not found on this trip.' };

    const updateData: Partial<typeof opportunitiesTable.$inferInsert> = {};
    if (inputData.title !== undefined) updateData.title = inputData.title;
    if (inputData.details !== undefined) {
      const prev = (existing.details && typeof existing.details === 'object' ? existing.details : {}) as Record<
        string,
        unknown
      >;
      updateData.details = { ...prev, ...inputData.details };
    }

    if (
      inputData.locationName !== undefined ||
      inputData.locationAddress !== undefined ||
      inputData.locationGoogleMapsUrl !== undefined
    ) {
      const locationId = await resolveLocationId({
        locationName: inputData.locationName,
        locationAddress: inputData.locationAddress,
        locationGoogleMapsUrl: inputData.locationGoogleMapsUrl,
      });
      if (locationId !== null) updateData.locationId = locationId;
    }

    if (Object.keys(updateData).length === 0) {
      return { success: false, message: 'No fields to update.' };
    }

    await db
      .update(opportunitiesTable)
      .set(updateData)
      .where(
        and(eq(opportunitiesTable.id, inputData.opportunityId), eq(opportunitiesTable.tripId, inputData.tripId)),
      );

    return { success: true, message: `Updated opportunity #${inputData.opportunityId}.` };
  },
});

export const deleteTripOpportunityTool = createTool({
  id: 'delete-trip-opportunity',
  description: 'Delete an opportunity by id.',
  inputSchema: plannerContextSchema.extend({ opportunityId: z.number() }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [removed] = await db
      .delete(opportunitiesTable)
      .where(
        and(eq(opportunitiesTable.id, inputData.opportunityId), eq(opportunitiesTable.tripId, inputData.tripId)),
      )
      .returning();

    if (!removed) return { success: false, message: 'Opportunity not found on this trip.' };
    return { success: true, message: `Removed opportunity #${inputData.opportunityId}.` };
  },
});

// ─── Trip notes & tasks ────────────────────────────────────────────────────────

export const listTripNotesTool = createTool({
  id: 'list-trip-notes',
  description: 'List trip notes and advisor tasks (content, isTask, dueAt).',
  inputSchema: plannerContextSchema,
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    notes: z
      .array(
        z.object({
          id: z.number(),
          title: z.string().nullable(),
          content: z.string(),
          isTask: z.boolean(),
          dueAt: z.string().nullable(),
        }),
      )
      .optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const notes = await db
      .select()
      .from(tripNotesTable)
      .where(eq(tripNotesTable.tripId, inputData.tripId))
      .orderBy(tripNotesTable.createdAt);

    return {
      success: true,
      message: notes.length ? `${notes.length} note(s).` : 'No notes yet.',
      notes: notes.map((n) => ({
        id: n.id,
        title: n.title ?? null,
        content: n.content,
        isTask: n.isTask,
        dueAt: n.dueAt ? n.dueAt.toISOString() : null,
      })),
    };
  },
});

export const createTripNoteTool = createTool({
  id: 'create-trip-note',
  description:
    'Create a trip note or checklist item. Set isTask true and dueAt (ISO 8601) for advisor tasks shown in the Notes column.',
  inputSchema: plannerContextSchema.extend({
    content: z.string().min(1),
    title: z.string().nullable().optional(),
    isTask: z.boolean().optional(),
    dueAt: z.string().nullable().optional(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    noteId: z.number().optional(),
  }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [note] = await db
      .insert(tripNotesTable)
      .values({
        tripId: inputData.tripId,
        title: inputData.title?.trim() || null,
        content: inputData.content,
        isTask: inputData.isTask ?? false,
        dueAt: inputData.dueAt ? new Date(inputData.dueAt) : null,
        details: {},
      })
      .returning();

    return {
      success: true,
      message: `Created note #${note.id}.`,
      noteId: note.id,
    };
  },
});

export const updateTripNoteTool = createTool({
  id: 'update-trip-note',
  description: 'Update a note/task by id (from list-trip-notes).',
  inputSchema: plannerContextSchema.extend({
    noteId: z.number(),
    title: z.string().nullable().optional(),
    content: z.string().optional(),
    isTask: z.boolean().optional(),
    dueAt: z.string().nullable().optional(),
  }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [existing] = await db
      .select()
      .from(tripNotesTable)
      .where(and(eq(tripNotesTable.id, inputData.noteId), eq(tripNotesTable.tripId, inputData.tripId)));

    if (!existing) return { success: false, message: 'Note not found on this trip.' };

    const updateData: Partial<typeof tripNotesTable.$inferInsert> = {};
    if (inputData.title !== undefined) updateData.title = inputData.title;
    if (inputData.content !== undefined) updateData.content = inputData.content;
    if (inputData.isTask !== undefined) updateData.isTask = inputData.isTask;
    if ('dueAt' in inputData) {
      updateData.dueAt = inputData.dueAt ? new Date(inputData.dueAt) : null;
    }
    if (Object.keys(updateData).length === 0) {
      return { success: false, message: 'No fields to update.' };
    }
    updateData.updatedAt = new Date();

    await db
      .update(tripNotesTable)
      .set(updateData)
      .where(and(eq(tripNotesTable.id, inputData.noteId), eq(tripNotesTable.tripId, inputData.tripId)));

    return { success: true, message: `Updated note #${inputData.noteId}.` };
  },
});

export const deleteTripNoteTool = createTool({
  id: 'delete-trip-note',
  description: 'Delete a note by id.',
  inputSchema: plannerContextSchema.extend({ noteId: z.number() }),
  outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  execute: async (inputData) => {
    const access = await assertPlannerAccess(
      inputData.tripId,
      inputData.actorUserId,
      inputData.actorRole,
    );
    if (!access.ok) return { success: false, message: access.error };

    const [removed] = await db
      .delete(tripNotesTable)
      .where(and(eq(tripNotesTable.id, inputData.noteId), eq(tripNotesTable.tripId, inputData.tripId)))
      .returning();

    if (!removed) return { success: false, message: 'Note not found on this trip.' };
    return { success: true, message: `Removed note #${inputData.noteId}.` };
  },
});

export const planningTools = {
  listTripItineraryEvents: listTripItineraryEventsTool,
  createTripItineraryEvent: createTripItineraryEventTool,
  updateTripItineraryEvent: updateTripItineraryEventTool,
  deleteTripItineraryEvent: deleteTripItineraryEventTool,
  listTripAssets: listTripAssetsTool,
  createTripAsset: createTripAssetTool,
  updateTripAsset: updateTripAssetTool,
  deleteTripAsset: deleteTripAssetTool,
  listTripOpportunities: listTripOpportunitiesTool,
  createTripOpportunity: createTripOpportunityTool,
  updateTripOpportunity: updateTripOpportunityTool,
  deleteTripOpportunity: deleteTripOpportunityTool,
  listTripNotes: listTripNotesTool,
  createTripNote: createTripNoteTool,
  updateTripNote: updateTripNoteTool,
  deleteTripNote: deleteTripNoteTool,
};
