import { simulateReadableStream } from "ai";
import { MockLanguageModelV3 } from "ai/test";

/**
 * Scripted language model for tests and the dev harness: no network, no API key.
 * Each doStream call consumes the next step. Steps are lists of text and tool calls.
 */

export type Step =
  | { text: string }
  | { calls: { name: string; input: unknown }[]; text?: string };

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

export function scriptedModel(
  steps: Step[] | ((callIndex: number, prompt: unknown) => Step),
  objects: unknown[] = []
) {
  let streamCalls = 0;
  let objectCalls = 0;
  const model = new MockLanguageModelV3({
    doStream: async (options) => {
      const i = streamCalls++;
      const step = typeof steps === "function" ? steps(i, options.prompt) : (steps[i] ?? { text: "Done." });
      const chunks: unknown[] = [{ type: "stream-start", warnings: [] }];
      if (step.text) {
        chunks.push(
          { type: "text-start", id: `t${i}` },
          { type: "text-delta", id: `t${i}`, delta: step.text },
          { type: "text-end", id: `t${i}` }
        );
      }
      const calls = "calls" in step ? step.calls : [];
      calls.forEach((c, k) =>
        chunks.push({
          type: "tool-call",
          toolCallId: `call-${i}-${k}`,
          toolName: c.name,
          input: JSON.stringify(c.input),
        })
      );
      chunks.push({
        type: "finish",
        finishReason: { unified: calls.length > 0 ? "tool-calls" : "stop", raw: undefined },
        usage,
      });
      return { stream: simulateReadableStream({ chunks: chunks as never[] }) };
    },
    doGenerate: async () => {
      const value = objects[objectCalls++] ?? {};
      return {
        content: [{ type: "text", text: JSON.stringify(value) }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      };
    },
  });
  return Object.assign(model, { streamCalls: () => streamCalls });
}

/**
 * Tiny rule-based "planner" used by the dev harness so the whole UI can be
 * exercised end to end without an LLM. Not smart; just deterministic.
 */
export function devPlanner(lastUserText: string, step: number, lastToolResult = ""): Step {
  const t = lastUserText.toLowerCase();
  if (/landing|layout|columns/.test(t)) {
    if (step === 0) return { calls: [{ name: "addSection", input: { type: "layout", props: { background: "card" } } }] };
    const id = lastToolResult.match(/layout-\w+/)?.[0];
    if (step === 1 && id) {
      return {
        calls: [
          {
            name: "addBlock",
            input: {
              parentId: id,
              type: "columns",
              props: { layout: "1-2", valign: "center" },
              children: [
                { type: "stack", children: [{ type: "image", props: { src: "{{avatar}}", alt: "Portrait", ratio: "square" } }] },
                {
                  type: "stack",
                  style: { gap: "md" },
                  children: [
                    { type: "heading", props: { text: "Hi, I'm {{name}}", level: 1 } },
                    { type: "text", props: { text: "{{tagline}}", size: "lg", muted: true } },
                    { type: "list", props: { items: ["Fast delivery", "Clean code", "Friendly communication"], style: "check" } },
                    { type: "stack", props: { direction: "row" }, style: { gap: "sm" }, children: [
                      { type: "button", props: { label: "Email me", href: "mailto:{{email}}" } },
                      { type: "button", props: { label: "See projects", href: "#projects", variant: "outline" } },
                    ] },
                  ],
                },
              ],
            },
          },
        ],
      };
    }
    return { text: "Built a landing layout with columns." };
  }
  if (step > 0) return { text: "Done. I updated your page." };
  if (/aurora|custom|banner/.test(t)) {
    return { calls: [{ name: "generateCustomBlock", input: { brief: lastUserText, height: 280 } }] };
  }
  if (/editorial/.test(t)) return { calls: [{ name: "applyPreset", input: { presetId: "editorial" } }] };
  if (/dark|tối/.test(t)) {
    return {
      calls: [
        { name: "setTheme", input: { background: "#0b1020", foreground: "#e5e7eb", primary: "#22d3ee" } },
      ],
    };
  }
  if (/unreadable|bad contrast/.test(t)) {
    return { calls: [{ name: "setTheme", input: { background: "#808080", foreground: "#7a7a7a" } }] };
  }
  const color = t.match(/#[0-9a-f]{6}/)?.[0];
  if (color) return { calls: [{ name: "setTheme", input: { primary: color } }, { name: "highlightSection", input: { id: "hero" } }] };
  if (/projects/.test(t)) {
    return { calls: [{ name: "changeVariant", input: { id: "projects", variant: "list" } }, { name: "moveSection", input: { id: "projects", toIndex: 1 } }] };
  }
  return { text: "Tell me what to change, e.g. “make it dark”, “use #ff5500”, or “add an aurora banner”." };
}
