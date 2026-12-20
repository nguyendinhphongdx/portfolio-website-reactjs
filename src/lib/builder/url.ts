/**
 * Only let through links that cannot execute code. Anything else (javascript:,
 * data:, vbscript:, ...) becomes undefined so callers can drop the href.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const value = url.trim();
  if (!value) return undefined;
  if (value.startsWith("#") || value.startsWith("/")) {
    return value.startsWith("//") ? undefined : value;
  }
  // Strip control chars/whitespace browsers ignore inside the scheme ("java\tscript:").
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (/^(https?:|mailto:|tel:)/i.test(compact)) return value;
  // Bare domain like "example.com/foo": assume https.
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/|$)/i.test(compact) && !/^[a-z][a-z0-9+.-]*:/i.test(compact)) {
    return `https://${value}`;
  }
  return undefined;
}

/** Image sources: https or data:image only. */
export function safeImageSrc(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const value = url.trim();
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (/^https:/i.test(compact) || /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(compact)) {
    return value;
  }
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return undefined;
}
