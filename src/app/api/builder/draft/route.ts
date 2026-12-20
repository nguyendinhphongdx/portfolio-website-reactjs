import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { saveDraft } from "@/lib/builder/server";

export const runtime = "nodejs";

const Body = z.object({
  page: z.unknown(),
  baseRev: z.number().int().min(0),
});

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const result = await saveDraft(session.user.id, body.data.page, body.data.baseRev);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ rev: result.rev, page: result.page });
  } catch (error) {
    console.error("Save draft error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
  }
}
