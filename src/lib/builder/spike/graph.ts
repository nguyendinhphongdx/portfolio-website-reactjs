import { randomUUID } from "node:crypto";
import {
  Annotation,
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from "@langchain/langgraph";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { z } from "zod";
import { DEFAULT_PAGE, HEX_COLOR, type PageLite, PageLiteSchema } from "./page";

/**
 * SPIKE graph:  plan -> tools -> summarize
 *
 * `plan` is a scripted stand-in for an LLM so the plumbing (graph -> AG-UI events
 * -> client state) can be tested without an API key. Swap it for a chat model
 * with bound tools to test real tool calling.
 */

const SERVER_TOOLS = new Set(["setPrimaryColor"]);
export const CLIENT_TOOL_NAMES = new Set(["highlightSection"]);

const COLORS: Record<string, string> = {
  "xanh lá": "#22c55e",
  green: "#22c55e",
  "xanh dương": "#3b82f6",
  blue: "#3b82f6",
  đỏ: "#ef4444",
  red: "#ef4444",
  cam: "#f97316",
  orange: "#f97316",
  tím: "#8b5cf6",
  purple: "#8b5cf6",
  hồng: "#ec4899",
  pink: "#ec4899",
};

const SECTION_WORDS: Record<string, string> = {
  hero: "hero",
  "giới thiệu": "about",
  about: "about",
  "dự án": "projects",
  projects: "projects",
  "liên hệ": "contact",
  contact: "contact",
};

export const GraphState = Annotation.Root({
  ...MessagesAnnotation.spec,
  page: Annotation<PageLite>({
    reducer: (_prev, next) => next,
    default: () => DEFAULT_PAGE,
  }),
});

function lastUserText(messages: { getType(): string; content: unknown }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() === "human") {
      return typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    }
  }
  return "";
}

function planNode(state: typeof GraphState.State) {
  const text = lastUserText(state.messages).toLowerCase();
  const toolCalls: { id: string; name: string; args: Record<string, unknown> }[] = [];

  const hex = text.match(/#[0-9a-f]{6}/i)?.[0];
  const named = Object.keys(COLORS).find((k) => text.includes(k));
  if (hex || named) {
    toolCalls.push({
      id: randomUUID(),
      name: "setPrimaryColor",
      args: { color: hex ?? COLORS[named!] },
    });
  }

  const sectionWord = Object.keys(SECTION_WORDS).find((k) => text.includes(k));
  if (sectionWord) {
    toolCalls.push({
      id: randomUUID(),
      name: "highlightSection",
      args: { id: SECTION_WORDS[sectionWord] },
    });
  }

  if (toolCalls.length === 0) {
    return {
      messages: [
        new AIMessage(
          "Mình chưa hiểu yêu cầu. Thử: “đổi màu chủ đạo sang xanh lá” hoặc “cho mình xem phần dự án”."
        ),
      ],
    };
  }
  return { messages: [new AIMessage({ content: "", tool_calls: toolCalls })] };
}

const ColorArgs = z.object({ color: z.string().regex(HEX_COLOR) });

function toolsNode(state: typeof GraphState.State) {
  const last = state.messages[state.messages.length - 1] as AIMessage;
  let page = state.page;
  const results: ToolMessage[] = [];

  for (const call of last.tool_calls ?? []) {
    if (!SERVER_TOOLS.has(call.name)) continue; // client tools are not executed here
    if (call.name === "setPrimaryColor") {
      const parsed = ColorArgs.safeParse(call.args);
      if (!parsed.success) {
        results.push(
          new ToolMessage({
            tool_call_id: call.id!,
            content: `Invalid color: ${parsed.error.message}`,
          })
        );
        continue;
      }
      const next = { ...page, theme: { ...page.theme, primary: parsed.data.color } };
      // Validate the whole page before accepting the change.
      if (!PageLiteSchema.safeParse(next).success) continue;
      page = next;
      results.push(
        new ToolMessage({
          tool_call_id: call.id!,
          content: `primary color set to ${parsed.data.color}`,
        })
      );
    }
  }
  return { page, messages: results };
}

function afterPlan(state: typeof GraphState.State) {
  const last = state.messages[state.messages.length - 1] as AIMessage;
  const calls = last.tool_calls ?? [];
  return calls.some((c) => SERVER_TOOLS.has(c.name)) ? "tools" : "summarize";
}

function summarizeNode(state: typeof GraphState.State) {
  // Find the AI message that carried the tool calls (the one before tool results).
  const aiWithCalls = [...state.messages]
    .reverse()
    .find((m) => m.getType() === "ai" && (m as AIMessage).tool_calls?.length) as
    | AIMessage
    | undefined;
  const calls = aiWithCalls?.tool_calls ?? [];
  const parts: string[] = [];
  const color = calls.find((c) => c.name === "setPrimaryColor");
  if (color) parts.push(`đã đổi màu chủ đạo sang ${String(color.args.color)}`);
  const hl = calls.find((c) => c.name === "highlightSection");
  if (hl) parts.push(`đang chỉ cho bạn phần “${String(hl.args.id)}”`);
  if (parts.length === 0) return {};
  return { messages: [new AIMessage(`Xong: ${parts.join(", ")}.`)] };
}

export function buildGraph() {
  return new StateGraph(GraphState)
    .addNode("plan", planNode)
    .addNode("tools", toolsNode)
    .addNode("summarize", summarizeNode)
    .addEdge(START, "plan")
    .addConditionalEdges("plan", afterPlan, ["tools", "summarize"])
    .addEdge("tools", "summarize")
    .addEdge("summarize", END)
    .compile();
}
