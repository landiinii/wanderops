/**
 * Itinerary AI extraction shapes, built only from Orval-generated API schemas plus helpers.
 * Uses `import * as zod` to match `./generated/api` so composed schemas type-check without casts.
 */
import * as zod from "zod";
import {
  CreateLocationBody,
  CreateOpportunityBody,
  CreateTravelGroupBody,
  CreateTripAssetBody,
  CreateTripBody,
  CreateTripNoteBody,
} from "./generated/api";

const isoDateTimeSchema = zod.iso.datetime({ offset: true });

const detailEntrySchema = zod.object({
  key: zod.string(),
  value: zod.string(),
});

const detailEntryArraySchema = zod.array(detailEntrySchema).default([]);
const detailsObjectSchema = zod.record(zod.string(), zod.string());

const eventCategorySchema = zod.enum(["transportation_to_from", "bookings"]);

const tripSchema = CreateTripBody;
const locationEntrySchema = CreateLocationBody;
const travelGroupEntrySchema = CreateTravelGroupBody;

function assetEntrySchema<D extends zod.ZodTypeAny>(assetDetails: D, titleSchema: zod.ZodTypeAny) {
  return zod.object({
    category: CreateTripAssetBody.shape.category,
    title: titleSchema,
    locationName: zod.string().nullable().optional(),
    /** Verbatim excerpt from the source document for this item. */
    sourceExcerpt: zod.string().nullable().optional(),
    details: assetDetails,
  });
}

function eventEntrySchema<D extends zod.ZodTypeAny>(eventDetails: D) {
  return zod.object({
    category: eventCategorySchema,
    title: zod.string(),
    startTime: isoDateTimeSchema,
    endTime: isoDateTimeSchema.nullable().optional(),
    locationName: zod.string().nullable().optional(),
    sourceExcerpt: zod.string().nullable().optional(),
    details: eventDetails,
  });
}

function opportunityEntrySchema<D extends zod.ZodTypeAny>(opportunityDetails: D, titleSchema: zod.ZodTypeAny) {
  return zod.object({
    title: titleSchema,
    locationName: zod.string().nullable().optional(),
    sourceExcerpt: zod.string().nullable().optional(),
    details: opportunityDetails,
  });
}

function noteEntrySchema<D extends zod.ZodTypeAny>(noteDetails: D, isTaskSchema: zod.ZodTypeAny) {
  return zod.object({
    title: CreateTripNoteBody.shape.title.nullable().optional(),
    content: CreateTripNoteBody.shape.content,
    isTask: isTaskSchema,
    dueAt: isoDateTimeSchema.nullable().optional(),
    locationName: zod.string().nullable().optional(),
    groupName: zod.string().nullable().optional(),
    sourceExcerpt: zod.string().nullable().optional(),
    details: noteDetails,
  });
}

const optionalLocationList = zod.array(locationEntrySchema).nullable().optional();
const optionalTravelGroupList = zod.array(travelGroupEntrySchema).nullable().optional();

export const itineraryExtractionSchema = zod.object({
  trip: tripSchema,
  locations: optionalLocationList,
  travelGroups: optionalTravelGroupList,
  assets: zod
    .array(assetEntrySchema(detailEntryArraySchema, CreateTripAssetBody.shape.title))
    .nullable()
    .optional(),
  events: zod.array(eventEntrySchema(detailEntryArraySchema)).nullable().optional(),
  opportunities: zod
    .array(opportunityEntrySchema(detailEntryArraySchema, CreateOpportunityBody.shape.title))
    .nullable()
    .optional(),
  notes: zod.array(noteEntrySchema(detailEntryArraySchema, zod.boolean().default(false))).nullable().optional(),
});

export const itineraryNormalizedSchema = zod.object({
  trip: tripSchema,
  locations: optionalLocationList,
  travelGroups: optionalTravelGroupList,
  assets: zod.array(assetEntrySchema(detailsObjectSchema, zod.string())).nullable().optional(),
  events: zod.array(eventEntrySchema(detailsObjectSchema)).nullable().optional(),
  opportunities: zod.array(opportunityEntrySchema(detailsObjectSchema, zod.string())).nullable().optional(),
  notes: zod.array(noteEntrySchema(detailsObjectSchema, zod.boolean())).nullable().optional(),
});

export type ItineraryExtraction = zod.infer<typeof itineraryExtractionSchema>;
export type ItineraryNormalized = zod.infer<typeof itineraryNormalizedSchema>;

function detailsArrayToObject(details: Array<{ key: string; value: string }>): Record<string, string> {
  return details.reduce<Record<string, string>>((acc, entry) => {
    acc[entry.key] = entry.value;
    return acc;
  }, {});
}

export function normalizeItineraryExtraction(
  data: zod.infer<typeof itineraryExtractionSchema>,
): zod.infer<typeof itineraryNormalizedSchema> {
  return {
    trip: data.trip,
    locations: data.locations ?? undefined,
    travelGroups: data.travelGroups ?? undefined,
    assets: data.assets?.map((asset) => ({
      category: asset.category,
      title: asset.title,
      locationName: asset.locationName,
      sourceExcerpt: asset.sourceExcerpt,
      details: detailsArrayToObject(asset.details),
    })),
    events: data.events?.map((event) => ({
      category: event.category,
      title: event.title,
      startTime: event.startTime,
      endTime: event.endTime,
      locationName: event.locationName,
      sourceExcerpt: event.sourceExcerpt,
      details: detailsArrayToObject(event.details),
    })),
    opportunities: data.opportunities?.map((opportunity) => ({
      title: opportunity.title,
      locationName: opportunity.locationName,
      sourceExcerpt: opportunity.sourceExcerpt,
      details: detailsArrayToObject(opportunity.details),
    })),
    notes: data.notes?.map((note) => ({
      title: note.title,
      content: note.content,
      isTask: note.isTask,
      dueAt: note.dueAt,
      locationName: note.locationName,
      groupName: note.groupName,
      sourceExcerpt: note.sourceExcerpt,
      details: detailsArrayToObject(note.details),
    })),
  };
}
