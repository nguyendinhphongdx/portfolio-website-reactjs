import { EventEncoder } from "@ag-ui/encoder";
import { ev, EventType, type BaseEvent } from "./events";

const HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

/** Turn an AG-UI event generator into a Server-Sent Events response. */
export function sseResponse(
  events: AsyncIterable<BaseEvent>,
  signal?: AbortSignal
): Response {
  const encoder = new EventEncoder();
  const bytes = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of events) {
          if (signal?.aborted) break;
          controller.enqueue(bytes.encode(encoder.encodeSSE(event)));
        }
      } catch (error) {
        console.error("SSE error:", error instanceof Error ? error.message : error);
        controller.enqueue(
          bytes.encode(
            encoder.encodeSSE(ev(EventType.RUN_ERROR, { message: "The AI request failed." }))
          )
        );
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      }
    },
  });
  return new Response(stream, { headers: HEADERS });
}

/** A run that fails before it starts: still a valid AG-UI stream so the UI can show the reason. */
export async function* failedRun(
  threadId: string,
  runId: string,
  message: string
): AsyncGenerator<BaseEvent> {
  yield ev(EventType.RUN_STARTED, { threadId, runId });
  yield ev(EventType.RUN_ERROR, { message });
}
