import { mastra } from '../src/mastra/index';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  console.log('Starting Wander-Ops Evaluations...\n');

  // Retrieve the itinerary agent
  const agent = mastra.getAgent('itineraryAgent');
  if (!agent) throw new Error('Agent not found');

  // Load the test fixture data
  const fixturesDir = path.join(process.cwd(), 'tests/fixtures/itineraries');
  const csvPath = path.join(fixturesDir, 'trip1.csv');
  const jsonPath = path.join(fixturesDir, 'trip1-expected.json');

  const csvContent = fs.readFileSync(csvPath, 'utf-8');
  const expectedJson = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));

  console.log('Running test case: trip1.csv');
  
  const prompt = `Please parse the following loosely formatted CSV and extract the structured itinerary data. Return only the JSON object.\n\n${csvContent}`;

  const result = await agent.generate(prompt, {
    // @ts-ignore
    expectedJson
  });

  console.log('\n--- Agent Output ---');
  console.log(result.text);

  console.log('\n--- Evaluation Details ---');
  console.log('Scorers executed: jsonExactMatchScorer, extractionScorer, itineraryToolCallScorer');
  console.log('Scores are automatically routed to the Mastra Observability storage layer (DuckDB/LibSQL).');
  console.log('To view the detailed breakdown and score results, open Mastra Studio or query the database.');
}

main().catch(console.error);
