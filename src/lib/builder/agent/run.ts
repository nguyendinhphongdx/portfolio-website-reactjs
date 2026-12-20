import type { LanguageModel, ModelMessage } from "ai";
import { PageSchema, type Page, type PageContent } from "../schema";
import { buildGraph } from "./graph";
import { parseUserContent } from "./images";
import { ev, EventQueue, EventType, type BaseEvent } from "./events";

export interface RunInput {
  threadId: string;
  runId: string;
  messages: { id: string; role: string; content?: unknown }[];
  state?: unknown;
}

const MAX_TURNS = 12;
const MAX_CHARS = 4000;

/**
 * Keep user/assistant text only; tool traffic from earlier runs is irrelevant to a new run.
 * Images are sent for the latest user message only (older ones become a short note), so a long
 * chat does not re-upload and re-bill every screenshot on each turn.
 */
export function toModelMessages(messages: RunInput["messages"]): ModelMessage[] {
  const lastUser = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return i;
    return -1;
  })();
  const out: ModelMessage[] = [];
  messages.forEach((m, i) => {
    if (m.role === "assistant") {
      const text = typeof m.content === "string" ? m.content.slice(0, MAX_CHARS) : "";
      if (text) out.push({ role: "assistant", content: text });
      return;
    }
    if (m.role !== "user") return;
    const parsed = parseUserContent(m.content, MAX_CHARS);
    if (i === lastUser && parsed.images.length > 0) {
      out.push({
        role: "user",
        content: [
          { type: "text", text: parsed.text || "Use the attached image(s) as the reference." },
          ...parsed.images.map((img) => ({ type: "image" as const, image: img.bytes, mediaType: img.mime })),
        ],
      });
    } else if (parsed.text) {
      out.push({ role: "user", content: parsed.text });
    }
  });
  const tail = out.slice(-MAX_TURNS);
  // Providers require the conversation to start with a user turn.
  while (tail.length > 0 && tail[0].role !== "user") tail.shift();
  return tail;
}

export function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (/api key|unauthori[sz]ed|401|invalid x-api-key|incorrect api key/i.test(msg)) {
    return "The AI provider rejected your API key. Check it in Settings → LLM Config.";
  }
  if (/rate limit|429|quota|overloaded|insufficient/i.test(msg)) {
    return "The AI provider is rate-limiting or out of quota. Try again in a moment, or check your plan.";
  }
  if (/abort/i.test(msg)) return "Stopped.";
  if (/model/i.test(msg) && /not found|does not exist|unknown/i.test(msg)) {
    return "The configured model was not found. Pick a different model in Settings → LLM Config.";
  }
  return "The AI request failed. Please try again.";
}

/**
 * Runs the agent graph and yields AG-UI events. Never throws: failures become RUN_ERROR.
 * The browser owns the page, so the run starts from the page the client sent.
 */
export async function* runBuilderAgent(args: {
  input: RunInput;
  model: LanguageModel;
  content: PageContent;
  signal?: AbortSignal;
}): AsyncGenerator<BaseEvent> {
  const { input, model, content, signal } = args;
  yield ev(EventType.RUN_STARTED, { threadId: input.threadId, runId: input.runId });

  const parsed = PageSchema.safeParse((input.state as { page?: unknown } | null)?.page);
  if (!parsed.success) {
    yield ev(EventType.RUN_ERROR, { message: "The page state is invalid. Reload the builder." });
    return;
  }
  const page: Page = parsed.data;
  const lastUserMsg = [...input.messages].reverse().find((m) => m.role === "user");
  const rejected = lastUserMsg ? parseUserContent(lastUserMsg.content).rejected : [];
  if (rejected.length > 0) {
    yield ev(EventType.RUN_ERROR, { message: rejected[0] });
    return;
  }
  const history = toModelMessages(input.messages);
  if (history.length === 0 || history[history.length - 1].role !== "user") {
    yield ev(EventType.RUN_ERROR, { message: "Send a message first." });
    return;
  }

  yield ev(EventType.STATE_SNAPSHOT, { snapshot: { page } });

  const queue = new EventQueue();
  const graph = buildGraph({ model, queue, history, content, signal });

  const done = graph
    .invoke({ original: page, page }, { recursionLimit: 12 })
    .then(() => null, (e: unknown) => e)
    .then((error) => {
      if (error) {
        console.error("Builder agent error:", error instanceof Error ? error.message : error);
        queue.push(ev(EventType.RUN_ERROR, { message: friendlyError(error) }));
      } else {
        queue.push(ev(EventType.RUN_FINISHED, { threadId: input.threadId, runId: input.runId }));
      }
      queue.close();
    });

  for await (const event of queue) yield event;
  await done;
}
