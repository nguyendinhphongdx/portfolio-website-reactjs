import { applyPatch } from "fast-json-patch";
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE } from "../presets";
import { PageSchema, type Page, type PageContent } from "../schema";
import { runBuilderAgent, toModelMessages, type RunInput } from "./run";
import { scriptedModel, type Step } from "./testing";
import type { BaseEvent } from "./events";

const content = { fullName: "Ada Lovelace", title: "Engineer" } as PageContent;

function input(text: string, page: unknown = DEFAULT_PAGE): RunInput {
  return {
    threadId: "t",
    runId: "r",
    messages: [{ id: "m1", role: "user", content: text }],
    state: { page },
  };
}

async function collect(model: ReturnType<typeof scriptedModel>, i: RunInput) {
  const events: (BaseEvent & Record<string, unknown>)[] = [];
  for await (const e of runBuilderAgent({ input: i, model, content })) events.push(e as never);
  // Replay state exactly like the AG-UI client does.
  let state: { page: Page } = { page: structuredClone(DEFAULT_PAGE) };
  for (const e of events) {
    if (e.type === "STATE_SNAPSHOT") state = structuredClone(e.snapshot as { page: Page });
    if (e.type === "STATE_DELTA") state = applyPatch(state, e.delta as never, false, false).newDocument;
  }
  return { events, types: events.map((e) => e.type as string), state };
}

