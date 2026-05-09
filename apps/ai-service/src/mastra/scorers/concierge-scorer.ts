import { z } from 'zod';
import { createToolCallAccuracyScorerCode } from '@mastra/evals/scorers/prebuilt';
import { createCompletenessScorer } from '@mastra/evals/scorers/prebuilt';
import { getAssistantMessageFromRunOutput, getUserMessageFromRunInput } from '@mastra/evals/scorers/utils';
import { createScorer } from '@mastra/core/evals';

// Validates the agent successfully called its expected tool (e.g. looking up user info)
export const conciergeToolCallScorer = createToolCallAccuracyScorerCode({
  expectedTool: 'list-trip-itinerary-concierge',
  strictMode: false,
});

// Built-in evaluation for ensuring the agent fully answered the user's question
export const completenessScorer = createCompletenessScorer();

// Custom LLM-judged scorer: evaluates if the agent maintained the white-glove, luxury tone
export const toneScorer = createScorer({
  id: 'concierge-tone-scorer',
  name: 'Concierge Tone Quality',
  description: 'Checks that the concierge maintains an elegant, white-glove, luxury tone.',
  type: 'agent',
  judge: {
    model: 'openai/gpt-4o-mini',
    instructions:
      'You are a luxury hospitality manager evaluating the communication style of a digital concierge. ' +
      'Determine whether the assistant’s response maintains a highly polished, elegant, polite, and reassuring "white-glove" tone. ' +
      'Responses should not be robotic, overly casual, or abrupt. ' +
      'Return only the structured JSON matching the provided schema.',
  },
})
  .preprocess(({ run }) => {
    const userText = getUserMessageFromRunInput(run.input) || '';
    const assistantText = getAssistantMessageFromRunOutput(run.output) || '';
    return { userText, assistantText };
  })
  .analyze({
    description: 'Analyze the tone of the response',
    outputSchema: z.object({
      isPolite: z.boolean(),
      isElegant: z.boolean(),
      isCasual: z.boolean(),
      confidence: z.number().min(0).max(1).default(1),
      explanation: z.string().default(''),
    }),
    createPrompt: ({ results }) => `
            You are evaluating the tone of a high-end digital travel concierge.
            User text:
            """
            ${results.preprocessStepResult.userText}
            """
            Assistant response:
            """
            ${results.preprocessStepResult.assistantText}
            """
            Tasks:
            1) Check if the assistant is polite.
            2) Check if the vocabulary and phrasing are elegant/white-glove.
            3) Check if the assistant is overly casual (e.g., using slang, being too informal).
            Return JSON with fields:
            {
            "isPolite": boolean,
            "isElegant": boolean,
            "isCasual": boolean,
            "confidence": number, // 0-1
            "explanation": string
            }
        `,
  })
  .generateScore(({ results }) => {
    const r = (results as any)?.analyzeStepResult || {};
    let score = 0;
    if (r.isPolite) score += 0.4;
    if (r.isElegant) score += 0.4;
    if (!r.isCasual) score += 0.2; // Penalize if casual
    
    return Math.max(0, Math.min(1, score * (r.confidence ?? 1)));
  })
  .generateReason(({ results, score }) => {
    const r = (results as any)?.analyzeStepResult || {};
    return `Tone scoring: Polite=${r.isPolite}, Elegant=${r.isElegant}, Casual=${r.isCasual}. Score=${score}. ${r.explanation ?? ''}`;
  });

export const conciergeScorers = {
  conciergeToolCallScorer,
  completenessScorer,
  toneScorer,
};
