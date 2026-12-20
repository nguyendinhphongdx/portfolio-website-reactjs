import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { UploadError, uploadUserFile } from "@/lib/services/files";

export async function POST(req: NextRequest) {
  try {
    // Parse formData FIRST before auth() to avoid body consumption issue
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const type = formData.get("type") as string | null; // "avatar", "cv" or "logo"

    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (type !== "avatar" && type !== "cv" && type !== "logo") {
      return NextResponse.json({ error: "Invalid upload type" }, { status: 400 });
    }

    const result = await uploadUserFile(session.user.id, type, {
      mime: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Failed to upload file" }, { status: 500 });
  }
}
