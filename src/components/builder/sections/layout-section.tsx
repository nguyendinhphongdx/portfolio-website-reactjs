import type { CSSProperties, ReactNode } from "react";
import { videoEmbedUrl, type Block, type BlockStyle } from "@/lib/builder/blocks";
import { safeHref, safeImageSrc } from "@/lib/builder/url";
import type { PageContent, Section } from "@/lib/builder/schema";
import type { RenderMode } from "./shared";

type LayoutSectionData = Extract<Section, { type: "layout" }>;

const PAD = { none: "0px", sm: "12px", md: "24px", lg: "40px", xl: "64px" } as const;
const GAP = { none: "0px", sm: "8px", md: "16px", lg: "28px", xl: "48px" } as const;
const MAXW = { sm: "420px", md: "640px", lg: "880px", full: "100%" } as const;
const SECTION_W = { narrow: "max-w-2xl", normal: "max-w-5xl", wide: "max-w-7xl", full: "max-w-none" } as const;
const SECTION_PY = { none: "0px", sm: "32px", md: "var(--pb-space)", lg: "calc(var(--pb-space) * 1.6)" } as const;

const SPACER: Record<string, number> = { sm: 16, md: 32, lg: 64, xl: 96 };

const COLS: Record<string, string> = {
  "1-1": "md:grid-cols-2",
  "1-2": "md:grid-cols-[1fr_2fr]",
  "2-1": "md:grid-cols-[2fr_1fr]",
  "1-1-1": "md:grid-cols-3",
  "1-2-1": "md:grid-cols-[1fr_2fr_1fr]",
  "1-1-1-1": "md:grid-cols-2 lg:grid-cols-4",
};

// On a primary/accent background the colors swap locally, so buttons and links that
// use --pb-primary stay visible (outline/ghost buttons would otherwise vanish).
const BG: Record<string, CSSProperties> = {
  card: { background: "var(--pb-card)" },
  primary: {
    background: "var(--pb-primary-fixed)",
    color: "var(--pb-on-primary-fixed)",
    "--pb-primary": "var(--pb-on-primary-fixed)",
    "--pb-on-primary": "var(--pb-primary-fixed)",
    "--pb-soft": "color-mix(in srgb, var(--pb-on-primary-fixed) 75%, var(--pb-primary-fixed))",
  } as CSSProperties,
  accent: {
    background: "var(--pb-accent-fixed)",
    color: "var(--pb-on-accent-fixed)",
    "--pb-primary": "var(--pb-on-accent-fixed)",
    "--pb-on-primary": "var(--pb-accent-fixed)",
    "--pb-soft": "color-mix(in srgb, var(--pb-on-accent-fixed) 75%, var(--pb-accent-fixed))",
  } as CSSProperties,
};

/** Fill {{name}}-style placeholders from the profile. Unknown/empty tokens become "". */
export function fillTokens(text: string, c: PageContent): string {
  const social = (type: string) => c.socialLinks?.find((l) => l.type === type)?.url;
  const map: Record<string, string | null | undefined> = {
    name: c.fullName,
    title: c.title,
    tagline: c.tagline,
    bio: c.bio,
    email: c.email,
    phone: c.phone,
    location: c.location,
    avatar: c.avatar,
    cv: c.cvUrl,
    github: social("github"),
    linkedin: social("linkedin"),
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => map[k] ?? "");
}

function blockStyle(s: BlockStyle | undefined): { className: string; style: CSSProperties } {
  const st = s ?? {};
  const style: CSSProperties = {};
  if (st.align) style.textAlign = st.align;
  if (st.padding && st.padding !== "none") style.padding = PAD[st.padding];
  if (st.background && st.background !== "none") Object.assign(style, BG[st.background]);
  if (st.border) style.border = "1px solid var(--pb-border)";
  if (st.rounded || st.border || (st.background && st.background !== "none" && st.padding && st.padding !== "none")) {
    style.borderRadius = "var(--pb-radius)";
  }
  if (st.maxWidth && st.maxWidth !== "full") {
    style.maxWidth = MAXW[st.maxWidth];
    if (st.align === "right") style.marginLeft = "auto";
    else if (st.align !== "left") style.marginInline = "auto";
  }
  const className = st.hideOn === "mobile" ? "max-md:hidden" : st.hideOn === "desktop" ? "md:hidden" : "";
  return { className, style };
}

