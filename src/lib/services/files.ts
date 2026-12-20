import { supabaseAdmin, STORAGE_BUCKET, getPublicUrl } from "@/lib/supabase";

export type UploadKind = "avatar" | "cv" | "logo";

/** Kinds where each upload is kept (a user has one logo per company); others replace the previous file. */
const KEEP_MANY: UploadKind[] = ["logo"];

const ALLOWED: Record<UploadKind, { types: string[]; max: number; message: string }> = {
  avatar: {
    types: ["image/jpeg", "image/png", "image/gif", "image/webp"],
    max: 5 * 1024 * 1024,
    message: "Invalid file type. Please upload an image (JPEG, PNG, GIF, or WebP)",
  },
  logo: {
    types: ["image/jpeg", "image/png", "image/webp"],
    max: 1024 * 1024,
    message: "Invalid file type. Please upload a PNG, JPG or WebP logo",
  },
  cv: {
    types: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    max: 10 * 1024 * 1024,
    message: "Invalid file type. Please upload a PDF or Word document",
  },
};

const EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};

export class UploadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const maxUploadBytes = (kind: UploadKind) => ALLOWED[kind].max;

/** Validate and store a user's avatar or CV; replaces the previous file of that kind. */
export async function uploadUserFile(
  userId: string,
  kind: UploadKind,
  file: { mime: string; bytes: Buffer }
): Promise<{ url: string; filename: string; type: UploadKind }> {
  const rule = ALLOWED[kind];
  if (!rule.types.includes(file.mime)) throw new UploadError(rule.message);
  if (file.bytes.length > rule.max) {
    throw new UploadError(`File too large. Maximum size is ${rule.max / 1024 / 1024}MB`);
  }

  const filename = `${kind}-${Date.now()}${KEEP_MANY.includes(kind) ? `-${Math.random().toString(36).slice(2, 6)}` : ""}${EXT[file.mime] ?? ""}`;
  const dir = `${userId}/${kind}`;
  const storagePath = `${dir}/${filename}`;

  const { data: existing } = KEEP_MANY.includes(kind)
    ? { data: null }
    : await supabaseAdmin.storage.from(STORAGE_BUCKET).list(dir);
  if (existing?.length) {
    await supabaseAdmin.storage.from(STORAGE_BUCKET).remove(existing.map((f) => `${dir}/${f.name}`));
  }

  const { error } = await supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, file.bytes, { contentType: file.mime, upsert: true });
  if (error) {
    console.error("Supabase upload error:", error.message);
    throw new UploadError("Failed to upload file to storage", 500);
  }
  return { url: getPublicUrl(storagePath), filename, type: kind };
}
