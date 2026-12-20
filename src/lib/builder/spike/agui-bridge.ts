import { randomUUID } from "node:crypto";
import { compare } from "fast-json-patch";
import { EventType, type BaseEvent } from "@ag-ui/core";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { buildGraph, CLIENT_TOOL_NAMES } from "./graph";
import { DEFAULT_PAGE, PageLiteSchema, type PageLite } from "./page";

/**
 * Translates a LangGraph run into AG-UI events.
 *
 * Finding for the spike: `@ag-ui/langgraph` (JS) is a *client* for a LangGraph
 * server deployment, not an in-process adapter, so this mapping is written by hand:
 *   node "updates"           -> STEP_STARTED / STEP_FINISHED
 *   AI text                  -> TEXT_MESSAGE_START / CONTENT / END
 *   server tool call+result  -> TOOL_CALL_START / ARGS / END / RESULT
 *   page change              -> STATE_DELTA (JSON Patch via fast-json-patch)
 *   client tool call         -> TOOL_CALL_* then the run ends; the client executes it
 */

interface AguiMessage {
  id: string;
  role: string;
  content?: unknown;
}

export interface BridgeInput {
  threadId: string;
  runId: string;
  messages: AguiMessage[];
  state: unknown;
}

function toLangChain(messages: AguiMessage[]): BaseMessage[] {
  const out: BaseMessage[] = [];
  for (const m of messages) {
    const text = typeof m.content === "string" ? m.content : "";
    if (m.role === "user") out.push(new HumanMessage(text));
    else if (m.role === "assistant" && text) out.push(new AIMessage(text));
  }
  return out;
}

export async function* runBridge(input: BridgeInput): AsyncGenerator<BaseEvent> {
  const ev = (type: EventType, rest: Record<string, unknown> = {}) =>
    ({ type, timestamp: Date.now(), ...rest }) as unknown as BaseEvent;

  yield ev(EventType.RUN_STARTED, { threadId: input.threadId, runId: input.runId });

  // The client owns the page: start from the state it sent.
  const incoming = (input.state as { page?: unknown } | null)?.page;
  const parsed = PageLiteSchema.safeParse(incoming);
  let page: PageLite = parsed.success ? parsed.data : DEFAULT_PAGE;
  yield ev(EventType.STATE_SNAPSHOT, { snapshot: { page } });

  try {
    const graph = buildGraph();
    const stream = await graph.stream(
      { messages: toLangChain(input.messages), page },
      { streamMode: "updates" }
    );

    for await (const update of stream) {
      for (const [node, delta] of Object.entries(update)) {
        const d = delta as { messages?: BaseMessage[]; page?: PageLite } | null;
        yield ev(EventType.STEP_STARTED, { stepName: node });

        for (const msg of d?.messages ?? []) {
          const type = msg.getType();

          if (type === "ai") {
            const ai = msg as AIMessage;
            const text = typeof ai.content === "string" ? ai.content : "";
            if (text) {
              const messageId = randomUUID();
              yield ev(EventType.TEXT_MESSAGE_START, { messageId, role: "assistant" });
              yield ev(EventType.TEXT_MESSAGE_CONTENT, { messageId, delta: text });
              yield ev(EventType.TEXT_MESSAGE_END, { messageId });
            }
            for (const call of ai.tool_calls ?? []) {
              const toolCallId = call.id ?? randomUUID();
              yield ev(EventType.TOOL_CALL_START, {
                toolCallId,
                toolCallName: call.name,
              });
              yield ev(EventType.TOOL_CALL_ARGS, {
                toolCallId,
                delta: JSON.stringify(call.args),
              });
              yield ev(EventType.TOOL_CALL_END, { toolCallId });
              // Client tools: the browser executes them; no server result is emitted.
              void CLIENT_TOOL_NAMES;
            }
          } else if (type === "tool") {
            yield ev(EventType.TOOL_CALL_RESULT, {
              messageId: randomUUID(),
              toolCallId: (msg as unknown as { tool_call_id: string }).tool_call_id,
              content: typeof msg.content === "string" ? msg.content : "",
              role: "tool",
            });
          }
        }

        if (d?.page) {
          // Paths are relative to the AG-UI *state root* ({ page }), not to `page`.
          const patch = compare({ page }, { page: d.page });
          if (patch.length > 0) {
            yield ev(EventType.STATE_DELTA, { delta: patch });
            page = d.page;
          }
        }
        yield ev(EventType.STEP_FINISHED, { stepName: node });
      }
    }
    yield ev(EventType.RUN_FINISHED, { threadId: input.threadId, runId: input.runId });
  } catch (error) {
    yield ev(EventType.RUN_ERROR, {
      message: error instanceof Error ? error.message : "Agent failed",
    });
  }
}
