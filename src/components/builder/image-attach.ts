/** Browser-side preparation of chat images: downscale + re-encode so uploads stay small. */

export const MAX_ATTACHMENTS = 3;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_EDGE = 1280;
const ACCEPT = /^image\/(png|jpe?g|webp|gif)$/i;

export interface Attachment {
  id: string;
  /** data: URL for the thumbnail */
  preview: string;
  /** base64 of the JPEG sent to the server */
  base64: string;
  mimeType: "image/jpeg";
}

export class AttachError extends Error {}

export function isAcceptableImage(file: File): boolean {
  return ACCEPT.test(file.type);
}

export async function prepareImage(file: File): Promise<Attachment> {
  if (!isAcceptableImage(file)) throw new AttachError("Only PNG, JPEG, WebP or GIF images are supported.");
  if (file.size > MAX_INPUT_BYTES) throw new AttachError("That image is too large (max 15MB).");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AttachError("That image could not be read.");
  }
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new AttachError("Your browser cannot process images.");
    // JPEG has no alpha: flatten transparent PNGs onto white instead of black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const preview = canvas.toDataURL("image/jpeg", 0.82);
    const base64 = preview.slice(preview.indexOf(",") + 1);
    return { id: crypto.randomUUID(), preview, base64, mimeType: "image/jpeg" };
  } finally {
    bitmap.close();
  }
}
