import { mastra } from '../src/mastra/index.js';

async function runConciergeTest() {
  console.log("Starting Concierge Workflow Test...\n");

  const workflow = mastra.getWorkflow('conciergeWorkflow');
  if (!workflow) {
    throw new Error('Workflow not found');
  }

  const messagesToTest = [
    "What time are we meeting at the FrontRunner station on Friday?",
    "I can't find my confirmation number for the lodging, can you help?",
    "I twisted my ankle, I need help right now!"
  ];

  for (const message of messagesToTest) {
    console.log(`\n==================================================`);
    console.log(`[USER MESSAGE] "${message}"`);
    console.log(`==================================================\n`);

    const run = await workflow.createRun();
    const results = await run.start({
      inputData: {
        userId: 'user_123',
        message: message
      }
    });

    console.log(`\n[FINAL PIPELINE RESULT]`);
    console.log(JSON.stringify(results, null, 2));
  }
}

runConciergeTest().catch(console.error);