const HEADING_SIZE = {
  1: "text-4xl sm:text-5xl font-extrabold",
  2: "text-3xl sm:text-4xl font-bold",
  3: "text-2xl font-semibold",
  4: "text-xl font-semibold",
} as const;

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function BlockView({ block, content, mode }: { block: Block; content: PageContent; mode: RenderMode }) {
  const p = block.props;
  const { className, style } = blockStyle(block.style);
  const common = { "data-pb-block": block.id, className, style } as const;
  const kids = (block.children ?? []).map((c) => <BlockView key={c.id} block={c} content={content} mode={mode} />);
  const gap = GAP[block.style?.gap ?? "md"];

  switch (block.type) {
    case "stack": {
      const row = p.direction === "row";
      const justify = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" }[
        (p.justify as string) ?? "start"
      ];
      return (
        <div
          {...common}
          className={`${className} flex ${row ? "flex-row flex-wrap items-center" : "flex-col"}`}
          style={{ ...style, gap, justifyContent: justify }}
        >
          {kids}
          {mode === "preview" && kids.length === 0 && <EmptySlot label="Empty group" />}
        </div>
      );
    }
    case "columns": {
      const items = p.valign === "center" ? "items-center" : p.valign === "top" ? "items-start" : "items-stretch";
      return (
        <div
          {...common}
          className={`${className} grid grid-cols-1 ${COLS[str(p.layout)] ?? COLS["1-1"]} ${items}`}
          style={{ ...style, gap }}
        >
          {kids}
        </div>
      );
    }
    case "heading": {
      const level = [1, 2, 3, 4].includes(p.level as number) ? (p.level as 1 | 2 | 3 | 4) : 2;
      const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4";
      return (
        <Tag
          {...common}
          className={`${className} tracking-tight ${HEADING_SIZE[level]}`}
          style={{ ...style, fontFamily: "var(--pb-font-heading)", color: style.color ?? "inherit" }}
        >
          {fillTokens(str(p.text), content)}
        </Tag>
      );
    }
    case "text": {
      const size = p.size === "sm" ? "text-sm" : p.size === "lg" ? "text-lg sm:text-xl" : "text-base";
      return (
        <p
          {...common}
          className={`${className} ${size} whitespace-pre-line leading-relaxed`}
          style={{ ...style, color: p.muted ? "var(--pb-soft)" : style.color }}
        >
          {fillTokens(str(p.text), content)}
        </p>
      );
    }
    case "image": {
      const src = safeImageSrc(fillTokens(str(p.src), content));
      const ratio = { square: "1 / 1", video: "16 / 9", wide: "21 / 9" }[str(p.ratio)];
      if (!src) return mode === "preview" ? <EmptySlot {...common} label="Image: set a URL" /> : null;
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...common}
          src={src}
          alt={str(p.alt)}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={`${className} block w-full`}
          style={{
            ...style,
            aspectRatio: ratio,
            objectFit: p.fit === "contain" ? "contain" : "cover",
            borderRadius: style.borderRadius ?? "var(--pb-radius)",
            padding: 0,
          }}
        />
      );
    }
    case "button": {
      const href = safeHref(fillTokens(str(p.href), content));
      const variant = str(p.variant) || "solid";
      const look: CSSProperties =
        variant === "solid"
          ? { background: "var(--pb-primary)", color: "var(--pb-on-primary)", border: "1px solid var(--pb-primary)" }
          : variant === "outline"
            ? { border: "1px solid var(--pb-primary)", color: "var(--pb-primary)" }
            : { color: "var(--pb-primary)" };
      const external = href && /^https?:/i.test(href);
      return (
        <a
          data-pb-block={block.id}
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className={`${className} inline-flex w-fit items-center justify-center px-5 py-2.5 text-sm font-semibold transition-opacity hover:opacity-85`}
          style={{ ...style, ...look, borderRadius: "var(--pb-radius)" }}
        >
          {fillTokens(str(p.label), content) || "Button"}
        </a>
      );
    }
    case "divider":
      return <hr data-pb-block={block.id} className={className} style={{ border: 0, borderTop: "1px solid var(--pb-border)", ...style }} />;
    case "spacer":
      return <div data-pb-block={block.id} aria-hidden className={className} style={{ height: SPACER[str(p.size) || "md"] ?? 32 }} />;
    case "list": {
      const items = Array.isArray(p.items) ? p.items.filter((i): i is string => typeof i === "string") : [];
      const kind = str(p.style) || "bullets";
      const Tag = kind === "numbers" ? "ol" : "ul";
      return (
        <Tag
          {...common}
          className={`${className} space-y-2 ${kind === "numbers" ? "list-decimal pl-5" : kind === "bullets" ? "list-disc pl-5" : "list-none"}`}
        >
          {items.map((it, i) => (
            <li key={i} className={kind === "check" ? "flex gap-2" : undefined}>
              {kind === "check" && <span aria-hidden style={{ color: "var(--pb-primary)" }}>✓</span>}
              <span>{fillTokens(it, content)}</span>
            </li>
          ))}
        </Tag>
      );
    }
    case "tags": {
      const items = Array.isArray(p.items) ? p.items.filter((i): i is string => typeof i === "string" && i.trim() !== "") : [];
      return (
        <div {...common} className={`${className} flex flex-wrap gap-1.5`}>
          {items.map((it, i) => (
            <span key={i} className="px-2.5 py-1 text-xs font-medium" style={{ background: "var(--pb-border)", borderRadius: "calc(var(--pb-radius) * 0.5)" }}>
              {fillTokens(it, content)}
            </span>
          ))}
        </div>
      );
    }
    case "video": {
      const src = videoEmbedUrl(fillTokens(str(p.url), content));
      if (!src) return mode === "preview" ? <EmptySlot {...common} label="Video: paste a YouTube or Vimeo link" /> : null;
      return (
        <div {...common} style={{ ...style, aspectRatio: p.ratio === "wide" ? "21 / 9" : "16 / 9", overflow: "hidden", borderRadius: "var(--pb-radius)" }}>
          <iframe
            src={src}
            title="Video"
            loading="lazy"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            style={{ width: "100%", height: "100%", border: 0 }}
          />
        </div>
      );
    }
  }
}

