import sanitizeHtml from "sanitize-html";
import type { Page, Section } from "./schema";

/**
 * Server-side cleaning for "custom" blocks. This is defense in depth: the block
 * is ALSO rendered inside a sandboxed iframe with no scripts and a strict CSP
 * (see CustomSection), so even a sanitizer bypass cannot run code.
 */

const ALLOWED_TAGS = [
  "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "a", "img",
  "ul", "ol", "li", "strong", "em", "b", "i", "u", "br", "hr", "section",
  "article", "header", "footer", "nav", "main", "figure", "figcaption",
  "blockquote", "small", "code", "pre", "table", "thead", "tbody", "tr", "th", "td",
];

export function sanitizeCustomHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      "*": ["class", "id", "style", "title", "aria-label", "role"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "width", "height", "loading"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https", "data"] },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: {
      "*": (tagName, attribs) => {
        if (attribs.style) {
          const style = attribs.style
            .replace(/url\s*\([^)]*\)?/gi, "")
            .replace(/expression\s*\(/gi, "")
            .replace(/javascript\s*:/gi, "")
            .replace(/@import/gi, "");
          return { tagName, attribs: { ...attribs, style } };
        }
        return { tagName, attribs };
      },
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer nofollow" },
      }),
    },
  });
}

export function sanitizeCustomCss(css: string): string {
  return css
    .replace(/<[^>]*>?/g, "") // no tags; blocks "</style>" breakouts
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "")
    .replace(/behaviou?r\s*:/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/-moz-binding\s*:/gi, "");
}

/** Returns a copy of the page with every custom block cleaned. */
export function sanitizePage(page: Page): Page {
  return {
    ...page,
    sections: page.sections.map((s): Section => {
      if (s.type !== "custom") return s;
      const props = { ...s.props };
      if (props.html !== undefined) props.html = sanitizeCustomHtml(props.html);
      if (props.css !== undefined) props.css = sanitizeCustomCss(props.css);
      return { ...s, props };
    }),
  };
}
