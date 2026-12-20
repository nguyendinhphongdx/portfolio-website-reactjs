import { describe, expect, it } from "vitest";
import { addBlock, duplicateBlock, findBlock, moveBlock, removeBlock, updateBlock } from "./block-ops";
import { videoEmbedUrl } from "./blocks";
import { addSection, describePage } from "./ops";
import { DEFAULT_PAGE } from "./presets";
import { PageSchema, type Page } from "./schema";

function withLayout(): { page: Page; id: string } {
  const r = addSection(DEFAULT_PAGE, { type: "layout" });
  if (!r.ok) throw new Error(r.error);
  return { page: r.page, id: r.page.sections.at(-1)!.id };
}
const must = (r: { ok: boolean; page?: Page; error?: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r.page!;
};

describe("layout blocks", () => {
  it("builds a nested tree in one call and fills columns cells", () => {
    const { page, id } = withLayout();
    const next = must(
      addBlock(page, {
        parentId: id,
        spec: {
          type: "columns",
          props: { layout: "1-2" },
          children: [
            { type: "stack", children: [{ type: "heading", props: { text: "Hi {{name}}", level: 1 } }] },
            { type: "stack", children: [{ type: "button", props: { label: "Go", href: "#contact" } }] },
          ],
        },
      })
    );
    expect(PageSchema.safeParse(next).success).toBe(true);
    const sec = next.sections.find((s) => s.id === id)!;
    expect(sec.type === "layout" && sec.props.children?.[0].children).toHaveLength(2);
    // default cells when none given
    const auto = must(addBlock(page, { parentId: id, spec: { type: "columns", props: { layout: "1-1-1" } } }));
    const s2 = auto.sections.find((s) => s.id === id)!;
    expect(s2.type === "layout" && s2.props.children?.[0].children).toHaveLength(3);
  });

  it("rejects bad input with a useful message and leaves the page untouched", () => {
    const { page, id } = withLayout();
    const frozen = JSON.stringify(page);
    for (const bad of [
      { type: "script" },
      { type: "heading", props: { level: 9 } },
      { type: "heading", props: { nope: 1 } },
      { type: "text", children: [{ type: "text" }] },
      { type: "text", style: { background: "red" } },
    ]) {
      const r = addBlock(page, { parentId: id, spec: bad });
      expect(r.ok, JSON.stringify(bad)).toBe(false);
    }
    expect(addBlock(page, { parentId: "ghost", spec: { type: "text" } })).toMatchObject({ ok: false });
    expect(addBlock(page, { parentId: "hero", spec: { type: "text" } })).toMatchObject({ ok: false });
    expect(JSON.stringify(page)).toBe(frozen);
  });

  it("limits depth", () => {
    const { page, id } = withLayout();
    let spec: { type: string; children?: unknown[] } = { type: "text" };
    for (let i = 0; i < 6; i++) spec = { type: "stack", children: [spec] };
    expect(addBlock(page, { parentId: id, spec: spec as never })).toMatchObject({ ok: false });
  });

  it("updates, merges, clears props and style", () => {
    const { page, id } = withLayout();
    let p = must(addBlock(page, { parentId: id, spec: { type: "heading", props: { text: "A" } } }));
    const bid = (p.sections.find((s) => s.id === id) as never as { props: { children: { id: string }[] } }).props.children[0].id;
    p = must(updateBlock(p, bid, { props: { text: "B" }, style: { align: "center", padding: "lg" } }));
    expect(findBlock(p, bid)).toMatchObject({ props: { text: "B", level: 2 }, style: { align: "center", padding: "lg" } });
    p = must(updateBlock(p, bid, { style: { align: null, padding: null } }));
    expect(findBlock(p, bid)?.style).toBeUndefined();
    expect(updateBlock(p, bid, { props: { level: 0 } })).toMatchObject({ ok: false });
    expect(updateBlock(p, "ghost", {})).toMatchObject({ ok: false });
  });

  it("moves between containers, refuses cycles, duplicates with fresh ids, removes", () => {
    const { page, id } = withLayout();
    let p = must(addBlock(page, { parentId: id, spec: { type: "columns" } }));
    const cols = findBlockAt(p, id, 0);
    const [c1, c2] = cols.children!.map((c) => c.id);
    p = must(addBlock(p, { parentId: c1, spec: { type: "text", props: { text: "x" } } }));
    const textId = findBlock(p, c1)!.children![0].id;

    p = must(moveBlock(p, textId, { parentId: c2 }));
    expect(findBlock(p, c1)!.children ?? []).toHaveLength(0);
    expect(findBlock(p, c2)!.children).toHaveLength(1);

    expect(moveBlock(p, cols.id, { parentId: c2 })).toMatchObject({ ok: false }); // into own child

    p = must(duplicateBlock(p, cols.id));
    const ids: string[] = [];
    const walk = (l: { id: string; children?: never[] }[]) => l.forEach((b) => (ids.push(b.id), b.children && walk(b.children)));
    const lay = p.sections.find((s) => s.id === id)!;
    walk(lay.type === "layout" ? (lay.props.children as never) : []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(6);

    p = must(removeBlock(p, cols.id));
    expect(findBlock(p, cols.id)).toBeNull();
  });

  it("describePage lists block ids for the agent", () => {
    const { page, id } = withLayout();
    const p = must(addBlock(page, { parentId: id, spec: { type: "heading", props: { text: "Hello" } } }));
    expect(describePage(p)).toMatch(/- id=heading-\w+ heading h2 "Hello"/);
  });

  it("rejects duplicate ids across blocks and sections in raw data", () => {
    const { page, id } = withLayout();
    const sec = page.sections.find((s) => s.id === id)!;
    const bad = structuredClone(page);
    const t = bad.sections.find((s) => s.id === id)!;
    if (t.type === "layout") t.props.children = [{ id: "hero", type: "text", props: {} }, ...(sec.type === "layout" ? [] : [])];
    expect(PageSchema.safeParse(bad).success).toBe(false);
  });
});

function findBlockAt(p: Page, sectionId: string, i: number) {
  const s = p.sections.find((x) => x.id === sectionId)!;
  if (s.type !== "layout") throw new Error("x");
  return s.props.children![i];
}

describe("videoEmbedUrl", () => {
  it("accepts only YouTube/Vimeo and rebuilds the URL", () => {
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoEmbedUrl("https://vimeo.com/123456789")).toBe("https://player.vimeo.com/video/123456789");
    for (const bad of ["http://youtu.be/dQw4w9WgXcQ", "https://evil.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "", undefined])
      expect(videoEmbedUrl(bad as string)).toBeUndefined();
  });
});

import { fillTokens } from "@/components/builder/sections/layout-section";
describe("fillTokens", () => {
  it("fills profile tokens, including cv and social links", () => {
    const c = {
      fullName: "Ada", cvUrl: "https://x.test/cv.pdf",
      socialLinks: [{ id: "1", type: "github", url: "https://github.com/ada" }],
    } as never;
    expect(fillTokens("{{name}} {{ cv }} {{github}} [{{linkedin}}] {{nope}}", c)).toBe("Ada https://x.test/cv.pdf https://github.com/ada [] ");
  });
});
