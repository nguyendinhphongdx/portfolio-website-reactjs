// Google tag IDs: G-XXXX (GA4), GT-XXXX, AW-XXXX, UA-12345-1 (legacy).
const GA_ID_PATTERN = /^(G|GT|AW)-[A-Z0-9]{4,20}$|^UA-\d{4,12}-\d{1,3}$/i;

export function isValidGoogleAnalyticsId(value: string): boolean {
  return GA_ID_PATTERN.test(value);
}

/** Returns the trimmed ID if valid, otherwise null. Use before putting it in HTML/JS. */
export function sanitizeGoogleAnalyticsId(
  value: string | null | undefined
): string | null {
  const trimmed = value?.trim();
  return trimmed && isValidGoogleAnalyticsId(trimmed) ? trimmed : null;
}

/**
 * Serialize data for an inline <script type="application/ld+json"> block.
 * JSON.stringify does not escape "<", so "</script>" in user content would
 * close the tag early. U+2028/2029 are escaped for older JS parsers.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
