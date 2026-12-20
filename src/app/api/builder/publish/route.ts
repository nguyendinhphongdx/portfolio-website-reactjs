import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishDraft } from "@/lib/builder/server";

export const runtime = "nodejs";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await publishDraft(session.user.id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { username: true },
    });
    if (user?.username) revalidatePath(`/${user.username}`);
    return NextResponse.json({ ok: true, username: user?.username ?? null });
  } catch (error) {
    console.error("Publish error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Failed to publish" }, { status: 500 });
  }
}
