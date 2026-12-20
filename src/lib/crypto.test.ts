import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, isEncrypted } from "./crypto";

const saved = { ...process.env };
beforeEach(() => {
  process.env.ENCRYPTION_KEY = "test-key-1";
});
afterEach(() => {
  process.env = { ...saved };
});

describe("crypto", () => {
  it("round-trips and never stores plaintext", () => {
    const enc = encryptSecret("sk-secret-123");
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain("sk-secret-123");
    expect(decryptSecret(enc)).toBe("sk-secret-123");
  });
  it("uses a fresh IV each time", () => {
    expect(encryptSecret("a")).not.toBe(encryptSecret("a"));
  });
  it("passes legacy plaintext through", () => {
    expect(decryptSecret("sk-legacy")).toBe("sk-legacy");
  });
  it("detects tampering and wrong keys", () => {
    const enc = encryptSecret("sk-x");
    const parts = enc.split(":");
    parts[4] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join(":"))).toThrow();
    process.env.ENCRYPTION_KEY = "other-key";
    expect(() => decryptSecret(enc)).toThrow();
  });
  it("fails loudly without any key", () => {
    delete process.env.ENCRYPTION_KEY;
    delete process.env.NEXTAUTH_SECRET;
    delete process.env.AUTH_SECRET;
    expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
  });
});
