import { z } from "zod";

/**
 * Nested blocks for the "layout" section: containers (stack, columns) holding
 * leaf blocks (heading, text, image, button...). Plain data, like the rest of
 * the page; the renderer maps it to markup, nothing here is ever executed.
 */

export const BLOCK_TYPES = [
  "stack",
  "columns",
  "heading",
  "text",
  "image",
  "button",
  "divider",
  "spacer",
  "list",
  "tags",
  "video",
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const CONTAINER_TYPES: readonly BlockType[] = ["stack", "columns"];
export const isContainer = (t: string) => (CONTAINER_TYPES as readonly string[]).includes(t);

export const MAX_DEPTH = 5;
export const MAX_BLOCKS = 150;
export const MAX_CHILDREN = 24;

/** Placeholders users/agent can put in text: filled from the profile at render time. */
export const TOKENS = ["name", "title", "tagline", "bio", "email", "phone", "location", "avatar", "cv", "github", "linkedin"] as const;

const Size = z.enum(["none", "sm", "md", "lg", "xl"]);
export const SIZES = Size.options;

export const BlockStyleSchema = z
  .object({
    align: z.enum(["left", "center", "right"]),
    padding: Size,
    gap: Size,
    background: z.enum(["none", "card", "primary", "accent"]),
    border: z.boolean(),
    rounded: z.boolean(),
    maxWidth: z.enum(["sm", "md", "lg", "full"]),
    hideOn: z.enum(["none", "mobile", "desktop"]),
  })
  .partial()
  .strict();
export type BlockStyle = z.infer<typeof BlockStyleSchema>;

const t = (max: number) => z.string().max(max);

export const COLUMN_LAYOUTS = ["1-1", "1-2", "2-1", "1-1-1", "1-2-1", "1-1-1-1"] as const;
export const columnCount = (layout: string | undefined) => (layout ?? "1-1").split("-").length;

export const BLOCK_PROPS = {
  stack: z
    .object({
      direction: z.enum(["column", "row"]),
      justify: z.enum(["start", "center", "end", "between"]),
    })
    .partial()
    .strict(),
  columns: z
    .object({ layout: z.enum(COLUMN_LAYOUTS), valign: z.enum(["stretch", "top", "center"]) })
    .partial()
    .strict(),
  heading: z
    .object({ text: t(300), level: z.number().int().min(1).max(4) })
    .partial()
    .strict(),
  text: z
    .object({ text: t(5000), size: z.enum(["sm", "md", "lg"]), muted: z.boolean() })
    .partial()
    .strict(),
  image: z
    .object({
      src: t(2000),
      alt: t(200),
      ratio: z.enum(["auto", "square", "video", "wide"]),
      fit: z.enum(["cover", "contain"]),
    })
    .partial()
    .strict(),
  button: z
    .object({
      label: t(60),
      href: t(500),
      variant: z.enum(["solid", "outline", "ghost"]),
    })
    .partial()
    .strict(),
  divider: z.object({}).strict(),
  spacer: z.object({ size: z.enum(["sm", "md", "lg", "xl"]) }).partial().strict(),
  list: z
    .object({
      items: z.array(t(300)).max(30),
      style: z.enum(["bullets", "check", "numbers"]),
    })
    .partial()
    .strict(),
  tags: z.object({ items: z.array(t(60)).max(40) }).partial().strict(),
  video: z
    .object({ url: t(500), ratio: z.enum(["video", "wide"]) })
    .partial()
    .strict(),
} satisfies Record<BlockType, z.ZodType>;

// A type alias (not an interface) so it is assignable to Prisma's Json input type.
export type Block = {
  id: string;
  type: BlockType;
  props: Record<string, unknown>;
  style?: BlockStyle;
  children?: Block[];
};

export const BlockSchema: z.ZodType<Block> = z.lazy(() =>
  z
    .object({
      id: z.string().min(1).max(64),
      type: z.enum(BLOCK_TYPES),
      props: z.record(z.string(), z.unknown()),
      style: BlockStyleSchema.optional(),
      children: z.array(BlockSchema).max(MAX_CHILDREN).optional(),
    })
    .strict()
);

/** Page-wide checks the schema alone can't express. Returns a message or null. */
export function validateBlockTree(blocks: Block[], seen: Set<string>): string | null {
  let count = 0;
  const visit = (list: Block[], depth: number): string | null => {
    for (const b of list) {
      if (++count > MAX_BLOCKS) return `Too many blocks (max ${MAX_BLOCKS}).`;
      if (depth > MAX_DEPTH) return `Blocks are nested too deeply (max ${MAX_DEPTH} levels).`;
      if (seen.has(b.id)) return `Duplicate id "${b.id}".`;
      seen.add(b.id);
      const parsed = BLOCK_PROPS[b.type].safeParse(b.props);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return `Block ${b.id} (${b.type}) props.${issue.path.join(".") || "?"}: ${issue.message}`;
      }
      if (b.children?.length && !isContainer(b.type)) {
        return `Block ${b.id} (${b.type}) cannot have children; only stack and columns can.`;
      }
      if (b.children) {
        const err = visit(b.children, depth + 1);
        if (err) return err;
      }
    }
    return null;
  };
  return visit(blocks, 1);
}

