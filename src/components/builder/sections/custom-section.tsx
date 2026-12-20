import { Shell } from "./shared";

/**
 * Renders AI/user HTML + CSS in a sandboxed iframe:
 *  - sandbox without allow-scripts / allow-same-origin => no JavaScript, no
 *    access to our cookies, storage or DOM, even if the HTML was malicious;
 *  - a CSP meta tag blocks scripts, forms, frames, fonts and remote CSS.
 * Height is explicit because an iframe without scripts cannot size itself.
 */

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'";

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

export function buildSrcDoc(html: string, css: string, theme: { fg: string; bg: string }): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${escapeAttr(CSP)}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;background:${theme.bg};color:${theme.fg};font-family:system-ui,sans-serif}*{box-sizing:border-box}img{max-width:100%}</style><style>${css.replace(/<\/?style/gi, "")}</style></head><body>${html}</body></html>`;
}

export function CustomSection({
  id,
  html,
  css,
  height,
  theme,
  empty,
}: {
  id: string;
  html?: string;
  css?: string;
  height?: number;
  theme: { fg: string; bg: string };
  empty: boolean;
}) {
  if (!html) return empty ? <Shell id={id}><p className="text-sm" style={{ color: "var(--pb-soft)" }}>Empty custom block. Ask the AI to design it.</p></Shell> : null;
  return (
    <section id={id} data-section-id={id} style={{ paddingBlock: "calc(var(--pb-space) / 3)" }}>
      <iframe
        title="Custom block"
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        loading="lazy"
        srcDoc={buildSrcDoc(html, css ?? "", theme)}
        style={{ width: "100%", height: height ?? 400, border: 0, display: "block" }}
      />
    </section>
  );
}
