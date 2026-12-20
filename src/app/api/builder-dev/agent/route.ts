import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runBuilderAgent } from "@/lib/builder/agent/run";
import { sseResponse } from "@/lib/builder/agent/sse";
import { devPlanner, scriptedModel } from "@/lib/builder/agent/testing";
import type { PageContent } from "@/lib/builder/schema";
import { SAMPLE_CONTENT } from "@/lib/builder/sample-content";

// DEV ONLY: exercises the real graph/tools/AG-UI stream with a scripted model, no API key,
// no database and no auth. Returns 404 in production builds.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  threadId: z.string(),
  runId: z.string(),
  messages: z.array(z.object({ id: z.string(), role: z.string(), content: z.unknown().optional() })),
  state: z.unknown().optional(),
});

function lastUserText(prompt: unknown): string {
  const list = Array.isArray(prompt) ? prompt : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i] as { role?: string; content?: unknown };
    if (m.role === "user") {
      const parts = Array.isArray(m.content) ? m.content : [];
      const first = parts[0] as { text?: string } | undefined;
      // Ignore the graph's retry nudge; look at the real user message.
      if (first?.text && !first.text.startsWith("The result was not acceptable")) return first.text;
    }
  }
  return "";
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  // Count tool-result rounds to know when to stop calling tools and just answer.
  const model = scriptedModel(
    (_i, prompt) => {
      const rounds = (Array.isArray(prompt) ? prompt : []).filter((m) => (m as { role?: string }).role === "tool").length;
      const tools = (Array.isArray(prompt) ? prompt : []).filter((m) => (m as { role?: string }).role === "tool");
      const last = JSON.stringify(tools.at(-1) ?? "");
      return devPlanner(lastUserText(prompt), rounds, last);
    },
    [
      {
        html: '<div class="aurora"><h1>Hello, I am Ada</h1><p>Building things that think.</p></div>',
        css: ".aurora{height:100%;display:grid;place-content:center;text-align:center;color:#fff;background:linear-gradient(120deg,#0ea5e9,#8b5cf6,#ec4899);background-size:300% 300%;animation:m 8s ease infinite;min-height:280px}@keyframes m{0%{background-position:0 50%}50%{background-position:100% 50%}100%{background-position:0 50%}}h1{margin:0;font-size:2.5rem}",
        height: 280,
      },
    ]
  );

  return sseResponse(
    runBuilderAgent({
      input: parsed.data,
      model,
      content: SAMPLE_CONTENT as PageContent,
      signal: req.signal,
    }),
    req.signal
  );
}