export function walkBlocks(blocks: Block[], fn: (b: Block, parent: Block | null) => void, parent: Block | null = null) {
  for (const b of blocks) {
    fn(b, parent);
    if (b.children) walkBlocks(b.children, fn, b);
  }
}

export function defaultBlockProps(type: BlockType): Record<string, unknown> {
  switch (type) {
    case "heading":
      return { text: "Heading", level: 2 };
    case "text":
      return { text: "Write something about yourself…" };
    case "button":
      return { label: "Click me", href: "#" };
    case "image":
      return { src: "", alt: "" };
    case "list":
      return { items: ["First item", "Second item"] };
    case "tags":
      return { items: ["Tag one", "Tag two"] };
    case "columns":
      return { layout: "1-1" };
    case "spacer":
      return { size: "md" };
    default:
      return {};
  }
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  stack: "Group (stack)",
  columns: "Columns",
  heading: "Heading",
  text: "Text",
  image: "Image",
  button: "Button",
  divider: "Divider",
  spacer: "Spacer",
  list: "List",
  tags: "Tags",
  video: "Video",
};

/** One-line summary of a block for trees and agent context. */
export function blockSummary(b: Block): string {
  const p = b.props;
  const s = (v: unknown, n = 40) => (typeof v === "string" ? JSON.stringify(v.length > n ? v.slice(0, n) + "…" : v) : "");
  switch (b.type) {
    case "heading":
      return `h${p.level ?? 2} ${s(p.text)}`;
    case "text":
      return s(p.text);
    case "button":
      return `${s(p.label)} → ${s(p.href)}`;
    case "image":
      return s(p.src, 30) || "(no image)";
    case "tags":
    case "list":
      return `${Array.isArray(p.items) ? p.items.length : 0} items`;
    case "columns":
      return `layout ${p.layout ?? "1-1"}`;
    case "video":
      return s(p.url, 30) || "(no url)";
    default:
      return "";
  }
}

export function describeBlocks(blocks: Block[], indent = 4): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    const style = b.style && Object.keys(b.style).length ? ` style=${JSON.stringify(b.style)}` : "";
    out.push(`${" ".repeat(indent)}- id=${b.id} ${b.type} ${blockSummary(b)}${style}`.trimEnd());
    if (b.children) out.push(...describeBlocks(b.children, indent + 2));
  }
  return out;
}

/** Allowed video hosts. Returns an embeddable URL built by us, never the raw input. */
export function videoEmbedUrl(input: string | undefined): string | undefined {
  if (!input) return undefined;
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:") return undefined;
  const host = u.hostname.replace(/^www\./, "");
  const idOk = (id: string | null | undefined) => (id && /^[\w-]{6,20}$/.test(id) ? id : undefined);
  if (host === "youtube.com" || host === "m.youtube.com") {
    const id = idOk(u.searchParams.get("v")) ?? idOk(u.pathname.match(/^\/(?:embed|shorts)\/([\w-]+)/)?.[1]);
    return id ? `https://www.youtube-nocookie.com/embed/${id}` : undefined;
  }
  if (host === "youtu.be") {
    const id = idOk(u.pathname.slice(1));
    return id ? `https://www.youtube-nocookie.com/embed/${id}` : undefined;
  }
  if (host === "vimeo.com") {
    const id = u.pathname.match(/^\/(\d{5,12})/)?.[1];
    return id ? `https://player.vimeo.com/video/${id}` : undefined;
  }
  return undefined;
}
