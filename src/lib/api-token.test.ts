import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock("@/lib/prisma", () => ({
  prisma: {
    apiToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => rows.get(where.tokenHash) ?? null,
      update: async () => ({}),
      count: async () => rows.size,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        rows.set(data.tokenHash as string, { id: "id1", ...data });
        return { id: "id1", name: data.name, scope: data.scope, prefix: data.prefix, expiresAt: data.expiresAt, createdAt: new Date() };
      },
    },
  },
}));

import { authenticateBearer, createToken, generateToken, hashToken } from "./api-token";

beforeEach(() => rows.clear());

describe("api tokens", () => {
  it("generates unique high-entropy tokens with a recognisable prefix", () => {
    const a = generateToken();
    expect(a).toMatch(/^pfk_[\w-]{43}$/);
    expect(generateToken()).not.toBe(a);
  });

  it("stores only a hash and authenticates the raw token", async () => {
    const created = await createToken("u1", { name: "laptop", scope: "read" });
    const stored = [...rows.values()][0];
    expect(JSON.stringify(stored)).not.toContain(created.token);
    expect(stored.tokenHash).toBe(hashToken(created.token));

    const ok = await authenticateBearer(`Bearer ${created.token}`);
    expect(ok).toEqual({ userId: "u1", scope: "read", tokenId: "id1" });
  });

  it("rejects missing, malformed, unknown, revoked and expired tokens", async () => {
    const t = await createToken("u1", { name: "x", scope: "write" });
    const row = [...rows.values()][0];
    expect(await authenticateBearer(null)).toBeNull();
    expect(await authenticateBearer("Basic abc")).toBeNull();
    expect(await authenticateBearer("Bearer nope")).toBeNull();
    expect(await authenticateBearer("Bearer pfk_" + "a".repeat(300))).toBeNull();
    expect(await authenticateBearer("Bearer pfk_unknown")).toBeNull();
    row.revokedAt = new Date();
    expect(await authenticateBearer(`Bearer ${t.token}`)).toBeNull();
    row.revokedAt = null;
    row.expiresAt = new Date(Date.now() - 1000);
    expect(await authenticateBearer(`Bearer ${t.token}`)).toBeNull();
    row.expiresAt = new Date(Date.now() + 60_000);
    expect(await authenticateBearer(`Bearer ${t.token}`)).not.toBeNull();
  });

  it("fails closed: an unknown stored scope grants read only", async () => {
    const t = await createToken("u1", { name: "x", scope: "write" });
    [...rows.values()][0].scope = "weird";
    expect((await authenticateBearer(`Bearer ${t.token}`))?.scope).toBe("read");
  });
});
