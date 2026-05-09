import { createStep, createWorkflow } from '@mastra/core/workflows';
import * as zod from 'zod';
import {
  type ItineraryExtraction,
  type ItineraryNormalized,
  itineraryExtractionSchema,
  itineraryNormalizedSchema,
  normalizeItineraryExtraction,
} from '@workspace/api-zod';

const extractionPrompt = `Parse the provided raw itinerary source content and return only structured itinerary data.
Treat the input as raw text from any file type (CSV, TXT, PDF extract, email export, notes, etc.).
When ADVISOR_PLAYBOOK text is present, you may use it only to resolve ambiguous venue names, supplier contacts, or area conventions — extracted rows must still be supported by the raw source text (sourceExcerpt); do not invent itinerary facts solely from the playbook.`;


const stagingRowSchema = zod.object({
  rawRow: zod.string(),
  stagingKind: zod.enum(['event', 'asset', 'opportunity', 'note']),
  parsedPayload: zod.record(zod.string(), zod.unknown()),
  proposedType: zod.enum(['Flight', 'Lodging', 'Activity']).nullable(),
  proposedStartTime: zod.string().nullable(),
  proposedEndTime: zod.string().nullable(),
  proposedLocation: zod.string().nullable(),
  validationErrors: zod.string().nullable(),
});

function toPlainPayload(obj: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
}

const parseItineraryStep = createStep({
  id: 'parse-itinerary-step',
  description: 'Uses the itinerary agent to structure raw source text',
  inputSchema: zod.object({
    rawContent: zod.string(),
    userId: zod.string(),
    advisorPlaybook: zod.string().optional(),
  }),
  outputSchema: zod.object({
    structuredData: itineraryExtractionSchema,
  }),
  execute: async ({ inputData, mastra }) => {
    const agent = mastra?.getAgent('itineraryAgent');
    if (!agent) throw new Error('Agent not found: itineraryAgent');

    const playbook =
      typeof inputData.advisorPlaybook === "string" && inputData.advisorPlaybook.trim()
        ? `\n\nADVISOR_PLAYBOOK:\n${inputData.advisorPlaybook.trim()}\n`
        : "";

    const result = await agent.generate(
      `User ID: ${inputData.userId}
${playbook}
Raw source content:
${inputData.rawContent}`,
      {
        instructions: extractionPrompt,
        modelSettings: { temperature: 0 },
        structuredOutput: {
          schema: itineraryExtractionSchema,
          errorStrategy: 'strict',
        },
      },
    );

    if (result.object == null) {
      throw new Error(
        'Itinerary agent returned no structured object. Check model support for structured output.',
      );
    }

    return { structuredData: result.object as ItineraryExtraction };
  },
});

const normalizeItineraryStep = createStep({
  id: 'normalize-itinerary-step',
  description: 'Normalizes extraction output for downstream usage',
  inputSchema: zod.object({
    structuredData: itineraryExtractionSchema,
  }),
  outputSchema: zod.object({
    normalizedData: itineraryNormalizedSchema,
  }),
  execute: async ({ inputData }) => {
    const structuredData = inputData.structuredData as ItineraryExtraction;
    return { normalizedData: normalizeItineraryExtraction(structuredData) };
  },
});

const toStagingRowsStep = createStep({
  id: 'to-staging-rows-step',
  description: 'Converts normalized itinerary into staging rows',
  inputSchema: zod.object({
    normalizedData: itineraryNormalizedSchema,
  }),
  outputSchema: zod.object({
    rows: zod.array(stagingRowSchema),
  }),
  execute: async ({ inputData }) => {
    const normalizedData = inputData.normalizedData as ItineraryNormalized;
    const rows: zod.infer<typeof stagingRowSchema>[] = [
      ...(normalizedData.events ?? []).map((event) => ({
        rawRow: (event.sourceExcerpt ?? '').trim(),
        stagingKind: 'event' as const,
        parsedPayload: toPlainPayload(event),
        proposedType:
          event.category === 'transportation_to_from' ? ('Flight' as const) : ('Activity' as const),
        proposedStartTime: event.startTime != null ? String(event.startTime) : null,
        proposedEndTime: event.endTime != null ? String(event.endTime) : null,
        proposedLocation: event.locationName != null ? String(event.locationName) : null,
        validationErrors: null,
      })),
      ...(normalizedData.assets ?? []).map((asset) => ({
        rawRow: (asset.sourceExcerpt ?? '').trim(),
        stagingKind: 'asset' as const,
        parsedPayload: toPlainPayload(asset),
        proposedType: asset.category === 'lodging' ? ('Lodging' as const) : ('Activity' as const),
        proposedStartTime: null,
        proposedEndTime: null,
        proposedLocation: asset.locationName != null ? String(asset.locationName) : null,
        validationErrors: null,
      })),
      ...(normalizedData.opportunities ?? []).map((opportunity) => ({
        rawRow: (opportunity.sourceExcerpt ?? '').trim(),
        stagingKind: 'opportunity' as const,
        parsedPayload: toPlainPayload(opportunity),
        proposedType: 'Activity' as const,
        proposedStartTime: null,
        proposedEndTime: null,
        proposedLocation:
          opportunity.locationName != null ? String(opportunity.locationName) : null,
        validationErrors: null,
      })),
      ...(normalizedData.notes ?? []).map((note) => ({
        rawRow: (note.sourceExcerpt ?? '').trim(),
        stagingKind: 'note' as const,
        parsedPayload: toPlainPayload(note),
        proposedType: 'Activity' as const,
        proposedStartTime: note.dueAt != null ? String(note.dueAt) : null,
        proposedEndTime: null,
        proposedLocation: note.locationName != null ? String(note.locationName) : null,
        validationErrors: null,
      })),
    ];

    return {
      rows,
    };
  },
});

const itineraryWorkflow = createWorkflow({
  id: 'itinerary-pipeline',
  inputSchema: zod.object({
    rawContent: zod.string(),
    userId: zod.string(),
    advisorPlaybook: zod.string().optional(),
  }),
  outputSchema: zod.object({
    rows: zod.array(stagingRowSchema),
  }),
})
  .then(parseItineraryStep)
  .then(normalizeItineraryStep)
  .then(toStagingRowsStep);

itineraryWorkflow.commit();

export { itineraryWorkflow };
