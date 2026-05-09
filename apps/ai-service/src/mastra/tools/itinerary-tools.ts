import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import * as fs from 'fs';

// Tool for reading the raw contents of a CSV file so the agent can parse it
export const readCsvTool = createTool({
  id: 'read-csv',
  description: 'Read the raw text content of a CSV file containing itinerary or booking data.',
  inputSchema: z.object({
    filePath: z.string().describe('The absolute or relative path to the CSV file to read'),
  }),
  outputSchema: z.object({
    content: z.string(),
    success: z.boolean(),
    error: z.string().optional(),
  }),
  execute: async (inputData) => {
    try {
      // In a real scenario, this might read from S3 or a local temp folder
      const content = fs.readFileSync(inputData.filePath, 'utf-8');
      return { content, success: true };
    } catch (error: any) {
      return { content: '', success: false, error: error.message };
    }
  },
});

// Tool for saving the parsed, structured itinerary into the database
export const createItineraryTool = createTool({
  id: 'create-itinerary',
  description: 'Save a fully structured itinerary into the Wander-Ops database.',
  inputSchema: z.object({
    userId: z.string().describe('The ID of the user or guest this itinerary belongs to'),
    destination: z.string().describe('The primary destination of the trip'),
    flights: z.array(z.object({
      airline: z.string(),
      flightNumber: z.string(),
      departureTime: z.string(),
      arrivalTime: z.string(),
    })).optional(),
    accommodations: z.array(z.object({
      hotelName: z.string(),
      checkInDate: z.string(),
      checkOutDate: z.string(),
      address: z.string(),
    })).optional(),
    events: z.array(z.object({
      eventName: z.string(),
      date: z.string(),
      time: z.string(),
      description: z.string().optional(),
    })).optional(),
  }),
  outputSchema: z.object({
    itineraryId: z.string(),
    success: z.boolean(),
  }),
  execute: async (inputData) => {
    // Stub for database insertion
    console.log(`[DB STUB] Saving itinerary for User: ${inputData.userId} to ${inputData.destination}`);
    
    // Return a mock ID
    return {
      itineraryId: `itin_${Math.random().toString(36).substring(2, 9)}`,
      success: true,
    };
  },
});
