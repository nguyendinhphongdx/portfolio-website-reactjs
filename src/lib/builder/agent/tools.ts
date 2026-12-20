import { compare } from "fast-json-patch";
import { generateObject, tool, type LanguageModel } from "ai";
import { z } from "zod";
import { addBlock, duplicateBlock, moveBlock as moveBlockOp, removeBlock, updateBlock, type BlockSpec } from "../block-ops";
import { BLOCK_TYPES, type Block } from "../blocks";
import {
  addSection,
  applyPreset,
  changeVariant,
  describePage,
  moveSection,
  removeSection,
  setTheme,
  setVisible,
  updateSection,
  type OpResult,
} from "../ops";
import { PRESETS } from "../presets";
import { sanitizeCustomCss, sanitizeCustomHtml } from "../sanitize";
import {
  FONT_IDS,
  HEX_COLOR,
  RADII,
  SECTION_TYPES,
  SPACINGS,
  type Page,
} from "../schema";
import { ev, EventType, type EventQueue } from "./events";

/**
 * The agent's tools. Mutating tools go through the same pure ops as the UI, so an
 * invalid request comes back to the model as an error string it can correct,
 * and can never put a broken page into the editor.
 *
 * Client tools (highlightSection / selectSection) are "fire and forget": the server
 * emits the AG-UI tool-call events and the browser performs them.
 */

export interface ToolContext {
  working: { page: Page };
  queue: EventQueue;
  model: LanguageModel;
  signal?: AbortSignal;
}

const hex = z.string().regex(HEX_COLOR, "must be #RRGGBB");

function announce(ctx: ToolContext, toolCallId: string, name: string, args: unknown) {
  ctx.queue.push(ev(EventType.TOOL_CALL_START, { toolCallId, toolCallName: name }));
  ctx.queue.push(ev(EventType.TOOL_CALL_ARGS, { toolCallId, delta: JSON.stringify(args ?? {}) }));
  ctx.queue.push(ev(EventType.TOOL_CALL_END, { toolCallId }));
}

function report(ctx: ToolContext, toolCallId: string, content: string) {
  ctx.queue.push(
    ev(EventType.TOOL_CALL_RESULT, {
      messageId: `${toolCallId}-result`,
      toolCallId,
      content,
      role: "tool",
    })
  );
}

/** Apply an op result: on success update the working page and stream a JSON Patch. */
function commit(ctx: ToolContext, result: OpResult, okMessage: string): string {
  if (!result.ok) return `error: ${result.error}`;
  // Paths are relative to the AG-UI state root, which is { page }.
  const delta = compare({ page: ctx.working.page }, { page: result.page });
  // Tell the model the ids of anything new so it can refer to it in its next call.
  const before = idsOf(ctx.working.page);
  const added = [...idsOf(result.page)].filter((id) => !before.has(id)).slice(0, 12);
  ctx.working.page = result.page;
  if (delta.length > 0) ctx.queue.push(ev(EventType.STATE_DELTA, { delta }));
  return `ok: ${okMessage}${added.length ? ` (new ids: ${added.join(", ")})` : ""}`;
}

function idsOf(page: Page): Set<string> {
  const ids = new Set<string>(page.sections.map((s) => s.id));
  const visit = (list: Block[]) =>
    list.forEach((b) => {
      ids.add(b.id);
      if (b.children) visit(b.children);
    });
  page.sections.forEach((s) => s.type === "layout" && s.props.children && visit(s.props.children));
  return ids;
}

type Exec<I> = (input: I, toolCallId: string) => Promise<string> | string;

