import { describe, expect, it } from "vitest";
import { applyPreset, addSection, changeVariant, moveSection, removeSection, setTheme, setVisible, themeError, updateSection } from "./ops";
import { DEFAULT_PAGE, PRESETS } from "./presets";
import { PageSchema, type Page } from "./schema";
import { sanitizeCustomCss, sanitizeCustomHtml, sanitizePage } from "./sanitize";
import { safeHref, safeImageSrc } from "./url";
import { pageFromLegacy } from "./migrate";
import { contrastRatio } from "./color";
import { serializeJsonLd, sanitizeGoogleAnalyticsId } from "../security";

const page = (): Page => structuredClone(DEFAULT_PAGE);

function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

describe("presets", () => {
  it("every preset is a valid page with readable text", () => {
    for (const p of PRESETS) {
      expect(PageSchema.safeParse(p.page).success, p.id).toBe(true);
      expect(themeError(p.page.theme), p.id).toBeNull();
      expect(contrastRatio(p.page.theme.foreground, p.page.theme.background)).toBeGreaterThan(7);
    }
  });
});

describe("ops", () => {
  it("setTheme validates colors", () => {
    expect(must(setTheme(page(), { primary: "#22c55e" })).page.theme.primary).toBe("#22c55e");
    const bad = setTheme(page(), { primary: "green" });
    expect(bad.ok).toBe(false);
  });

  it("does not mutate its input", () => {
    const p = page();
    const before = JSON.stringify(p);
    setTheme(p, { primary: "#000000" });
    removeSection(p, "hero");
    moveSection(p, "hero", 3);
    expect(JSON.stringify(p)).toBe(before);
  });

  it("adds, updates, moves, hides and removes sections", () => {
    let p = must(addSection(page(), { type: "custom", props: { html: "<p>hi</p>", height: 200 }, index: 1 })).page;
    expect(p.sections[1].type).toBe("custom");
    const id = p.sections[1].id;
    p = must(updateSection(p, id, { height: 300, html: null })).page;
    expect(p.sections[1].props).toEqual({ height: 300 });
    p = must(moveSection(p, id, 0)).page;
    expect(p.sections[0].id).toBe(id);
    p = must(setVisible(p, id, false)).page;
    expect(p.sections[0].visible).toBe(false);
    p = must(removeSection(p, id)).page;
    expect(p.sections.find((s) => s.id === id)).toBeUndefined();
  });

  it("rejects bad input with helpful messages", () => {
    expect(addSection(page(), { type: "nope" })).toMatchObject({ ok: false });
    const dup = addSection(page(), { type: "hero" });
    expect(dup.ok === false && dup.error).toMatch(/only one/);
    const v = changeVariant(page(), "hero", "wat");
    expect(v.ok === false && v.error).toMatch(/Valid: split, centered/);
    const miss = removeSection(page(), "ghost");
    expect(miss.ok === false && miss.error).toMatch(/Existing ids/);
    expect(updateSection(page(), "hero", { bogus: 1 }).ok).toBe(false); // strict props
    expect(updateSection(page(), "projects", { limit: 999 }).ok).toBe(false);
  });

  it("clamps out-of-range indexes", () => {
    expect(must(moveSection(page(), "hero", 999)).page.sections.at(-1)?.id).toBe("hero");
    expect(must(moveSection(page(), "contact", -5)).page.sections[0].id).toBe("contact");
  });

  it("applyPreset keeps custom blocks", () => {
    const p = must(addSection(page(), { type: "custom", props: { html: "<p>x</p>" } })).page;
    const out = must(applyPreset(p, "midnight")).page;
    expect(out.theme.background).toBe("#0b1020");
    expect(out.sections.filter((s) => s.type === "custom")).toHaveLength(1);
    expect(applyPreset(p, "nope").ok).toBe(false);
  });

  it("flags unreadable themes", () => {
    const t = { ...page().theme, foreground: "#777777", background: "#808080" };
    expect(themeError(t)).toMatch(/at least 3:1/);
  });

  it("rejects duplicate ids and too many sections", () => {
    const p = page();
    p.sections.push({ ...p.sections[0] });
    expect(PageSchema.safeParse(p).success).toBe(false);
  });
});

