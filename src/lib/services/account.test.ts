import { beforeEach, describe, expect, it, vi } from "vitest";
import { compare, hash } from "bcryptjs";

type U = { id: string; email: string; name: string | null; username: string | null; password: string };
const db = vi.hoisted(() => ({ users: [] as unknown[] }));
const users = () => db.users as U[];

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      // Return copies, like a real database client does.
      findUnique: async ({ where }: { where: Partial<U> }) => {
        const u = users().find((x) => Object.entries(where).every(([k, v]) => x[k as keyof U] === v));
        return u ? { ...u } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<U> }) => {
        const u = users().find((x) => x.id === where.id)!;
        if (data.username && users().some((x) => x.id !== u.id && x.username === data.username)) {
          throw Object.assign(new Error("dup"), { code: "P2002" });
        }
        Object.assign(u, data);
        return { ...u };
      },
    },
  },
}));

import { accountPatchSchema, getAccount, passwordSchema, setPassword, updateAccount, usernameSchema } from "./account";

beforeEach(async () => {
  db.users = [
    { id: "pw", email: "a@x.com", name: "A", username: "alice", password: await hash("old-password", 4) },
    { id: "oauth", email: "g@x.com", name: "G", username: "gina", password: "" },
    { id: "other", email: "o@x.com", name: "O", username: "taken", password: "x" },
  ];
});

describe("account", () => {
  it("reports whether a password exists, never the hash", async () => {
    expect(await getAccount("pw")).toEqual({ email: "a@x.com", name: "A", username: "alice", hasPassword: true });
    expect((await getAccount("oauth"))?.hasPassword).toBe(false);
    expect(JSON.stringify(await getAccount("pw"))).not.toContain("$2");
  });

  it("lets a Google/GitHub account set a first password without a current one", async () => {
    const r = await setPassword("oauth", { newPassword: "brand-new-pass" });
    expect(r).toMatchObject({ ok: true, hadPassword: false });
    expect(await compare("brand-new-pass", users()[1].password)).toBe(true);
    expect((await getAccount("oauth"))?.hasPassword).toBe(true);
  });

  it("requires the correct current password to change an existing one", async () => {
    expect(await setPassword("pw", { newPassword: "another-pass-1" })).toMatchObject({ ok: false, status: 403 });
    expect(await setPassword("pw", { currentPassword: "wrong", newPassword: "another-pass-1" })).toMatchObject({ ok: false, status: 403 });
    expect(await compare("old-password", users()[0].password)).toBe(true); // unchanged

    expect(await setPassword("pw", { currentPassword: "old-password", newPassword: "old-password" })).toMatchObject({ ok: false, status: 400 });

    expect(await setPassword("pw", { currentPassword: "old-password", newPassword: "another-pass-1" })).toMatchObject({ ok: true, hadPassword: true });
    expect(await compare("another-pass-1", users()[0].password)).toBe(true);
    expect(users()[0].password).not.toContain("another-pass-1"); // stored hashed
  });

  it("changes name and username, refusing a taken username", async () => {
    expect(await updateAccount("pw", { username: "taken" })).toMatchObject({ ok: false, status: 409 });
    expect(users()[0].username).toBe("alice");
    expect(await updateAccount("pw", { name: "Alice L", username: "alice-l" })).toMatchObject({ ok: true, username: "alice-l", previousUsername: "alice" });
    expect(users()[0]).toMatchObject({ name: "Alice L", username: "alice-l" });
    expect(await updateAccount("nobody", { name: "x" })).toMatchObject({ ok: false, status: 404 });
  });
});

describe("validation", () => {
  it("normalises usernames and blocks reserved or malformed ones", () => {
    expect(usernameSchema.parse("  Alice_01 ")).toBe("alice_01");
    for (const bad of ["ab", "api", "Settings", "builder", "has space", "-lead", "a".repeat(31), "x/../y", "<script>"]) {
      expect(usernameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
  it("enforces password length incl. bcrypt's 72-byte limit", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("long-enough-1").success).toBe(true);
    expect(passwordSchema.safeParse("é".repeat(40)).success).toBe(false); // 80 bytes
  });
  it("accepts partial patches only", () => {
    expect(accountPatchSchema.parse({})).toEqual({});
    expect(accountPatchSchema.safeParse({ username: "api" }).success).toBe(false);
  });
});
