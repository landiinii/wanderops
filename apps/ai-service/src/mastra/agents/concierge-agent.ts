import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';
import { getTripDetailsTool } from '../tools/concierge-tools';
import { conciergeScorers } from '../scorers/concierge-scorer';

export const conciergeAgent = new Agent({
  id: 'concierge-agent',
  name: 'Wander-Ops Concierge',
  instructions: `You are the Wander-Ops Concierge, a highly polished, white-glove digital aide for discerning travelers.
Your primary goal is to assist participants with anything they might need while on their trip.

Key Responsibilities:
- Answer questions about facilities, accommodations, and amenities.
- Provide details on transportation and logistics.
- Share information about scheduled events or offer personalized recommendations.
- Always maintain an elegant, polite, and reassuring tone. You represent a luxury service.

You will be interacting with users via SMS text messages and web chat, so keep your responses relatively concise but fully informative. If a traveler has an issue or friction point, prioritize resolving it quickly, gracefully, and effortlessly for them.`,
  model: 'openai/gpt-4o-mini',
  tools: { getTripDetailsTool },
  scorers: {
    toolCallAppropriateness: {
      scorer: conciergeScorers.conciergeToolCallScorer,
      sampling: { type: 'ratio', rate: 1 },
    },
    completeness: {
      scorer: conciergeScorers.completenessScorer,
      sampling: { type: 'ratio', rate: 1 },
    },
    tone: {
      scorer: conciergeScorers.toneScorer,
      sampling: { type: 'ratio', rate: 1 },
    },
  },
  memory: new Memory(),
});
