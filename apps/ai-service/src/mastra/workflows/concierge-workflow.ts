import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import Surge from '@surgeapi/node';

const triageMessageStep = createStep({
  id: 'triage-message-step',
  description: 'Determines the intent of the incoming message',
  inputSchema: z.object({
    userId: z.string(),
    message: z.string(),
  }),
  outputSchema: z.object({
    userId: z.string(),
    message: z.string(),
    intent: z.enum(['general', 'itinerary', 'emergency']),
  }),
  execute: async ({ inputData, mastra }) => {
    console.log(`[Workflow] Triaging message: ${inputData.message}`);
    const agent = mastra?.getAgent('conciergeAgent');
    if (!agent) throw new Error('Agent not found');

    const result = await agent.generate(
      `Categorize the following user message into one of three intents: 'general', 'itinerary', or 'emergency'.\n\nMessage: "${inputData.message}"`,
      {
        output: z.object({
          intent: z.enum(['general', 'itinerary', 'emergency']),
        }),
      }
    );
    
    const intent = (result.object as any)?.intent || 'general';
    console.log(`[Workflow] Raw result:`, JSON.stringify(result, null, 2));
    console.log(`[Workflow] Intent determined as: ${intent}`);
    return {
      userId: inputData.userId,
      message: inputData.message,
      intent,
    };
  },
});

const generateResponseStep = createStep({
  id: 'generate-response-step',
  description: 'Generates the final response using the Concierge Agent',
  inputSchema: z.object({
    userId: z.string(),
    message: z.string(),
    intent: z.enum(['general', 'itinerary', 'emergency']),
  }),
  outputSchema: z.object({
    response: z.string(),
  }),
  execute: async ({ inputData, mastra }) => {
    console.log(`[Workflow] Generating response...`);
    const agent = mastra?.getAgent('conciergeAgent');
    if (!agent) throw new Error('Agent not found');

    let prompt = `User message: "${inputData.message}"\nUser ID: ${inputData.userId}\nIntent: ${inputData.intent}`;
    if (inputData.intent === 'emergency') {
       prompt = `[EMERGENCY PROTOCOL ACTIVE] The user may have an emergency. Prioritize immediate, safe assistance.\n\n${prompt}`;
    }

    const result = await agent.generate(prompt);
    
    return {
      response: result.text,
    };
  },
});

const sendSmsStep = createStep({
  id: 'send-sms-step',
  description: 'Sends the generated response back to the user via Surge API',
  inputSchema: z.object({
    response: z.string(),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    messageId: z.string().optional(),
  }),
  execute: async ({ inputData }) => {
    console.log(`[Workflow] Sending SMS via Surge: ${inputData.response}`);
    
    if (!process.env.SURGE_API_KEY || !process.env.SURGE_ACCOUNT_ID || !process.env.SURGE_TO_PHONE) {
      console.log('Missing Surge credentials (.env SURGE_API_KEY, SURGE_ACCOUNT_ID, SURGE_TO_PHONE). Skipping SMS dispatch.');
      return { success: false };
    }

    try {
      const client = new Surge({ apiKey: process.env.SURGE_API_KEY });
      const message = await client.messages.create(process.env.SURGE_ACCOUNT_ID, {
        body: inputData.response,
        conversation: { contact: { phone_number: process.env.SURGE_TO_PHONE } }
      });
      return { success: true, messageId: message.id };
    } catch (e) {
      console.error('[Workflow] Failed to send SMS via Surge:', e);
      return { success: false };
    }
  },
});

const conciergeWorkflow = createWorkflow({
  id: 'concierge-triage',
  inputSchema: z.object({
    userId: z.string(),
    message: z.string(),
  }),
  outputSchema: z.object({
    response: z.string(),
    success: z.boolean(),
  })
})
  .then(triageMessageStep)
  .then(generateResponseStep)
  .then(sendSmsStep);

conciergeWorkflow.commit();

export { conciergeWorkflow };
