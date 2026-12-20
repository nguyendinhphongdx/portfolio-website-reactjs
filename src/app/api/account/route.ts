import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { accountPatchSchema, getAccount, updateAccount } from "@/lib/services/account";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const account = await getAccount(session.user.id);
  return account ? NextResponse.json(account) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = accountPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  if (Object.keys(parsed.data).length === 0) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  try {
    const res = await updateAccount(session.user.id, parsed.data);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    // The public page lives at /<username>; refresh both the old and the new address.
    if (res.previousUsername) revalidatePath(`/${res.previousUsername}`);
    if (res.username) revalidatePath(`/${res.username}`);
    return NextResponse.json({ ok: true, username: res.username });
  } catch (e) {
    console.error("Account update error:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Failed to update account" }, { status: 500 });
  }
}
