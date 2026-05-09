import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';

export const getTripDetailsTool = createTool({
  id: 'get-trip-details',
  description: 'Retrieve specific details about a guest\'s current or upcoming trip, such as hotel amenities, flight times, or event schedules.',
  inputSchema: z.object({
    userId: z.string().describe('The ID of the user requesting the information'),
    queryType: z.enum(['flight', 'lodging', 'hike', 'meal', 'travel', 'activity', 'general']).describe('The category of information requested'),
    specificEntityName: z.string().optional().describe('Optional name of specific hotel, event, etc.'),
  }),
  outputSchema: z.object({
    details: z.string(),
    found: z.boolean(),
  }),
  execute: async (inputData) => {
    console.log(`[DB STUB] Looking up ${inputData.queryType} info for User: ${inputData.userId}`);
    
    try {
      // Pulling from dummy data for now
      const dataPath = path.resolve(process.cwd(), 'tests/fixtures/itineraries/trip1-expected.json');
      const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
      
      if (inputData.queryType === 'general') {
        return {
          details: JSON.stringify(data.trip),
          found: true,
        };
      }
      
      const events = data.events.filter((e: any) => e.event_type === inputData.queryType);
      if (events.length > 0) {
        return {
          details: JSON.stringify(events),
          found: true,
        };
      }
      
      return {
        details: `No upcoming events found for ${inputData.queryType}.`,
        found: false,
      };
    } catch (e) {
      return {
        details: "Could not retrieve itinerary data.",
        found: false
      }
    }
  },
});
