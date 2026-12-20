import { PageSchema, type Page, type PageContent } from "@/lib/builder/schema";

/** postMessage protocol between the builder and its preview iframe (same origin only). */

export type ToPreview = {
  type: "pb:state";
  page: Page;
  content: PageContent;
  selectedId: string | null;
  selectedBlockId?: string | null;
  highlightId: string | null;
};

export type FromPreview =
  | { type: "pb:ready" }
  | { type: "pb:select"; id: string; blockId?: string };

export function isToPreview(data: unknown): data is ToPreview {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  // Re-validate: the preview must never trust a message shape blindly.
  return d.type === "pb:state" && PageSchema.safeParse(d.page).success && typeof d.content === "object";
}

export function isFromPreview(data: unknown): data is FromPreview {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return d.type === "pb:ready" || (d.type === "pb:select" && typeof d.id === "string" && (d.blockId === undefined || typeof d.blockId === "string"));
}
