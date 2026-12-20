import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { createToken, listTokens, revokeToken } from "@/lib/api-token";
import { rateLimit } from "@/lib/rate-limit";

// Managing tokens requires the real web session; a token can never mint or revoke tokens.

const createSchema = z.object({
  name: z.string().trim().min(1, "Give the token a name").max(60),
  scope: z.enum(["read", "write"]),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await listTokens(session.user.id));
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const limit = rateLimit(`token-create:${session.user.id}`, 10, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ error: "Too many tokens created. Try later." }, { status: 429 });

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  try {
    // The raw token is returned exactly once and cannot be retrieved again.
    const created = await createToken(session.user.id, parsed.data);
    return NextResponse.json(created, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const ok = await revokeToken(session.user.id, id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
