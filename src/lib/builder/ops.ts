import {
  contrastRatio,
} from "./color";
import { describeBlocks } from "./blocks";
import { defaultVariant, SECTION_META } from "./registry";
import { getPreset } from "./presets";
import {
  formatZodError,
  MAX_SECTIONS,
  PageSchema,
  SECTION_TYPES,
  SECTION_VARIANTS,
  type Page,
  type Section,
  type SectionType,
  type Theme,
} from "./schema";

/**
 * Pure operations on a Page. Used by the builder UI and by the agent tools, so
 * both go through the same validation. Every op returns a new, validated Page or
 * an error message (never throws, never mutates its input).
 */

export type OpResult = { ok: true; page: Page } | { ok: false; error: string };

const ok = (page: Page): OpResult => ({ ok: true, page });
const fail = (error: string): OpResult => ({ ok: false, error });

function validate(page: unknown): OpResult {
  const parsed = PageSchema.safeParse(page);
  return parsed.success ? ok(parsed.data) : fail(formatZodError(parsed.error));
}

export function newSectionId(page: Page, type: SectionType): string {
  const used = new Set(page.sections.map((s) => s.id));
  for (let i = 0; i < 50; i++) {
    const id = `${type}-${Math.random().toString(36).slice(2, 7)}`;
    if (!used.has(id)) return id;
  }
  return `${type}-${Date.now().toString(36)}`;
}

function indexOfId(page: Page, id: string): number {
  return page.sections.findIndex((s) => s.id === id);
}

const unknownId = (page: Page, id: string) =>
  fail(
    `No section with id "${id}". Existing ids: ${page.sections.map((s) => s.id).join(", ") || "(none)"}`
  );

export function setTheme(page: Page, patch: Partial<Theme>): OpResult {
  const clean = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== undefined)
  );
  return validate({ ...page, theme: { ...page.theme, ...clean } });
}

export function addSection(
  page: Page,
  input: {
    type: string;
    variant?: string;
    props?: Record<string, unknown>;
    index?: number;
  }
): OpResult {
  if (!(SECTION_TYPES as string[]).includes(input.type)) {
    return fail(`Unknown section type "${input.type}". Valid: ${SECTION_TYPES.join(", ")}`);
  }
  const type = input.type as SectionType;
  if (page.sections.length >= MAX_SECTIONS) {
    return fail(`A page can have at most ${MAX_SECTIONS} sections.`);
  }
  if (!SECTION_META[type].repeatable && page.sections.some((s) => s.type === type)) {
    return fail(
      `This page already has a "${type}" section; only one is allowed. Update it instead.`
    );
  }
  const variant = input.variant ?? defaultVariant(type);
  if (!(SECTION_VARIANTS[type] as readonly string[]).includes(variant)) {
    return fail(`Invalid variant "${variant}" for ${type}. Valid: ${SECTION_VARIANTS[type].join(", ")}`);
  }
  const section = {
    id: newSectionId(page, type),
    type,
    variant,
    visible: true,
    props: input.props ?? {},
  } as unknown as Section;
  const sections = [...page.sections];
  const at =
    input.index === undefined
      ? sections.length
      : Math.max(0, Math.min(sections.length, Math.trunc(input.index)));
  sections.splice(at, 0, section);
  return validate({ ...page, sections });
}

export function updateSection(
  page: Page,
  id: string,
  propsPatch: Record<string, unknown>
): OpResult {
  const i = indexOfId(page, id);
  if (i < 0) return unknownId(page, id);
  const merged: Record<string, unknown> = { ...page.sections[i].props };
  for (const [k, v] of Object.entries(propsPatch)) {
    if (v === undefined || v === null) delete merged[k];
    else merged[k] = v;
  }
  const sections = [...page.sections];
  sections[i] = { ...sections[i], props: merged } as Section;
  return validate({ ...page, sections });
}

export function changeVariant(page: Page, id: string, variant: string): OpResult {
  const i = indexOfId(page, id);
  if (i < 0) return unknownId(page, id);
  const type = page.sections[i].type;
  if (!(SECTION_VARIANTS[type] as readonly string[]).includes(variant)) {
    return fail(`Invalid variant "${variant}" for ${type}. Valid: ${SECTION_VARIANTS[type].join(", ")}`);
  }
  const sections = [...page.sections];
  sections[i] = { ...sections[i], variant } as Section;
  return validate({ ...page, sections });
}

export function setVisible(page: Page, id: string, visible: boolean): OpResult {
  const i = indexOfId(page, id);
  if (i < 0) return unknownId(page, id);
  const sections = [...page.sections];
  sections[i] = { ...sections[i], visible } as Section;
  return validate({ ...page, sections });
}

export function moveSection(page: Page, id: string, toIndex: number): OpResult {
  const from = indexOfId(page, id);
  if (from < 0) return unknownId(page, id);
  const sections = [...page.sections];
  const [item] = sections.splice(from, 1);
  const to = Math.max(0, Math.min(sections.length, Math.trunc(toIndex)));
  sections.splice(to, 0, item);
  return validate({ ...page, sections });
}

export function removeSection(page: Page, id: string): OpResult {
  const i = indexOfId(page, id);
  if (i < 0) return unknownId(page, id);
  return validate({ ...page, sections: page.sections.filter((s) => s.id !== id) });
}

export function applyPreset(page: Page, presetId: string): OpResult {
  const preset = getPreset(presetId);
  if (!preset) return fail(`Unknown preset "${presetId}".`);
  // Keep user-made custom blocks; replace theme and the standard sections.
  const custom = page.sections.filter((s) => s.type === "custom");
  return validate({
    ...preset.page,
    sections: [...preset.page.sections, ...custom],
  });
}

/** Non-blocking quality warnings, e.g. unreadable text. */
export function themeWarnings(theme: Theme): string[] {
  const out: string[] = [];
  if (contrastRatio(theme.foreground, theme.background) < 4.5) {
    out.push("Text color has low contrast against the background (< 4.5:1).");
  }
  return out;
}

/** Hard rule used by the agent: refuse unreadable pages. */
export function themeError(theme: Theme): string | null {
  return contrastRatio(theme.foreground, theme.background) < 3
    ? `Text/background contrast is ${contrastRatio(theme.foreground, theme.background).toFixed(1)}:1; it must be at least 3:1. Pick a darker or lighter foreground.`
    : null;
}

/** Short description of the page for the agent's context. */
export function describePage(page: Page): string {
  const t = page.theme;
  const lines: string[] = [
    `theme: primary ${t.primary}, accent ${t.accent}, background ${t.background}, foreground ${t.foreground}, headingFont ${t.fontHeading}, bodyFont ${t.fontBody}, radius ${t.radius}, spacing ${t.spacing}`,
    "sections (in order):",
    ...page.sections.flatMap((s, i) => {
      const { children, ...rest } =
        s.type === "layout" ? s.props : { ...s.props, children: undefined };
      const shown = s.type === "custom" ? { ...rest, html: "…", css: "…" } : rest;
      const head =
        `  ${i}. id=${s.id} type=${s.type} variant=${s.variant} visible=${s.visible}` +
        (Object.keys(shown).length ? ` props=${JSON.stringify(shown)}` : "");
      return s.type === "layout" ? [head, ...describeBlocks(children ?? [])] : [head];
    }),
  ];
  return lines.join("\n");
}
