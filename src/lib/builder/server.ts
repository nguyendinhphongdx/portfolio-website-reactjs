import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { pageFromLegacy } from "./migrate";
import { sanitizePage } from "./sanitize";
import {
  formatZodError,
  PageSchema,
  type Page,
  type PageContent,
} from "./schema";

const MAX_VERSIONS = 50;

type PortfolioRow = NonNullable<
  Awaited<ReturnType<typeof prisma.portfolio.findUnique>>
>;

/** Pages are validated JSON; zod's `unknown` props just don't satisfy Prisma's Json type. */
const toJson = (page: unknown) => page as Prisma.InputJsonValue;

export function toPageContent(p: PortfolioRow): PageContent {
  return {
    fullName: p.fullName,
    title: p.title,
    tagline: p.tagline,
    bio: p.bio,
    avatar: p.avatar,
    cvUrl: p.cvUrl,
    email: p.email,
    phone: p.phone,
    location: p.location,
    socialLinks: p.socialLinks as PageContent["socialLinks"],
    skills: p.skills as PageContent["skills"],
    experience: p.experience as PageContent["experience"],
    education: p.education as PageContent["education"],
    projects: p.projects as PageContent["projects"],
  };
}

/** Parse a stored JSON document; null if it is missing or no longer valid. */
export function readStoredPage(value: unknown): Page | null {
  if (value == null) return null;
  const parsed = PageSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

async function getOrCreatePortfolio(userId: string) {
  const existing = await prisma.portfolio.findUnique({ where: { userId } });
  if (existing) return existing;
  return prisma.portfolio.create({
    data: { userId, template: "minimal", primaryColor: "#3b82f6" },
  });
}

export interface BuilderState {
  portfolioId: string;
  username: string | null;
  page: Page;
  rev: number;
  hasPublished: boolean;
  isPublished: boolean;
  /** true when the page was generated from the legacy template (not saved yet). */
  fromLegacy: boolean;
  content: PageContent;
}

export async function loadBuilderState(userId: string): Promise<BuilderState> {
  const [portfolio, user] = await Promise.all([
    getOrCreatePortfolio(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { username: true } }),
  ]);
  const draft = readStoredPage(portfolio.pageDraft);
  const published = readStoredPage(portfolio.pagePublished);
  const fromLegacy = !draft && !published;
  return {
    portfolioId: portfolio.id,
    username: user?.username ?? null,
    page: draft ?? published ?? pageFromLegacy(portfolio),
    rev: portfolio.pageDraftRev,
    hasPublished: !!published,
    isPublished: portfolio.isPublished,
    fromLegacy,
    content: toPageContent(portfolio),
  };
}

export type SaveResult =
  | { ok: true; rev: number; page: Page }
  | { ok: false; status: 400 | 404 | 409; error: string };

export async function saveDraft(
  userId: string,
  input: unknown,
  baseRev: number
): Promise<SaveResult> {
  const parsed = PageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, status: 400, error: formatZodError(parsed.error) };
  }
  const page = sanitizePage(parsed.data);
  const portfolio = await getOrCreatePortfolio(userId);

  // Optimistic concurrency: only write if nobody saved since the client loaded.
  const res = await prisma.portfolio.updateMany({
    where: { id: portfolio.id, pageDraftRev: baseRev },
    data: { pageDraft: toJson(page), pageDraftRev: { increment: 1 } },
  });
  if (res.count === 0) {
    return {
      ok: false,
      status: 409,
      error: "This page was changed elsewhere (another tab?). Reload to continue.",
    };
  }
  return { ok: true, rev: baseRev + 1, page };
}

async function pruneVersions(portfolioId: string) {
  const old = await prisma.pageVersion.findMany({
    where: { portfolioId },
    orderBy: { createdAt: "desc" },
    skip: MAX_VERSIONS,
    select: { id: true },
  });
  if (old.length > 0) {
    await prisma.pageVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
  }
}

export async function publishDraft(userId: string): Promise<
  { ok: true } | { ok: false; status: 400 | 404; error: string }
> {
  const portfolio = await prisma.portfolio.findUnique({ where: { userId } });
  if (!portfolio) return { ok: false, status: 404, error: "Portfolio not found" };
  const draft = readStoredPage(portfolio.pageDraft);
  if (!draft) return { ok: false, status: 400, error: "Nothing to publish yet. Save a draft first." };

  const page = sanitizePage(draft);
  await prisma.$transaction([
    prisma.portfolio.update({
      where: { id: portfolio.id },
      data: { pagePublished: toJson(page), isPublished: true },
    }),
    prisma.pageVersion.create({
      data: { portfolioId: portfolio.id, data: toJson(page), source: "publish" },
    }),
  ]);
  await pruneVersions(portfolio.id);
  return { ok: true };
}

export async function listVersions(userId: string) {
  const portfolio = await prisma.portfolio.findUnique({ where: { userId }, select: { id: true } });
  if (!portfolio) return [];
  return prisma.pageVersion.findMany({
    where: { portfolioId: portfolio.id },
    orderBy: { createdAt: "desc" },
    take: MAX_VERSIONS,
    select: { id: true, source: true, label: true, createdAt: true },
  });
}

export async function restoreVersion(userId: string, versionId: string): Promise<
  { ok: true; page: Page; rev: number } | { ok: false; status: 404 | 400; error: string }
> {
  const portfolio = await prisma.portfolio.findUnique({ where: { userId } });
  if (!portfolio) return { ok: false, status: 404, error: "Portfolio not found" };
  // Scope by portfolio so users can never read someone else's version.
  const version = await prisma.pageVersion.findFirst({
    where: { id: versionId, portfolioId: portfolio.id },
  });
  if (!version) return { ok: false, status: 404, error: "Version not found" };
  const page = readStoredPage(version.data);
  if (!page) return { ok: false, status: 400, error: "This version can no longer be loaded." };

  const updated = await prisma.portfolio.update({
    where: { id: portfolio.id },
    data: { pageDraft: toJson(page), pageDraftRev: { increment: 1 } },
    select: { pageDraftRev: true },
  });
  return { ok: true, page, rev: updated.pageDraftRev };
}
