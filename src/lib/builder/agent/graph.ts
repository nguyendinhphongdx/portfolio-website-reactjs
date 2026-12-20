import { randomUUID } from "node:crypto";
import { compare } from "fast-json-patch";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { stepCountIs, streamText, type LanguageModel, type ModelMessage } from "ai";
import { describePage, themeError } from "../ops";
import { PageSchema, type Page, type PageContent } from "../schema";
import { SECTION_META } from "../registry";
import { SECTION_TYPES, SECTION_VARIANTS } from "../schema";
import { ev, EventType, type EventQueue } from "./events";
import { createTools } from "./tools";

/**
 * LangGraph:   act ──► validate ──► END
 *                ▲          │ (invalid, 1 retry)
 *                └──────────┘
 *
 * `act` runs a tool-calling model loop that edits a working copy of the page.
 * `validate` re-checks the result (schema + readable colors). If it is not
 * acceptable after one retry, the page is rolled back to how the run started.
 */

export interface AgentDeps {
  model: LanguageModel;
  queue: EventQueue;
  history: ModelMessage[]; // prior chat turns + the new user message
  content: PageContent;
  signal?: AbortSignal;
}

const State = Annotation.Root({
  original: Annotation<Page>(),
  page: Annotation<Page>(),
  attempt: Annotation<number>({ reducer: (_a, b) => b, default: () => 0 }),
  problem: Annotation<string | null>({ reducer: (_a, b) => b, default: () => null }),
});

export function systemPrompt(page: Page, content: PageContent): string {
  const sections = SECTION_TYPES.map(
    (t) => `- ${t}: ${SECTION_META[t].description} variants: ${SECTION_VARIANTS[t].join(", ")}; props: ${SECTION_META[t].fields.map((f) => f.key).join(", ")}`
  ).join("\n");
  const have = [
    content.fullName && `name "${content.fullName}"`,
    content.title && `title "${content.title}"`,
    content.tagline && "tagline",
    content.bio && "bio",
    `${content.projects?.length ?? 0} projects`,
    `${content.skills?.length ?? 0} skills`,
    `${content.experience?.length ?? 0} experience items`,
  ]
    .filter(Boolean)
    .join(", ");

  return `You are the design assistant inside a portfolio website builder. You change the user's page ONLY by calling tools.

How the page works:
- A page is a theme plus an ordered list of sections. Sections show the user's profile data automatically; you never invent facts about the person.
- Section props only override headings/text/limits. Real content (projects, skills, bio...) comes from the profile (available: ${have}).
- Reply in the same language the user writes in. After acting, answer in 1-2 short sentences saying what you changed. If a request is unclear, ask one short question instead of guessing.

Rules:
- Use section ids exactly as listed below. Call readPage if unsure.
- Make the smallest change that satisfies the request. Do not remove sections unless asked (hide them instead).
- Keep text readable: strong contrast between text and background colors.
- For a whole new look use applyPreset, then adjust.
- To build any custom layout (landing hero, feature columns, pricing, quote, call to action, gallery...) add a "layout" section and fill it with addBlock using nested children (columns > stack > heading/text/button). Use {{name}}-style tokens instead of copying profile facts. Never invent facts about the person; use placeholders the user can edit.
- Use generateCustomBlock only for decorative HTML/CSS art or effects that blocks cannot express.
- If a tool returns an error, fix the input and try again (at most twice), then explain.
- Never output code to the user; do not claim you did something you did not do with a tool.

Section types:
${sections}

Current page:
${describePage(page)}`;
}

export function buildGraph(deps: AgentDeps) {
  const act = async (state: typeof State.State) => {
    const working = { page: state.page };
    const tools = createTools({
      working,
      queue: deps.queue,
      model: deps.model,
      signal: deps.signal,
    });

    const messages: ModelMessage[] = [...deps.history];
    if (state.problem) {
      messages.push({
        role: "user",
        content: `The result was not acceptable: ${state.problem} Fix it with tools.`,
      });
    }

    const result = streamText({
      model: deps.model,
      system: systemPrompt(state.page, deps.content),
      messages,
      tools,
      stopWhen: stepCountIs(10),
      temperature: 0.3,
      abortSignal: deps.signal,
      onError: () => {}, // surfaced via the stream below
    });

    let messageId: string | null = null;
    for await (const part of result.fullStream) {
      if (part.type === "text-start") {
        messageId = randomUUID();
        deps.queue.push(ev(EventType.TEXT_MESSAGE_START, { messageId, role: "assistant" }));
      } else if (part.type === "text-delta" && part.text) {
        if (!messageId) {
          messageId = randomUUID();
          deps.queue.push(ev(EventType.TEXT_MESSAGE_START, { messageId, role: "assistant" }));
        }
        deps.queue.push(ev(EventType.TEXT_MESSAGE_CONTENT, { messageId, delta: part.text }));
      } else if (part.type === "text-end" && messageId) {
        deps.queue.push(ev(EventType.TEXT_MESSAGE_END, { messageId }));
        messageId = null;
      } else if (part.type === "error") {
        throw part.error instanceof Error ? part.error : new Error(String(part.error));
      }
    }
    if (messageId) deps.queue.push(ev(EventType.TEXT_MESSAGE_END, { messageId }));

    return { page: working.page, attempt: state.attempt + 1 };
  };

  const validate = (state: typeof State.State) => {
    const parsed = PageSchema.safeParse(state.page);
    const problem = !parsed.success
      ? "the page is invalid"
      : themeError(parsed.data.theme);
    return { problem };
  };

  const afterValidate = (state: typeof State.State) => {
    if (!state.problem) return END;
    return state.attempt < 2 ? "act" : "rollback";
  };

  const rollback = (state: typeof State.State) => {
    // Could not produce an acceptable page: restore the page as the run found it.
    const delta = compare({ page: state.page }, { page: state.original });
    if (delta.length > 0) deps.queue.push(ev(EventType.STATE_DELTA, { delta }));
    const messageId = randomUUID();
    deps.queue.push(ev(EventType.TEXT_MESSAGE_START, { messageId, role: "assistant" }));
    deps.queue.push(
      ev(EventType.TEXT_MESSAGE_CONTENT, {
        messageId,
        delta: `I couldn't make that change safely (${state.problem}), so I left your page as it was.`,
      })
    );
    deps.queue.push(ev(EventType.TEXT_MESSAGE_END, { messageId }));
    return { page: state.original, problem: null };
  };

  return new StateGraph(State)
    .addNode("act", act)
    .addNode("validate", validate)
    .addNode("rollback", rollback)
    .addEdge(START, "act")
    .addEdge("act", "validate")
    .addConditionalEdges("validate", afterValidate, ["act", "rollback", END])
    .addEdge("rollback", END)
    .compile();
}
