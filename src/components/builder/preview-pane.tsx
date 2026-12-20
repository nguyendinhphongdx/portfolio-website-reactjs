"use client";

import { useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { isFromPreview, type ToPreview } from "./protocol";
import { useBuilderStore, type Device } from "./store";

const WIDTH: Record<Device, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

export function PreviewPane({ previewUrl = "/builder/preview" }: { previewUrl?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const raf = useRef<number | null>(null);
  const device = useBuilderStore((s) => s.device);

  const post = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (!win || !ready.current) return;
    const s = useBuilderStore.getState();
    const msg: ToPreview = {
      type: "pb:state",
      page: s.page,
      content: s.content,
      selectedId: s.selectedId,
      selectedBlockId: s.selectedBlockId,
      highlightId: s.highlightId,
    };
    win.postMessage(msg, window.location.origin);
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (!isFromPreview(e.data)) return;
      if (e.data.type === "pb:ready") {
        ready.current = true;
        post();
      } else if (!useBuilderStore.getState().locked) {
        if (e.data.blockId) useBuilderStore.getState().selectBlock(e.data.blockId, e.data.id);
        else useBuilderStore.getState().select(e.data.id);
      }
    };
    window.addEventListener("message", onMessage);

    // Coalesce bursts of changes (typing, agent steps) into one message per frame.
    const unsub = useBuilderStore.subscribe((s, prev) => {
      if (
        s.page === prev.page &&
        s.selectedId === prev.selectedId &&
        s.selectedBlockId === prev.selectedBlockId &&
        s.highlightId === prev.highlightId &&
        s.content === prev.content
      ) {
        return;
      }
      if (raf.current !== null) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = null;
        post();
      });
    });
    return () => {
      window.removeEventListener("message", onMessage);
      unsub();
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [post]);

  return (
    <div className="flex h-full min-h-0 justify-center overflow-hidden bg-muted/40 p-0 sm:p-4">
      <iframe
        ref={frame}
        title="Portfolio preview"
        src={previewUrl}
        className={cn(
          "h-full border-0 bg-white shadow-lg transition-[width] duration-200 ease-out",
          device !== "desktop" && "rounded-xl"
        )}
        style={{ width: WIDTH[device], maxWidth: "100%" }}
      />
    </div>
  );
}
