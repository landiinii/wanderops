import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  stagingBufferTable,
  itineraryEventsTable,
  locationsTable,
  activityLogTable,
  tripsTable,
  tripAssetsTable,
  opportunitiesTable,
  tripNotesTable,
  travelGroupsTable,
} from "@workspace/db";

export const confirmEventSchema = z.object({
  kind: z.literal("event"),
  title: z.string().min(1),
  eventType: z.string().min(1),
  startTime: z.coerce.date(),
  endTime: z.coerce.date().nullable().optional(),
  locationName: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const confirmAssetSchema = z.object({
  kind: z.literal("asset"),
  category: z.enum(["lodging", "transportation_local"]),
  title: z.string().min(1),
  locationName: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const confirmOpportunitySchema = z.object({
  kind: z.literal("opportunity"),
  title: z.string().min(1),
  locationName: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const confirmNoteSchema = z.object({
  kind: z.literal("note"),
  title: z.string().nullable().optional(),
  content: z.string().min(1),
  isTask: z.boolean(),
  dueAt: z.coerce.date().nullable().optional(),
  locationName: z.string().nullable().optional(),
  groupName: z.string().nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export const confirmDiscriminated = z.discriminatedUnion("kind", [
  confirmEventSchema,
  confirmAssetSchema,
  confirmOpportunitySchema,
  confirmNoteSchema,
]);

export type CommitDiscriminatedBody = z.infer<typeof confirmDiscriminated>;

const legacyConfirmSchema = z.object({
  title: z.string().min(1),
  eventType: z.string().min(1),
  startTime: z.coerce.date(),
  endTime: z.coerce.date().nullable().optional(),
  locationName: z.string().min(1),
  details: z.record(z.string(), z.unknown()).optional(),
});

export function parseConfirmBody(body: unknown): CommitDiscriminatedBody {
  if (body && typeof body === "object" && "kind" in body) {
    const k = (body as { kind: unknown }).kind;
    if (k === "event" || k === "asset" || k === "opportunity" || k === "note") {
      return confirmDiscriminated.parse(body);
    }
  }
  const leg = legacyConfirmSchema.parse(body);
  return {
    kind: "event",
    title: leg.title,
    eventType: leg.eventType,
    startTime: leg.startTime,
    endTime: leg.endTime ?? null,
    locationName: leg.locationName,
    details: leg.details ?? {},
  };
}

export async function locationIdFromName(name: string | null | undefined): Promise<number | null> {
  if (name == null || !String(name).trim()) return null;
  const [loc] = await db
    .insert(locationsTable)
    .values({ name: String(name).trim() })
    .returning();
  return loc.id;
}

export type CommittedRecord =
  | {
      kind: "event";
      id: number;
      tripId: number;
      locationId: number | null;
      title: string;
      startTime: Date;
      endTime: Date | null;
      eventType: string;
      details: unknown;
      createdAt: Date;
    }
  | {
      kind: "asset";
      id: number;
      tripId: number;
      locationId: number | null;
      category: string;
      title: string;
      details: unknown;
      createdAt: Date;
    }
  | {
      kind: "opportunity";
      id: number;
      tripId: number;
      locationId: number | null;
      title: string;
      details: unknown;
      createdAt: Date;
    }
  | {
      kind: "note";
      id: number;
      tripId: number;
      locationId: number | null;
      groupId: number | null;
      title: string | null;
      content: string;
      isTask: boolean;
      dueAt: Date | null;
      details: unknown;
      createdAt: Date;
    };

export async function commitDiscriminatedToTrip(
  tripId: number,
  body: CommitDiscriminatedBody,
  options: {
    tripDisplayName: string;
    /** Called after a successful insert, before the activity log row (e.g. mark staging Confirmed). */
    afterInsert?: () => Promise<void>;
  },
): Promise<CommittedRecord> {
  const tripLabel = options.tripDisplayName;
  const afterInsert = options.afterInsert;

  if (body.kind === "event") {
    const locationId = await locationIdFromName(body.locationName);
    const [event] = await db
      .insert(itineraryEventsTable)
      .values({
        tripId,
        locationId,
        title: body.title,
        startTime: body.startTime,
        endTime: body.endTime ?? null,
        eventType: body.eventType,
        isBackup: false,
        details: (body.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    if (afterInsert) await afterInsert();

    await db.insert(activityLogTable).values({
      type: "item_confirmed",
      tripId,
      description: `Event "${body.title}" confirmed for "${tripLabel}"`,
    });

    return {
      kind: "event",
      id: event.id,
      tripId: event.tripId,
      locationId: event.locationId ?? null,
      title: event.title,
      startTime: event.startTime,
      endTime: event.endTime ?? null,
      eventType: event.eventType,
      details: event.details,
      createdAt: event.createdAt,
    };
  }

  if (body.kind === "asset") {
    const locationId = await locationIdFromName(body.locationName);
    const [asset] = await db
      .insert(tripAssetsTable)
      .values({
        tripId,
        locationId,
        category: body.category,
        title: body.title,
        details: (body.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    if (afterInsert) await afterInsert();

    await db.insert(activityLogTable).values({
      type: "item_confirmed",
      tripId,
      description: `Asset "${body.title}" confirmed for "${tripLabel}"`,
    });

    return {
      kind: "asset",
      id: asset.id,
      tripId: asset.tripId,
      locationId: asset.locationId ?? null,
      category: asset.category,
      title: asset.title,
      details: asset.details,
      createdAt: asset.createdAt,
    };
  }

  if (body.kind === "opportunity") {
    const locationId = await locationIdFromName(body.locationName);
    const [opp] = await db
      .insert(opportunitiesTable)
      .values({
        tripId,
        locationId,
        title: body.title,
        details: (body.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    if (afterInsert) await afterInsert();

    await db.insert(activityLogTable).values({
      type: "item_confirmed",
      tripId,
      description: `Opportunity "${body.title}" confirmed for "${tripLabel}"`,
    });

    return {
      kind: "opportunity",
      id: opp.id,
      tripId: opp.tripId,
      locationId: opp.locationId ?? null,
      title: opp.title,
      details: opp.details,
      createdAt: opp.createdAt,
    };
  }

  if (body.kind === "note") {
    const locationId = await locationIdFromName(body.locationName);
    let groupId: number | null = null;
    if (body.groupName?.trim()) {
      const [g] = await db
        .select()
        .from(travelGroupsTable)
        .where(
          and(eq(travelGroupsTable.tripId, tripId), eq(travelGroupsTable.name, body.groupName.trim())),
        );
      groupId = g?.id ?? null;
    }

    const [note] = await db
      .insert(tripNotesTable)
      .values({
        tripId,
        locationId,
        groupId,
        title: body.title ?? null,
        content: body.content,
        isTask: body.isTask,
        dueAt: body.dueAt ?? null,
        details: (body.details ?? {}) as Record<string, unknown>,
      })
      .returning();

    if (afterInsert) await afterInsert();

    await db.insert(activityLogTable).values({
      type: "item_confirmed",
      tripId,
      description: `Note confirmed for "${tripLabel}"`,
    });

    return {
      kind: "note",
      id: note.id,
      tripId: note.tripId,
      locationId: note.locationId ?? null,
      groupId: note.groupId ?? null,
      title: note.title,
      content: note.content,
      isTask: note.isTask,
      dueAt: note.dueAt ?? null,
      details: note.details,
      createdAt: note.createdAt,
    };
  }

  throw new Error("Unsupported commit kind");
}

/** Mark a staging buffer row confirmed after a successful manual commit. */
export async function markStagingRowConfirmed(stagingId: number, tripId: number): Promise<void> {
  await db
    .update(stagingBufferTable)
    .set({ status: "Confirmed" })
    .where(and(eq(stagingBufferTable.id, stagingId), eq(stagingBufferTable.tripId, tripId)));
}

export async function getTripDisplayName(tripId: number): Promise<string> {
  const [trip] = await db.select().from(tripsTable).where(eq(tripsTable.id, tripId));
  return trip?.name ?? "trip";
}
