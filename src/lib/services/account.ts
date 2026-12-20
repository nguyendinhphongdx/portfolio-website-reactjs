import { compare, hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

/** Top-level paths the app uses; a username must never shadow them. */
const RESERVED = new Set([
  "api", "login", "register", "settings", "builder", "builder-dev", "spike", "admin", "app",
  "sitemap.xml", "robots.txt", "manifest.webmanifest", "favicon.ico", "_next", "static",
  "public", "www", "mail", "support", "help", "about", "me", "u", "null", "undefined",
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{2,29}$/, "Use 3–30 characters: letters, numbers, - or _")
  .refine((v) => !RESERVED.has(v), "That username is reserved");

// bcrypt only uses the first 72 bytes, so longer passwords would silently weaken.
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine((v) => Buffer.byteLength(v) <= 72, "Password is too long (max 72 bytes)");

export const accountPatchSchema = z
  .object({ name: z.string().trim().max(80), username: usernameSchema })
  .partial();

export type ServiceResult<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };

export async function getAccount(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, username: true, password: true },
  });
  if (!user) return null;
  return {
    email: user.email,
    name: user.name ?? "",
    username: user.username ?? "",
    // OAuth-only accounts are stored with an empty password.
    hasPassword: user.password !== "",
  };
}

export async function updateAccount(
  userId: string,
  patch: { name?: string; username?: string }
): Promise<ServiceResult<{ username: string | null; previousUsername: string | null }>> {
  const current = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
  if (!current) return { ok: false, status: 404, error: "Account not found" };

  if (patch.username && patch.username !== current.username) {
    const taken = await prisma.user.findUnique({ where: { username: patch.username }, select: { id: true } });
    if (taken) return { ok: false, status: 409, error: "That username is already taken" };
  }
  try {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { ...(patch.name !== undefined && { name: patch.name }), ...(patch.username && { username: patch.username }) },
      select: { username: true },
    });
    return { ok: true, username: updated.username, previousUsername: current.username };
  } catch (e) {
    // Lost a race with someone claiming the same username.
    if ((e as { code?: string }).code === "P2002") {
      return { ok: false, status: 409, error: "That username is already taken" };
    }
    throw e;
  }
}

/**
 * Set a first password (accounts created with Google/GitHub) or change an existing one.
 * Changing requires the current password; setting a first one needs only the signed-in session.
 */
export async function setPassword(
  userId: string,
  input: { currentPassword?: string; newPassword: string }
): Promise<ServiceResult<{ hadPassword: boolean }>> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { password: true } });
  if (!user) return { ok: false, status: 404, error: "Account not found" };

  const hadPassword = user.password !== "";
  if (hadPassword) {
    if (!input.currentPassword || !(await compare(input.currentPassword, user.password))) {
      return { ok: false, status: 403, error: "Current password is incorrect" };
    }
    if (await compare(input.newPassword, user.password)) {
      return { ok: false, status: 400, error: "The new password must be different from the current one" };
    }
  }
  await prisma.user.update({ where: { id: userId }, data: { password: await hash(input.newPassword, 12) } });
  return { ok: true, hadPassword };
}
