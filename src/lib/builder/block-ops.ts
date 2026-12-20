import {
  BLOCK_TYPES,
  BlockStyleSchema,
  columnCount,
  defaultBlockProps,
  isContainer,
  type Block,
  type BlockStyle,
  type BlockType,
} from "./blocks";
import type { OpResult } from "./ops";
import { formatZodError, PageSchema, type Page } from "./schema";

/**
 * Pure operations on the block tree inside "layout" sections. Same contract as ops.ts:
 * return a validated new Page or an error message; never throw, never mutate the input.
 * Works on a deep copy (pages are small JSON) so edits can be written naturally.
 */

const fail = (error: string): OpResult => ({ ok: false, error });

function finish(page: unknown): OpResult {
  const parsed = PageSchema.safeParse(page);
  return parsed.success ? { ok: true, page: parsed.data } : fail(formatZodError(parsed.error));
}

/** Input shape for creating blocks; ids are generated. */
export interface BlockSpec {
  type: string;
  props?: Record<string, unknown>;
  style?: Record<string, unknown>;
  children?: BlockSpec[];
}

type Loc = {
  /** Array that holds the block (a layout section's children or a container's children). */
  list: Block[];
  index: number;
  block: Block;
  parent: Block | null;
  sectionId: string;
};

interface LayoutLike {
  id: string;
  type: string;
  props: { children?: Block[] } & Record<string, unknown>;
}

function allIds(page: Page): Set<string> {
  const ids = new Set<string>(page.sections.map((s) => s.id));
  const visit = (list: Block[]) =>
    list.forEach((b) => {
      ids.add(b.id);
      if (b.children) visit(b.children);
    });
  page.sections.forEach((s) => s.type === "layout" && s.props.children && visit(s.props.children));
  return ids;
}

function newId(used: Set<string>, type: string): string {
  for (let i = 0; i < 50; i++) {
    const id = `${type}-${Math.random().toString(36).slice(2, 7)}`;
    if (!used.has(id)) {
      used.add(id);
      return id;
    }
  }
  const id = `${type}-${Date.now().toString(36)}`;
  used.add(id);
  return id;
}

function locate(sections: LayoutLike[], blockId: string): Loc | null {
  for (const s of sections) {
    if (s.type !== "layout" || !s.props.children) continue;
    const found = search(s.props.children, null, s.id);
    if (found) return found;
  }
  return null;

  function search(list: Block[], parent: Block | null, sectionId: string): Loc | null {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === blockId) return { list, index: i, block: list[i], parent, sectionId };
      const kids = list[i].children;
      if (kids) {
        const r = search(kids, list[i], sectionId);
        if (r) return r;
      }
    }
    return null;
  }
}

function clone(page: Page): Page {
  return structuredClone(page);
}

function noBlock(id: string) {
  return fail(`No block with id "${id}". Use readPage to see block ids.`);
}

/** Build real blocks (with fresh ids) from a spec; fills default props and column cells. */
function materialize(spec: BlockSpec, used: Set<string>): Block | string {
  if (!(BLOCK_TYPES as readonly string[]).includes(spec.type)) {
    return `Unknown block type "${spec.type}". Valid: ${BLOCK_TYPES.join(", ")}`;
  }
  const type = spec.type as BlockType;
  const style = spec.style ? BlockStyleSchema.safeParse(spec.style) : null;
  if (style && !style.success) return `Invalid style for ${type}: ${style.error.issues[0].message} (${style.error.issues[0].path.join(".")})`;

  const block: Block = {
    id: newId(used, type),
    type,
    props: { ...defaultBlockProps(type), ...(spec.props ?? {}) },
  };
  if (style && Object.keys(style.data).length) block.style = style.data;

  if (isContainer(type)) {
    let kids = spec.children ?? [];
    if (type === "columns" && kids.length === 0) {
      kids = Array.from({ length: columnCount(block.props.layout as string) }, () => ({ type: "stack" }));
    }
    const built: Block[] = [];
    for (const k of kids) {
      const b = materialize(k, used);
      if (typeof b === "string") return b;
      built.push(b);
    }
    block.children = built;
  } else if (spec.children?.length) {
    return `A ${type} block cannot have children; only stack and columns can.`;
  }
  return block;
}

function layoutSection(page: Page, id: string) {
  const s = page.sections.find((x) => x.id === id);
  if (!s) return { error: `No section with id "${id}".` };
  if (s.type !== "layout") return { error: `Section "${id}" is a ${s.type}, not a layout section. Blocks only go in layout sections.` };
  return { section: s };
}

