import { NextRequest, NextResponse } from "next/server";
import { EventEncoder } from "@ag-ui/encoder";
import { EventType } from "@ag-ui/core";
import { z } from "zod";
import { runBridge } from "@/lib/builder/spike/agui-bridge";

// SPIKE ONLY: development-only endpoint, no DB, no secrets. Remove or replace
// with an authenticated, ownership-checked route before shipping.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const InputSchema = z.object({
  threadId: z.string(),
  runId: z.string(),
  messages: z.array(
    z.object({ id: z.string(), role: z.string(), content: z.unknown().optional() })
  ),
  state: z.unknown().optional(),
});

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = InputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid RunAgentInput" }, { status: 400 });
  }

  const encoder = new EventEncoder({ accept: req.headers.get("accept") ?? undefined });
  const text = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runBridge({ ...parsed.data, state: parsed.data.state })) {
          if (req.signal.aborted) break;
          controller.enqueue(text.encode(encoder.encodeSSE(event)));
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown error";
        controller.enqueue(
          text.encode(
            encoder.encodeSSE({ type: EventType.RUN_ERROR, message } as never)
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