describe("builder agent", () => {
  it("runs tools, streams a delta the client can apply, and replies", async () => {
    const model = scriptedModel([
      { calls: [{ name: "setTheme", input: { primary: "#22c55e" } }, { name: "highlightSection", input: { id: "hero" } }] },
      { text: "Changed the color." },
    ]);
    const { events, types, state } = await collect(model, input("green please"));

    expect(types[0]).toBe("RUN_STARTED");
    expect(types.at(-1)).toBe("RUN_FINISHED");
    expect(types).toContain("STATE_DELTA");
    const delta = events.find((e) => e.type === "STATE_DELTA")!.delta as { path: string; value: string }[];
    expect(delta[0]).toMatchObject({ op: "replace", path: "/page/theme/primary", value: "#22c55e" });

    // The state a client reconstructs is valid and has the change.
    expect(PageSchema.safeParse(state.page).success).toBe(true);
    expect(state.page.theme.primary).toBe("#22c55e");

    // Server tool + client tool were both announced; client tool gets a result too.
    const started = events.filter((e) => e.type === "TOOL_CALL_START").map((e) => e.toolCallName);
    expect(started).toEqual(["setTheme", "highlightSection"]);
    const args = events.find((e) => e.type === "TOOL_CALL_ARGS" && e.toolCallId === "call-0-1")!;
    expect(JSON.parse(args.delta as string)).toEqual({ id: "hero" });

    const text = events.filter((e) => e.type === "TEXT_MESSAGE_CONTENT").map((e) => e.delta).join("");
    expect(text).toBe("Changed the color.");
    // every started text message is ended
    expect(types.filter((t) => t === "TEXT_MESSAGE_START").length).toBe(types.filter((t) => t === "TEXT_MESSAGE_END").length);
  });

  it("returns tool errors to the model so it can correct itself", async () => {
    const seen: string[] = [];
    const model = scriptedModel((i, prompt) => {
      seen.push(JSON.stringify(prompt));
      if (i === 0) return { calls: [{ name: "setTheme", input: { primary: "#22c55e" } }, { name: "changeVariant", input: { id: "hero", variant: "nope" } }] };
      if (i === 1) return { calls: [{ name: "changeVariant", input: { id: "hero", variant: "centered" } }] };
      return { text: "ok" };
    });
    const { state, types } = await collect(model, input("tweak"));
    expect(seen[1]).toContain("Invalid variant");
    expect(state.page.sections.find((s) => s.id === "hero")?.variant).toBe("centered");
    expect(state.page.theme.primary).toBe("#22c55e"); // earlier good call survived
    expect(types.at(-1)).toBe("RUN_FINISHED");
  });

  it("rejects out-of-schema tool input before it touches the page", async () => {
    const model = scriptedModel([
      { calls: [{ name: "setTheme", input: { primary: "javascript:alert(1)" } }] },
      { text: "sorry" },
    ]);
    const { state, types } = await collect(model, input("x"));
    expect(state.page).toEqual(DEFAULT_PAGE);
    expect(types).not.toContain("STATE_DELTA");
    expect(types.at(-1)).toBe("RUN_FINISHED");
  });

  it("rolls back when the result is unreadable even after a retry", async () => {
    const bad: Step = { calls: [{ name: "setTheme", input: { background: "#808080", foreground: "#7a7a7a" } }] };
    const model = scriptedModel((i) => (i % 2 === 0 ? bad : { text: "done" }));
    const { events, state, types } = await collect(model, input("unreadable"));
    expect(state.page).toEqual(DEFAULT_PAGE); // restored
    const said = events.filter((e) => e.type === "TEXT_MESSAGE_CONTENT").map((e) => e.delta).join("");
    expect(said).toMatch(/left your page as it was/);
    expect(types.at(-1)).toBe("RUN_FINISHED");
    expect(model.streamCalls()).toBeLessThanOrEqual(4); // bounded: no runaway loop
  });

  it("generates custom blocks and strips active content", async () => {
    const model = scriptedModel(
      [{ calls: [{ name: "generateCustomBlock", input: { brief: "aurora banner with my name" } }] }, { text: "Added." }],
      [{ html: '<h1 onclick="x()">Ada</h1><script>alert(1)</script>', css: "h1{color:red}</style><script>1</script>", height: 300 }]
    );
    const { state } = await collect(model, input("aurora"));
    const block = state.page.sections.find((s) => s.type === "custom");
    expect(block?.type === "custom" && block.props.html).toBe("<h1>Ada</h1>");
    expect(block?.type === "custom" && block.props.css).not.toMatch(/<|script/i);
    expect(block?.type === "custom" && block.props.height).toBe(300);
  });

  it("builds a nested layout with addSection + addBlock and recovers from a bad block", async () => {
    const model = scriptedModel([{ calls: [{ name: "addSection", input: { type: "layout" } }] }, { text: "ok" }]);
    const first = await collect(model, input("make a landing block"));
    const layoutId = first.state.page.sections.find((s) => s.type === "layout")!.id;

    const model2 = scriptedModel([
      {
        calls: [
          { name: "addBlock", input: { parentId: layoutId, type: "heading", props: { level: 99 } } },
          {
            name: "addBlock",
            input: {
              parentId: layoutId,
              type: "columns",
              props: { layout: "1-1" },
              children: [
                { type: "stack", children: [{ type: "heading", props: { text: "Hi, I am {{name}}", level: 1 } }] },
                { type: "stack", children: [{ type: "image", props: { src: "https://example.com/a.png", alt: "me" } }] },
              ],
            },
          },
        ],
      },
      { text: "Added." },
    ]);
    const page = first.state.page;
    const { state, events } = await collect(model2, input("columns", page));
    const sec = state.page.sections.find((s) => s.id === layoutId)!;
    expect(sec.type === "layout" && sec.props.children).toHaveLength(1); // bad heading rejected, columns kept
    expect(PageSchema.safeParse(state.page).success).toBe(true);
    const results = events.filter((e) => e.type === "TOOL_CALL_RESULT").map((e) => e.content as string);
    expect(results[0]).toMatch(/^error:/);
    expect(results[1]).toMatch(/^ok:/);
  });

  it("refuses to run on an invalid page state", async () => {
    const { types, events } = await collect(scriptedModel([]), input("hi", { version: 1, sections: "no" }));
    expect(types).toEqual(["RUN_STARTED", "RUN_ERROR"]);
    expect(events[1].message).toMatch(/invalid/i);
  });

  it("turns provider failures into a friendly RUN_ERROR", async () => {
    const { MockLanguageModelV3 } = await import("ai/test");
    const model = new MockLanguageModelV3({
      doStream: async () => {
        throw new Error("401 Incorrect API key provided: sk-secret-123");
      },
    });
    const events: (BaseEvent & Record<string, unknown>)[] = [];
    for await (const e of runBuilderAgent({ input: input("hi"), model, content })) events.push(e as never);
    const err = events.find((e) => e.type === "RUN_ERROR")!;
    expect(err.message).toMatch(/API key/);
    expect(JSON.stringify(events)).not.toContain("sk-secret-123"); // never echo secrets
  });

  it("always ends with exactly one terminal event", async () => {
    const { types } = await collect(scriptedModel([{ text: "hello" }]), input("hi"));
    expect(types.filter((t) => t === "RUN_FINISHED" || t === "RUN_ERROR")).toHaveLength(1);
  });
});

describe("toModelMessages", () => {
  it("keeps only text turns, starts with user, and caps length", () => {
    const msgs = [
      { id: "1", role: "assistant", content: "orphan" },
      { id: "2", role: "user", content: "a" },
      { id: "3", role: "tool", content: "ignored" },
      { id: "4", role: "assistant", content: "" },
      { id: "5", role: "assistant", content: "b" },
      { id: "6", role: "user", content: "x".repeat(10000) },
    ];
    const out = toModelMessages(msgs);
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect((out[2].content as string).length).toBe(4000);
  });
});
