import { beforeEach, describe, expect, it, vi } from "vitest";
import { setTheme, removeSection } from "@/lib/builder/ops";
import { DEFAULT_PAGE } from "@/lib/builder/presets";
import type { PageContent } from "@/lib/builder/schema";
import { useBuilderStore } from "./store";

const content = {} as PageContent;
const st = () => useBuilderStore.getState();
const edit = (color: string, key?: string) => {
  const r = setTheme(st().page, { primary: color });
  if (!r.ok) throw new Error(r.error);
  st().apply(r.page, { key });
};

beforeEach(() => {
  vi.useRealTimers();
  st().init({ page: DEFAULT_PAGE, rev: 3, content });
});

describe("builder store", () => {
  it("tracks dirty state and undo/redo", () => {
    expect(st().save).toBe("saved");
    edit("#111111");
    expect(st().save).toBe("dirty");
    edit("#222222");
    expect(st().page.theme.primary).toBe("#222222");
    st().undo();
    expect(st().page.theme.primary).toBe("#111111");
    st().redo();
    expect(st().page.theme.primary).toBe("#222222");
    st().undo(); st().undo();
    expect(st().page).toBe(DEFAULT_PAGE);
    st().undo(); // nothing left: no crash
    expect(st().page).toBe(DEFAULT_PAGE);
  });

  it("a new edit clears the redo stack", () => {
    edit("#111111"); st().undo(); edit("#333333");
    expect(st().future).toHaveLength(0);
  });

  it("coalesces rapid edits to the same key into one undo step", () => {
    edit("#111111", "theme.primary");
    edit("#121212", "theme.primary");
    edit("#131313", "theme.primary");
    expect(st().past).toHaveLength(1);
    st().undo();
    expect(st().page).toBe(DEFAULT_PAGE);
  });

  it("does not coalesce different keys", () => {
    edit("#111111", "a"); edit("#222222", "b");
    expect(st().past).toHaveLength(2);
  });

  it("an agent run is exactly one undo step", () => {
    st().beginBatch();
    const a = setTheme(st().page, { primary: "#0000ff" });
    const b = a.ok ? removeSection(a.page, "hero") : a;
    if (a.ok) st().applyRemote(a.page);
    if (b.ok) st().applyRemote(b.page);
    st().endBatch();
    expect(st().past).toHaveLength(1);
    expect(st().page.sections.find((s) => s.id === "hero")).toBeUndefined();
    st().undo();
    expect(st().page).toBe(DEFAULT_PAGE);
  });

  it("an empty agent run leaves no undo step", () => {
    st().beginBatch(); st().endBatch();
    expect(st().past).toHaveLength(0);
  });

  it("undo is ignored while a batch is open", () => {
    edit("#111111");
    st().beginBatch();
    st().undo();
    expect(st().page.theme.primary).toBe("#111111");
    st().endBatch();
  });

  it("markSaved keeps newer edits dirty and adopts server sanitizing", () => {
    edit("#111111");
    const sent = st().page;
    edit("#222222"); // user kept typing while the save was in flight
    st().markSaved(4, sent, sent);
    expect(st().rev).toBe(4);
    expect(st().save).toBe("dirty");

    const sent2 = st().page;
    const cleaned = { ...sent2, theme: { ...sent2.theme, accent: "#000000" } };
    st().markSaved(5, sent2, cleaned);
    expect(st().save).toBe("saved");
    expect(st().page.theme.accent).toBe("#000000");
  });

  it("selection is cleared when its section disappears", () => {
    st().select("hero");
    const r = removeSection(st().page, "hero");
    if (r.ok) st().apply(r.page);
    expect(st().selectedId).toBeNull();
  });

  it("a conflict stays a conflict until reloaded", () => {
    st().setSave("conflict", "x");
    edit("#111111");
    expect(st().save).toBe("conflict");
  });
});
