import {
  extractTextFromMastraGenerate,
  extractToolTraceFromMastraGenerate,
  type MastraAgentGenerateResult,
} from "./mastraAgentGenerate";

export const MAS_TRA_BASE_URL = process.env.MASTRA_API_BASE_URL || "http://localhost:4111/api";

export type MastraMemoryOptions = {
  thread: string;
  resource: string;
};

function withMemory(
  payload: Record<string, unknown>,
  memory: MastraMemoryOptions | undefined,
): Record<string, unknown> {
  if (!memory) return payload;
  return { ...payload, memory };
}

export async function callMastraAgent(
  agentId: string,
  prompt: string,
  options?: { memory?: MastraMemoryOptions },
): Promise<MastraAgentGenerateResult> {
  const endpoint = `${MAS_TRA_BASE_URL}/agents/${agentId}/generate`;
  const memory = options?.memory;

  const payloads: Array<Record<string, unknown>> = [
    withMemory({ messages: [{ role: "user", content: prompt }] }, memory),
    withMemory({ prompt }, memory),
    withMemory({ input: prompt }, memory),
  ];

  let lastError: string | null = null;

  for (const payload of payloads) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const bodyText = await response.text();
        lastError = `Mastra returned ${response.status}: ${bodyText}`;
        continue;
      }

      const data = (await response.json()) as Record<string, unknown>;
      const text = extractTextFromMastraGenerate(data);
      const toolTrace = extractToolTraceFromMastraGenerate(data);

      if (text.trim()) {
        return { text: text.trim(), toolTrace };
      }

      lastError = "Mastra response did not include text output.";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Unknown error";
    }
  }

  throw new Error(lastError || "Unable to call Mastra agent.");
}
