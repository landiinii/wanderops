import { z } from 'zod';
import { createToolCallAccuracyScorerCode } from '@mastra/evals/scorers/prebuilt';
import { getAssistantMessageFromRunOutput, getUserMessageFromRunInput } from '@mastra/evals/scorers/utils';
import { createScorer } from '@mastra/core/evals';
import isEqual from 'lodash/isEqual';

// Explicit Ground Truth Scorer: compares the agent's output JSON to an expected 'golden' JSON object
export const jsonExactMatchScorer = createScorer({
  id: 'json-exact-match',
  name: 'JSON Exact Match Scorer',
  description: 'Strictly compares the generated JSON against a provided ground truth JSON object.',
})
  .preprocess(({ run }) => {
    // The expected ground truth JSON can be passed via run context or instructions
    const assistantOutput = getAssistantMessageFromRunOutput(run.output) || '{}';
    return { assistantOutput, run };
  })
  .generateScore(({ results }) => {
    const { assistantOutput, run } = (results as any)?.preprocessStepResult || {};
    const expectedJson = (run?.options as any)?.expectedJson;
    
    if (!expectedJson) return 0;
    
    let generatedJson;
    try {
      generatedJson = JSON.parse(assistantOutput);
    } catch (e) {
      return 0;
    }

    return isEqual(expectedJson, generatedJson) ? 1 : 0;
  })
  .generateReason(({ score }) => {
    if (score === 1) return 'Generated JSON exactly matches the ground truth.';
    return 'Generated JSON did not match ground truth, or no ground truth was provided.';
  });

// Validates the agent successfully called its expected database save tool
export const itineraryToolCallScorer = createToolCallAccuracyScorerCode({
  expectedTool: 'create-itinerary',
  strictMode: false,
});

// Custom LLM-judged scorer: evaluates if the agent fully extracted the data without hallucinations
export const extractionScorer = createScorer({
  id: 'itinerary-extraction-scorer',
  name: 'Itinerary Data Extraction Quality',
  description: 'Checks that the agent extracted all itinerary data accurately from the source text.',
  type: 'agent',
  judge: {
    model: 'openai/gpt-4o-mini',
    instructions:
      'You are a strict data validation assistant. Your job is to compare raw user input (like a CSV string) ' +
      'against the final structured JSON output produced by the assistant. ' +
      'Check for missing data (omissions) and fabricated data (hallucinations). ' +
      'Return only the structured JSON matching the provided schema.',
  },
})
  .preprocess(({ run }) => {
    const userText = getUserMessageFromRunInput(run.input) || '';
    const assistantText = getAssistantMessageFromRunOutput(run.output) || '';
    return { userText, assistantText };
  })
  .analyze({
    description: 'Analyze the extraction quality against the raw data',
    outputSchema: z.object({
      missingData: z.boolean(),
      hallucinatedData: z.boolean(),
      confidence: z.number().min(0).max(1).default(1),
      explanation: z.string().default(''),
    }),
    createPrompt: ({ results }) => `
            You are evaluating data extraction accuracy for an itinerary pipeline.
            Raw User Data (CSV/Text):
            """
            ${results.preprocessStepResult.userText}
            """
            Structured Output:
            """
            ${results.preprocessStepResult.assistantText}
            """
            Tasks:
            1) Check if the structured output is missing any explicit bookings (flights, hotels, events) from the raw data.
            2) Check if the structured output includes dates, times, or names NOT present in the raw data (hallucinations).
            Return JSON with fields:
            {
            "missingData": boolean,
            "hallucinatedData": boolean,
            "confidence": number, // 0-1
            "explanation": string
            }
        `,
  })
  .generateScore(({ results }) => {
    const r = (results as any)?.analyzeStepResult || {};
    let score = 1;
    if (r.missingData) score -= 0.5;
    if (r.hallucinatedData) score -= 0.5;
    
    return Math.max(0, Math.min(1, score * (r.confidence ?? 1)));
  })
  .generateReason(({ results, score }) => {
    const r = (results as any)?.analyzeStepResult || {};
    return `Extraction scoring: missingData=${r.missingData}, hallucinatedData=${r.hallucinatedData}. Score=${score}. ${r.explanation ?? ''}`;
  });

export const itineraryScorers = {
  itineraryToolCallScorer,
  extractionScorer,
  jsonExactMatchScorer,
};