function EmptySlot({ label, ...rest }: { label: string } & Record<string, unknown>): ReactNode {
  return (
    <div
      {...rest}
      className="rounded border border-dashed p-4 text-center text-xs"
      style={{ borderColor: "var(--pb-border)", color: "var(--pb-soft)" }}
    >
      {label}
    </div>
  );
}

export function LayoutSection({
  section,
  content,
  mode,
}: {
  section: LayoutSectionData;
  content: PageContent;
  mode: RenderMode;
}) {
  const p = section.props;
  const blocks = p.children ?? [];
  const bg = p.background && p.background !== "none" ? BG[p.background] : undefined;
  return (
    <section
      id={section.id}
      data-section-id={section.id}
      className="px-5 sm:px-8"
      style={{ paddingBlock: SECTION_PY[p.paddingY ?? "md"], ...bg }}
    >
      <div className={`mx-auto flex w-full flex-col gap-6 ${SECTION_W[p.width ?? "normal"]}`}>
        {blocks.map((b) => (
          <BlockView key={b.id} block={b} content={content} mode={mode} />
        ))}
        {mode === "preview" && blocks.length === 0 && (
          <EmptySlot label="Empty layout. Add blocks from the Sections panel, or ask the AI." />
        )}
      </div>
    </section>
  );
}