export function createTools(ctx: ToolContext) {
  const wrap =
    <I>(name: string, fn: Exec<I>) =>
    async (input: I, options: { toolCallId: string }) => {
      announce(ctx, options.toolCallId, name, input);
      let out: string;
      try {
        out = await fn(input, options.toolCallId);
      } catch (e) {
        out = `error: ${e instanceof Error ? e.message : "tool failed"}`;
      }
      report(ctx, options.toolCallId, out);
      return out;
    };

  const page = () => ctx.working.page;

  return {
    readPage: tool({
      description: "Read the current page (theme and sections). Use when you are unsure of ids or state.",
      inputSchema: z.object({}),
      execute: wrap("readPage", () => describePage(page())),
    }),

    setTheme: tool({
      description:
        "Change theme colors/fonts/spacing. Only pass what changes. Text must stay readable on the background.",
      inputSchema: z.object({
        primary: hex.optional(),
        accent: hex.optional(),
        background: hex.optional(),
        foreground: hex.optional().describe("text color"),
        fontHeading: z.enum(FONT_IDS).optional(),
        fontBody: z.enum(FONT_IDS).optional(),
        radius: z.enum(RADII).optional(),
        spacing: z.enum(SPACINGS).optional(),
      }),
      execute: wrap("setTheme", (input) => commit(ctx, setTheme(page(), input), "theme updated")),
    }),

    addSection: tool({
      description:
        "Add a section. Types: " +
        SECTION_TYPES.join(", ") +
        ". Only one of each type except 'layout' and 'custom'. Use a layout section + addBlock for flexible designs; generateCustomBlock only for art/effects.",
      inputSchema: z.object({
        type: z.enum(SECTION_TYPES),
        variant: z.string().optional(),
        props: z.record(z.string(), z.unknown()).optional(),
        index: z.number().int().optional().describe("0-based position; default end"),
      }),
      execute: wrap("addSection", (input) => commit(ctx, addSection(page(), input), `added ${input.type}`)),
    }),

    updateSection: tool({
      description: "Change a section's props (merge). Set a prop to null to clear it.",
      inputSchema: z.object({
        id: z.string(),
        props: z.record(z.string(), z.unknown()),
      }),
      execute: wrap("updateSection", (i) => commit(ctx, updateSection(page(), i.id, i.props), `updated ${i.id}`)),
    }),

    changeVariant: tool({
      description: "Switch a section to another layout variant.",
      inputSchema: z.object({ id: z.string(), variant: z.string() }),
      execute: wrap("changeVariant", (i) => commit(ctx, changeVariant(page(), i.id, i.variant), `${i.id} is now ${i.variant}`)),
    }),

    moveSection: tool({
      description: "Move a section to a 0-based position.",
      inputSchema: z.object({ id: z.string(), toIndex: z.number().int() }),
      execute: wrap("moveSection", (i) => commit(ctx, moveSection(page(), i.id, i.toIndex), `moved ${i.id}`)),
    }),

    removeSection: tool({
      description: "Delete a section. Prefer hiding (setSectionVisible) unless the user asked to delete.",
      inputSchema: z.object({ id: z.string() }),
      execute: wrap("removeSection", (i) => commit(ctx, removeSection(page(), i.id), `removed ${i.id}`)),
    }),

    setSectionVisible: tool({
      description: "Show or hide a section without deleting it.",
      inputSchema: z.object({ id: z.string(), visible: z.boolean() }),
      execute: wrap("setSectionVisible", (i) => commit(ctx, setVisible(page(), i.id, i.visible), `${i.id} visible=${i.visible}`)),
    }),

    applyPreset: tool({
      description:
        "Replace the theme and standard sections with a preset. Big change: use only when asked for a new overall look. Presets: " +
        PRESETS.map((p) => `${p.id} (${p.description})`).join("; "),
      inputSchema: z.object({ presetId: z.enum(PRESETS.map((p) => p.id) as [string, ...string[]]) }),
      execute: wrap("applyPreset", (i) => commit(ctx, applyPreset(page(), i.presetId), `applied ${i.presetId}`)),
    }),

    addBlock: tool({
      description:
        "Add a block (or a whole nested tree of blocks) to a layout section or inside a stack/columns block. " +
        "Create a layout section first with addSection type=layout. " +
        "Block types: stack (vertical/horizontal group), columns (props.layout 1-1|1-2|2-1|1-1-1|1-2-1|1-1-1-1; each child is one column cell, usually a stack), " +
        "heading(text, level 1-4), text(text, size sm|md|lg, muted), image(src https url, alt, ratio auto|square|video|wide, fit), button(label, href, variant solid|outline|ghost), " +
        "list(items[], style bullets|check|numbers), tags(items[] shown as small chips), video(url YouTube/Vimeo), divider, spacer(size). " +
        "style (any block): align left|center|right, padding none|sm|md|lg|xl, gap (for stack/columns), background none|card|primary|accent, border, rounded, maxWidth sm|md|lg|full, hideOn mobile|desktop. " +
        "Text may contain {{name}} {{title}} {{tagline}} {{bio}} {{email}} {{phone}} {{location}} {{avatar}} {{cv}} {{github}} {{linkedin}} filled from the profile. " +
        "Prefer building a whole section in ONE call via nested children.",
      inputSchema: z.object({
        parentId: z.string().describe("layout section id, or a stack/columns block id"),
        type: z.enum(BLOCK_TYPES),
        props: z.record(z.string(), z.unknown()).optional(),
        style: z.record(z.string(), z.unknown()).optional(),
        children: z.array(z.unknown()).optional().describe("nested specs: {type, props?, style?, children?}"),
        index: z.number().int().optional(),
      }),
      execute: wrap("addBlock", (i) =>
        commit(
          ctx,
          addBlock(page(), {
            parentId: i.parentId,
            index: i.index,
            spec: { type: i.type, props: i.props, style: i.style, children: i.children as BlockSpec[] | undefined },
          }),
          `added ${i.type}`
        )
      ),
    }),

    updateBlock: tool({
      description: "Change a block's props and/or style (merge). Set a key to null to clear it.",
      inputSchema: z.object({
        id: z.string(),
        props: z.record(z.string(), z.unknown()).optional(),
        style: z.record(z.string(), z.unknown()).optional(),
      }),
      execute: wrap("updateBlock", (i) => commit(ctx, updateBlock(page(), i.id, { props: i.props, style: i.style }), `updated ${i.id}`)),
    }),

    moveBlock: tool({
      description: "Move a block into a layout section or container block at a 0-based index.",
      inputSchema: z.object({ id: z.string(), parentId: z.string(), index: z.number().int().optional() }),
      execute: wrap("moveBlock", (i) => commit(ctx, moveBlockOp(page(), i.id, { parentId: i.parentId, index: i.index }), `moved ${i.id}`)),
    }),

    duplicateBlock: tool({
      description: "Duplicate a block (and its children) right after itself.",
      inputSchema: z.object({ id: z.string() }),
      execute: wrap("duplicateBlock", (i) => commit(ctx, duplicateBlock(page(), i.id), `duplicated ${i.id}`)),
    }),

    removeBlock: tool({
      description: "Delete a block and its children.",
      inputSchema: z.object({ id: z.string() }),
      execute: wrap("removeBlock", (i) => commit(ctx, removeBlock(page(), i.id), `removed ${i.id}`)),
    }),

    generateCustomBlock: tool({
      description:
        "Design a free-form HTML/CSS block (hero art, banner, quote, stats, animated background...). No JavaScript is possible. Creates a new custom section, or rewrites one if `id` is given.",
      inputSchema: z.object({
        brief: z.string().min(5).max(800).describe("What to design, tone, content"),
        id: z.string().optional().describe("Existing custom section to redesign"),
        index: z.number().int().optional(),
        height: z.number().int().min(120).max(1600).optional(),
      }),
      execute: wrap("generateCustomBlock", async (i) => {
        const t = page().theme;
        const { object } = await generateObject({
          model: ctx.model,
          abortSignal: ctx.signal,
          schema: z.object({
            html: z.string().max(20000),
            css: z.string().max(20000),
            height: z.number().int().min(120).max(1600),
          }),
          system: [
            "You write a single self-contained HTML+CSS block for a portfolio page.",
            "Rules: NO <script>, NO JavaScript, NO event handler attributes, NO forms, NO iframes, NO external CSS, NO @import, NO web fonts.",
            "Images only from https URLs or none. Use CSS animations/gradients for motion.",
            "Use plain class names. Make it responsive (flex/grid, clamp(), max-width). Text must be readable.",
            `Match the site theme: primary ${t.primary}, accent ${t.accent}, background ${t.background}, text ${t.foreground}.`,
            "Return html (body contents only), css, and a good fixed height in px for desktop.",
          ].join("\n"),
          prompt: i.brief,
        });

        const html = sanitizeCustomHtml(object.html).trim();
        if (!html) return "error: the generated block was empty after safety filtering; try a different brief.";
        const props = {
          html,
          css: sanitizeCustomCss(object.css),
          height: i.height ?? object.height,
          prompt: i.brief.slice(0, 1000),
        };
        if (i.id) {
          const target = page().sections.find((s) => s.id === i.id);
          if (!target || target.type !== "custom") return `error: "${i.id}" is not a custom section.`;
          return commit(ctx, updateSection(page(), i.id, props), `redesigned ${i.id}`);
        }
        return commit(ctx, addSection(page(), { type: "custom", props, index: i.index }), "added custom block");
      }),
    }),

    highlightSection: tool({
      description: "Scroll the preview to a section and flash it so the user sees it.",
      inputSchema: z.object({ id: z.string() }),
      execute: wrap("highlightSection", (i) =>
        page().sections.some((s) => s.id === i.id) ? "ok: shown" : `error: no section "${i.id}"`
      ),
    }),

    selectSection: tool({
      description: "Open a section's editor panel for the user.",
      inputSchema: z.object({ id: z.string() }),
      execute: wrap("selectSection", (i) =>
        page().sections.some((s) => s.id === i.id) ? "ok: selected" : `error: no section "${i.id}"`
      ),
    }),
  };
}
