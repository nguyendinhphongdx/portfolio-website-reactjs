"use client";

import { useEffect, useState } from "react";
import { PageRenderer } from "./page-renderer";
import { isToPreview, type FromPreview, type ToPreview } from "./protocol";

/** Runs inside the preview iframe: renders whatever page the parent sends. */
export function PreviewShell() {
  const [state, setState] = useState<ToPreview | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      if (isToPreview(e.data)) setState(e.data);
    };
    window.addEventListener("message", onMessage);

    // Clicking a section selects it in the builder; links must not navigate away.
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest("a")) e.preventDefault();
      const id = target?.closest("[data-pb-wrap]")?.getAttribute("data-pb-wrap");
      if (id) {
        const blockId = target?.closest("[data-pb-block]")?.getAttribute("data-pb-block") ?? undefined;
        const msg: FromPreview = { type: "pb:select", id, blockId };
        window.parent.postMessage(msg, window.location.origin);
      }
    };
    document.addEventListener("click", onClick, true);

    const ready: FromPreview = { type: "pb:ready" };
    window.parent.postMessage(ready, window.location.origin);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // Scroll to a section when the builder highlights it.
  useEffect(() => {
    if (!state?.highlightId) return;
    document
      .querySelector(`[data-pb-wrap="${CSS.escape(state.highlightId)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state?.highlightId]);

  if (!state) {
    return <div className="p-8 text-sm text-neutral-500">Loading preview…</div>;
  }
  return (
    <>
      {/* Nested custom-block frames would swallow clicks; let the wrapper take them. */}
      <style>{`iframe{pointer-events:none}${
        state.selectedBlockId
          ? `[data-pb-block="${CSS.escape(state.selectedBlockId)}"]{outline:2px solid ${state.page.theme.accent};outline-offset:2px}`
          : ""
      }`}</style>
      <PageRenderer
        page={state.page}
        content={state.content}
        mode="preview"
        selectedId={state.selectedId}
        highlightId={state.highlightId}
      />
    </>
  );
}