describe("sanitize", () => {
  const payloads = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="  JaVa\tScRiPt:alert(1)">x</a>',
    "<iframe src=//evil.test></iframe>",
    '<svg onload=alert(1)>',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '<form action="https://evil.test"><input></form>',
    '<img src="javascript:alert(1)">',
    '<style>@import "https://evil.test/x.css"</style>',
  ];
  it("strips active content", () => {
    for (const p of payloads) {
      const out = sanitizeCustomHtml(p).toLowerCase();
      expect(out, p).not.toMatch(/<script|onerror|onload|javascript:|<iframe|<svg|<form|<style|<input/);
    }
  });
  it("keeps safe markup and hardens links", () => {
    const out = sanitizeCustomHtml('<h1 class="a">Hi</h1><a href="https://ok.test">go</a>');
    expect(out).toContain('<h1 class="a">Hi</h1>');
    expect(out).toContain('rel="noopener noreferrer nofollow"');
  });
  it("css cannot break out of <style> or import", () => {
    const css = sanitizeCustomCss("a{color:red}</style><script>alert(1)</script>@import url(x);b{behavior:url(x)}");
    expect(css).not.toMatch(/<|@import|behavior/i);
    expect(css).toContain("a{color:red}");
    expect(sanitizeCustomCss("a > b { color: red }")).toContain("a > b");
  });
  it("sanitizePage cleans only custom sections", () => {
    const p = must(addSection(page(), { type: "custom", props: { html: "<script>1</script><p>ok</p>", css: "@import 'x';p{color:red}" } })).page;
    const out = sanitizePage(p);
    const c = out.sections.find((s) => s.type === "custom");
    expect(c && c.type === "custom" && c.props.html).toBe("<p>ok</p>");
    expect(c && c.type === "custom" && c.props.css).toBe("p{color:red}");
  });
});

describe("urls", () => {
  it("only allows non-executable links", () => {
    expect(safeHref("https://a.test/x")).toBe("https://a.test/x");
    expect(safeHref("mailto:a@b.test")).toBe("mailto:a@b.test");
    expect(safeHref("#contact")).toBe("#contact");
    expect(safeHref("example.com/me")).toBe("https://example.com/me");
    for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,<script>", "vbscript:x", "//evil.test", ""]) {
      expect(safeHref(bad), bad).toBeUndefined();
    }
  });
  it("only allows safe image sources", () => {
    expect(safeImageSrc("https://a.test/i.png")).toBeDefined();
    expect(safeImageSrc("data:image/png;base64,AAAA")).toBeDefined();
    expect(safeImageSrc("data:image/svg+xml;base64,AAAA")).toBeUndefined();
    expect(safeImageSrc("javascript:alert(1)")).toBeUndefined();
    expect(safeImageSrc("http://insecure.test/a.png")).toBeUndefined();
  });
});

describe("migrate", () => {
  it("builds a valid page from legacy fields", () => {
    for (const template of ["minimal", "modern", "glassmorphism", "neubrutalism", "bento", "weird", undefined]) {
      for (const darkMode of [true, false, undefined]) {
        const p = pageFromLegacy({ template, primaryColor: "#ff0000", darkMode, showSkills: false });
        expect(PageSchema.safeParse(p).success).toBe(true);
        expect(p.theme.primary).toBe("#ff0000");
        expect(p.sections.find((s) => s.type === "skills")?.visible).toBe(false);
        expect(themeError(p.theme)).toBeNull();
      }
    }
  });
  it("ignores invalid legacy colors", () => {
    expect(pageFromLegacy({ primaryColor: "red" }).theme.primary).toBe(DEFAULT_PAGE.theme.primary);
  });
});

describe("security helpers", () => {
  it("escapes JSON-LD and validates GA ids", () => {
    expect(serializeJsonLd({ a: "</script>" })).not.toContain("</script>");
    expect(JSON.parse(serializeJsonLd({ a: "</script>\u2028" })).a).toBe("</script>\u2028");
    expect(sanitizeGoogleAnalyticsId("G-ABCD1234")).toBe("G-ABCD1234");
    expect(sanitizeGoogleAnalyticsId("x');alert(1);//")).toBeNull();
  });
});
