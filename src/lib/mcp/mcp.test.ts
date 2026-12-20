import { beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DEFAULT_PAGE } from "@/lib/builder/presets";
import { PageSchema, type Page } from "@/lib/builder/schema";

// ---- in-memory stand-ins for the data layer (no database in unit tests)
const store = vi.hoisted(() => ({
  page: null as unknown as Page,
  rev: 0,
  published: null as Page | null,
  profile: {} as Record<string, unknown>,
  conflictsToInject: 0,
  saves: 0,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: {}, STORAGE_BUCKET: "x", getPublicUrl: (p: string) => `https://cdn/${p}` }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: async () => ({ email: "a@b.c", name: "Ada", username: "ada" }) },
    lLMConfig: { findMany: async () => [{ provider: "openai", model: "gpt", isDefault: true }], findFirst: async () => null },
  },
}));
vi.mock("@/lib/services/portfolio", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/portfolio")>();
  return {
    ...actual,
    getPortfolioWithUser: async () => ({ username: "ada", isPublished: !!store.published, skills: [], ...store.profile }),
    updatePortfolio: async (_u: string, data: Record<string, unknown>) => {
      Object.assign(store.profile, data);
      return { isPublished: !!store.published };
    },
  };
});
vi.mock("@/lib/builder/server", () => ({
  loadBuilderState: async () => ({ page: structuredClone(store.page), rev: store.rev, hasPublished: !!store.published, isPublished: !!store.published }),
  saveDraft: async (_u: string, input: unknown, baseRev: number) => {
    if (store.conflictsToInject > 0) {
      store.conflictsToInject--;
      store.rev++; // somebody else saved first
      return { ok: false, status: 409, error: "conflict" };
    }
    if (baseRev !== store.rev) return { ok: false, status: 409, error: "conflict" };
    const parsed = PageSchema.safeParse(input);
    if (!parsed.success) return { ok: false, status: 400, error: "bad page" };
    store.page = parsed.data;
    store.rev++;
    store.saves++;
    return { ok: true, rev: store.rev, page: store.page };
  },
  publishDraft: async () => {
    store.published = store.page;
    return { ok: true };
  },
  listVersions: async () => [],
  restoreVersion: async () => ({ ok: false, status: 404, error: "Version not found" }),
}));

import { createMcpServer } from "./server";