export function addBlock(
  page: Page,
  input: {
    /** Where to put it: a layout section id (root) or a container block id. */
    parentId: string;
    spec: BlockSpec;
    index?: number;
  }
): OpResult {
  const next = clone(page);
  const used = allIds(next);
  const block = materialize(input.spec, used);
  if (typeof block === "string") return fail(block);

  let list: Block[];
  const sec = next.sections.find((s) => s.id === input.parentId);
  if (sec) {
    const r = layoutSection(next, sec.id);
    if (r.error || !r.section) return fail(r.error ?? "Not a layout section.");
    if (!r.section.props.children) r.section.props.children = [];
    list = r.section.props.children;
  } else {
    const loc = locate(next.sections as unknown as LayoutLike[], input.parentId);
    if (!loc) return fail(`No section or block with id "${input.parentId}".`);
    if (!isContainer(loc.block.type)) {
      return fail(`Block "${input.parentId}" is a ${loc.block.type}; only stack and columns can hold children. Add to its parent instead.`);
    }
    if (!loc.block.children) loc.block.children = [];
    list = loc.block.children;
  }
  const at = input.index === undefined ? list.length : Math.max(0, Math.min(list.length, Math.trunc(input.index)));
  list.splice(at, 0, block);
  return finish(next);
}

export function updateBlock(
  page: Page,
  blockId: string,
  patch: { props?: Record<string, unknown>; style?: Record<string, unknown> }
): OpResult {
  const next = clone(page);
  const loc = locate(next.sections as unknown as LayoutLike[], blockId);
  if (!loc) return noBlock(blockId);
  const b = loc.block;
  if (patch.props) {
    for (const [k, v] of Object.entries(patch.props)) {
      if (v === null || v === undefined) delete b.props[k];
      else b.props[k] = v;
    }
  }
  if (patch.style) {
    const style: Record<string, unknown> = { ...(b.style ?? {}) };
    for (const [k, v] of Object.entries(patch.style)) {
      if (v === null || v === undefined) delete style[k];
      else style[k] = v;
    }
    if (Object.keys(style).length) b.style = style as BlockStyle;
    else delete b.style;
  }
  // Changing a columns layout keeps cells in sync: add empty cells, never drop content.
  if (b.type === "columns") {
    const want = columnCount(b.props.layout as string);
    const have = b.children ?? [];
    if (have.length < want) {
      const used = allIds(next);
      for (let i = have.length; i < want; i++) have.push({ id: newId(used, "stack"), type: "stack", props: {} });
      b.children = have;
    }
  }
  return finish(next);
}

export function removeBlock(page: Page, blockId: string): OpResult {
  const next = clone(page);
  const loc = locate(next.sections as unknown as LayoutLike[], blockId);
  if (!loc) return noBlock(blockId);
  loc.list.splice(loc.index, 1);
  return finish(next);
}

export function moveBlock(
  page: Page,
  blockId: string,
  to: { parentId: string; index?: number }
): OpResult {
  const next = clone(page);
  const loc = locate(next.sections as unknown as LayoutLike[], blockId);
  if (!loc) return noBlock(blockId);

  // Cannot move a block into itself or its own descendants.
  const inside = (b: Block, id: string): boolean =>
    b.id === id || (b.children?.some((c) => inside(c, id)) ?? false);
  if (inside(loc.block, to.parentId)) return fail("Cannot move a block into itself.");

  loc.list.splice(loc.index, 1);

  let list: Block[];
  const sec = next.sections.find((s) => s.id === to.parentId);
  if (sec) {
    const r = layoutSection(next, sec.id);
    if (r.error || !r.section) return fail(r.error ?? "Not a layout section.");
    if (!r.section.props.children) r.section.props.children = [];
    list = r.section.props.children;
  } else {
    const dest = locate(next.sections as unknown as LayoutLike[], to.parentId);
    if (!dest) return fail(`No section or block with id "${to.parentId}".`);
    if (!isContainer(dest.block.type)) return fail(`Block "${to.parentId}" cannot hold children.`);
    if (!dest.block.children) dest.block.children = [];
    list = dest.block.children;
  }
  const at = to.index === undefined ? list.length : Math.max(0, Math.min(list.length, Math.trunc(to.index)));
  list.splice(at, 0, loc.block);
  return finish(next);
}

export function duplicateBlock(page: Page, blockId: string): OpResult {
  const next = clone(page);
  const loc = locate(next.sections as unknown as LayoutLike[], blockId);
  if (!loc) return noBlock(blockId);
  const used = allIds(next);
  const copy = (b: Block): Block => ({
    ...structuredClone(b),
    id: newId(used, b.type),
    children: b.children?.map(copy),
  });
  const dup = copy(loc.block);
  if (!dup.children) delete dup.children;
  loc.list.splice(loc.index + 1, 0, dup);
  return finish(next);
}

/** Section id that owns a block, or null. Used by the UI to select the right section. */
export function sectionOfBlock(page: Page, blockId: string): string | null {
  return locate(page.sections as unknown as LayoutLike[], blockId)?.sectionId ?? null;
}

export function findBlock(page: Page, blockId: string): Block | null {
  return locate(page.sections as unknown as LayoutLike[], blockId)?.block ?? null;
}
