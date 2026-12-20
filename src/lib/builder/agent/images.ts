/**
 * Image attachments in the chat. The browser resizes them first; the server never trusts that
 * and re-checks type, size and file signature before anything reaches the model provider.
 */

export const MAX_IMAGES = 3;
export const MAX_IMAGE_BYTES = 2_500_000; // decoded; keeps the request under serverless body limits
const MAX_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8;

export type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export interface ChatImage {
  mime: ImageMime;
  bytes: Uint8Array;
}

function sniff(b: Uint8Array): ImageMime | null {
  if (b.length > 12) {
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
    if (
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
    ) {
      return "image/webp";
    }
  }
  return null;
}

export interface ParsedUserContent {
  text: string;
  images: ChatImage[];
  /** Human-readable reasons for attachments that were refused. */
  rejected: string[];
}

/** Read a user message's content: a plain string, or AG-UI parts (text + image with base64 data). */
export function parseUserContent(content: unknown, maxChars = 4000): ParsedUserContent {
  if (typeof content === "string") return { text: content.slice(0, maxChars), images: [], rejected: [] };
  const out: ParsedUserContent = { text: "", images: [], rejected: [] };
  if (!Array.isArray(content)) return out;

  const texts: string[] = [];
  for (const part of content as Record<string, unknown>[]) {
    if (!part || typeof part !== "object") continue;
    if (part.type === "text" && typeof part.text === "string") {
      texts.push(part.text);
    } else if (part.type === "image") {
      if (out.images.length >= MAX_IMAGES) {
        out.rejected.push(`At most ${MAX_IMAGES} images per message.`);
        continue;
      }
      const src = part.source as Record<string, unknown> | undefined;
      if (!src || src.type !== "data" || typeof src.value !== "string") {
        out.rejected.push("Only uploaded images are supported (no links).");
        continue;
      }
      if (src.value.length > MAX_BASE64_CHARS) {
        out.rejected.push("An image is too large.");
        continue;
      }
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(Buffer.from(src.value, "base64"));
      } catch {
        out.rejected.push("An image could not be read.");
        continue;
      }
      const detected = sniff(bytes);
      if (!detected || bytes.length > MAX_IMAGE_BYTES) {
        out.rejected.push(
          bytes.length > MAX_IMAGE_BYTES ? "An image is too large." : "Only PNG, JPEG, WebP or GIF images are supported."
        );
        continue;
      }
      // Trust the bytes, not the claimed type.
      out.images.push({ mime: detected, bytes });
    }
  }
  out.text = texts.join("\n").slice(0, maxChars);
  return out;
}
