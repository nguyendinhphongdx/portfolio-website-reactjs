import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { passwordSchema, setPassword } from "@/lib/services/account";

const Body = z.object({
  currentPassword: z.string().max(200).optional(),
  newPassword: passwordSchema,
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;

  // Slow down guessing of the current password from a hijacked session.
  const limit = rateLimit(`password:${userId}`, 8, 15 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json({ error: `Too many attempts. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.` }, { status: 429 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });

  try {
    const res = await setPassword(userId, parsed.data);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ ok: true, hadPassword: res.hadPassword });
  } catch (e) {
    console.error("Password update error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Failed to update password" }, { status: 500 });
  }
}
