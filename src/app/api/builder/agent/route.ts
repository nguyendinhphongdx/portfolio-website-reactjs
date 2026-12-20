import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { getLanguageModel } from "@/lib/llm/providers";
import { rateLimit } from "@/lib/rate-limit";
import { toPageContent } from "@/lib/builder/server";
import { runBuilderAgent } from "@/lib/builder/agent/run";
import { failedRun, sseResponse } from "@/lib/builder/agent/sse";
import type { LLMProvider } from "@/types/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Room for up to 3 resized screenshots (base64) plus the page and chat history.
const MAX_BODY_BYTES = 12 * 1024 * 1024;
const RUNS_PER_WINDOW = 20;
const WINDOW_MS = 10 * 60 * 1000;

const Body = z.object({
  threadId: z.string().max(100),
  runId: z.string().max(100),
  messages: z
    .array(z.object({ id: z.string(), role: z.string(), content: z.unknown().optional() }))
    .max(200),
  state: z.unknown().optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request too large" }, { status: 413 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const input = parsed.data;
  const fail = (message: string) =>
    sseResponse(failedRun(input.threadId, input.runId, message));

  const limit = rateLimit(`builder-agent:${userId}`, RUNS_PER_WINDOW, WINDOW_MS);
  if (!limit.ok) {
    return fail(`You're sending requests too quickly. Try again in ${limit.retryAfterSec}s.`);
  }

  const [config, portfolio] = await Promise.all([
    prisma.lLMConfig.findFirst({ where: { userId, isDefault: true } }),
    prisma.portfolio.findUnique({ where: { userId } }),
  ]);
  if (!config) {
    return fail("No AI provider is set up yet. Add one in Settings → LLM Config.");
  }

  let model;
  try {
    // The key is decrypted only here, on the server, and never sent anywhere but the provider.
    model = getLanguageModel(config.provider as LLMProvider, decryptSecret(config.apiKey), config.model);
  } catch {
    return fail("Could not use your saved API key. Please enter it again in Settings → LLM Config.");
  }

  const content = portfolio
    ? toPageContent(portfolio)
    : { fullName: null, title: null, tagline: null, bio: null, avatar: null, email: null, phone: null, location: null, socialLinks: null, skills: null, experience: null, education: null, projects: null };

  return sseResponse(
    runBuilderAgent({ input, model, content, signal: req.signal }),
    req.signal
  );
}