async function connect(scope: "read" | "write") {
  const server = createMcpServer({ userId: "u1", scope, tokenId: "t1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args });
  const t = (r.content as { text: string }[])[0].text;
  return { error: !!r.isError, text: t, json: () => JSON.parse(t) };
};

beforeEach(() => {
  store.page = structuredClone(DEFAULT_PAGE);
  store.rev = 0;
  store.published = null;
  store.profile = {};
  store.conflictsToInject = 0;
  store.saves = 0;
});

describe("tool visibility by token scope", () => {
  it("read tokens get no write tools; write tokens get everything", async () => {
    const ro = (await (await connect("read")).listTools()).tools.map((t) => t.name);
    const rw = (await (await connect("write")).listTools()).tools.map((t) => t.name);
    for (const w of ["update_profile", "upload_file", "builder_publish", "builder_replace_page", "builder_add_block"]) {
      expect(ro).not.toContain(w);
      expect(rw).toContain(w);
    }
    for (const r of ["get_profile", "parse_cv", "builder_get_page", "builder_reference"]) expect(ro).toContain(r);
  });

  it("a read-only client cannot call a write tool even by name", async () => {
    const c = await connect("read");
    const r = await c.callTool({ name: "builder_publish", arguments: {} }).catch((e) => ({ isError: true, e }));
    expect(r.isError).toBe(true);
    expect(store.published).toBeNull();
  });
});

describe("profile tools", () => {
  it("validates input and saves only on success", async () => {
    const c = await connect("write");
    const bad = await call(c, "update_profile", { googleAnalyticsId: "<script>" });
    expect(bad.error).toBe(true);
    expect(store.profile).toEqual({});
    const good = await call(c, "update_profile", { fullName: "Ada L", title: "Engineer" });
    expect(good.error).toBe(false);
    expect(store.profile).toMatchObject({ fullName: "Ada L" });
    expect((await call(c, "update_profile", {})).error).toBe(true);
  });

  it("appends items without losing existing ones and generates ids", async () => {
    const c = await connect("write");
    store.profile.skills = [{ id: "a", name: "Go" }];
    const r = await call(c, "append_profile_items", { section: "skills", items: [{ name: "Rust" }] });
    expect(r.json()).toMatchObject({ added: 1, total: 2 });
    const skills = store.profile.skills as { id: string; name: string }[];
    expect(skills.map((s) => s.name)).toEqual(["Go", "Rust"]);
    expect(skills[1].id).toBeTruthy();
  });

  it("parse_cv explains when no AI provider is configured", async () => {
    const r = await call(await connect("write"), "parse_cv", { text: "John Doe, engineer" });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/LLM Config/);
  });

  it("never exposes API keys", async () => {
    const r = await call(await connect("read"), "list_llm_providers");
    expect(r.text).not.toMatch(/apiKey|sk-/i);
  });
});

describe("page builder tools", () => {
  it("builds a nested layout through tool calls and saves a valid draft", async () => {
    const c = await connect("write");
    const added = await call(c, "builder_add_section", { type: "layout" });
    expect(added.error).toBe(false);
    const layoutId = store.page.sections.find((s) => s.type === "layout")!.id;
    // The result names the new section so callers never have to guess its id.
    expect(added.json().created).toEqual([{ id: layoutId, type: "layout", kind: "section" }]);
    const r = await call(c, "builder_add_block", {
      parentId: layoutId,
      type: "columns",
      props: { layout: "1-2" },
      children: [
        { type: "stack", children: [{ type: "heading", props: { text: "Hi {{name}}", level: 1 } }] },
        { type: "stack", children: [{ type: "button", props: { label: "Hire me", href: "mailto:{{email}}" } }] },
      ],
    });
    expect(r.error).toBe(false);
    expect(r.json().page).toMatch(/heading h1 "Hi \{\{name\}\}"/);
    const made = r.json().created as { id: string; type: string; kind: string }[];
    expect(made.map((n) => n.type).sort()).toEqual(["button", "columns", "heading", "stack", "stack"]);
    expect(made.every((n) => n.kind === "block" && typeof n.id === "string")).toBe(true);
    expect(PageSchema.safeParse(store.page).success).toBe(true);
    expect(store.published).toBeNull(); // edits never publish by themselves
  });

  it("rejects an out-of-range section index instead of silently clamping", async () => {
    const c = await connect("write");
    const before = JSON.stringify(store.page);
    const r = await call(c, "builder_add_section", { type: "layout", index: 99 });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/out of range/);
    expect(JSON.stringify(store.page)).toBe(before);
  });

  it("returns validation errors and leaves the draft untouched", async () => {
    const c = await connect("write");
    const before = JSON.stringify(store.page);
    for (const [tool, args] of [
      ["builder_change_variant", { id: "hero", variant: "nope" }],
      ["builder_add_block", { parentId: "hero", type: "text" }],
      ["builder_set_theme", { background: "#808080", foreground: "#7a7a7a" }],
      ["builder_replace_page", { page: { version: 1, sections: "x" } }],
      ["builder_remove_section", { id: "ghost" }],
    ] as const) {
      const r = await call(c, tool, args);
      expect(r.error, tool).toBe(true);
    }
    expect(JSON.stringify(store.page)).toBe(before);
    expect(store.saves).toBe(0);
  });

  it("retries when the draft changed underneath (web builder autosave)", async () => {
    const c = await connect("write");
    store.conflictsToInject = 2;
    const r = await call(c, "builder_set_theme", { primary: "#22c55e" });
    expect(r.error).toBe(false);
    expect(store.page.theme.primary).toBe("#22c55e");
  });

  it("gives up with a clear message if the conflict never resolves", async () => {
    const c = await connect("write");
    store.conflictsToInject = 99;
    const r = await call(c, "builder_set_theme", { primary: "#22c55e" });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/kept changing/);
  });

  it("publishes only when asked", async () => {
    const c = await connect("write");
    await call(c, "builder_set_theme", { primary: "#22c55e" });
    expect(store.published).toBeNull();
    const r = await call(c, "builder_publish");
    expect(r.json()).toMatchObject({ ok: true, publicPath: "/ada" });
    expect(store.published).not.toBeNull();
  });

  it("documents the schema for outside agents", async () => {
    const r = (await call(await connect("read"), "builder_reference")).json();
    expect(Object.keys(r.sections)).toContain("layout");
    expect(r.blocks.types.columns).toBeTruthy();
    expect(r.tokens).toMatch(/\{\{name\}\}/);
  });
});
