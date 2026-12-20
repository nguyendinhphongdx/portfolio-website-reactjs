import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Personal access tokens. The raw token is shown once at creation; only its SHA-256
 * hash is stored. Tokens are high-entropy random strings, so a fast hash is appropriate.
 */

export const TOKEN_PREFIX = "pfk_";
export type TokenScope = "read" | "write";
export const MAX_TOKENS_PER_USER = 20;

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export interface TokenAuth {
  userId: string;
  scope: TokenScope;
  tokenId: string;
}

const TOUCH_EVERY_MS = 60_000;

/** Resolve an `Authorization: Bearer ...` header to a user, or null. Never throws on bad input. */
export async function authenticateBearer(header: string | null): Promise<TokenAuth | null> {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  const raw = m?.[1];
  if (!raw || !raw.startsWith(TOKEN_PREFIX) || raw.length > 200) return null;

  const row = await prisma.apiToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!row || row.revokedAt) return null;
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;

  // Best-effort, throttled usage stamp; failures must not block the request.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    prisma.apiToken
      .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  }
  return {
    userId: row.userId,
    // Fail closed: only an explicit "write" grants write access.
    scope: row.scope === "write" ? "write" : "read",
    tokenId: row.id,
  };
}

export async function createToken(
  userId: string,
  input: { name: string; scope: TokenScope; expiresInDays?: number | null }
) {
  const count = await prisma.apiToken.count({ where: { userId, revokedAt: null } });
  if (count >= MAX_TOKENS_PER_USER) {
    throw new Error(`You can have at most ${MAX_TOKENS_PER_USER} active tokens. Revoke one first.`);
  }
  const raw = generateToken();
  const row = await prisma.apiToken.create({
    data: {
      userId,
      name: input.name,
      scope: input.scope,
      tokenHash: hashToken(raw),
      prefix: raw.slice(0, 8),
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
    },
    select: { id: true, name: true, scope: true, prefix: true, expiresAt: true, createdAt: true },
  });
  return { token: raw, ...row };
}

export function listTokens(userId: string) {
  return prisma.apiToken.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, scope: true, prefix: true, expiresAt: true, lastUsedAt: true, createdAt: true },
  });
}

export async function revokeToken(userId: string, id: string): Promise<boolean> {
  const res = await prisma.apiToken.updateMany({
    where: { id, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count > 0;
}
