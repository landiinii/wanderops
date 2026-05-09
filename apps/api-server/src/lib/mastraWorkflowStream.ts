/** Mastra workflow stream uses RS-delimited JSON (same as @mastra/client-js). */
export const MASTRA_RECORD_SEPARATOR = "\x1E";

export async function* parseMastraRecordStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(MASTRA_RECORD_SEPARATOR);
      buffer = parts.pop() ?? "";
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        try {
          yield JSON.parse(trimmed) as unknown;
        } catch {
          /* wait for more data */
        }
      }
    }
    const tail = buffer.trim();
    if (tail) {
      try {
        yield JSON.parse(tail) as unknown;
      } catch {
        /* ignore trailing garbage */
      }
    }
  } finally {
    reader.releaseLock();
  }
}
