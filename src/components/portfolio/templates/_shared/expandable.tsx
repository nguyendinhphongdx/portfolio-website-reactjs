"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface ExpandableProps {
  children: ReactNode;
  /** Collapsed height in px. Content shorter than this is shown in full with no button. */
  collapsedHeight?: number;
  accentColor?: string;
  className?: string;
}

/**
 * Shows the first few lines of its content with a fade and a "Show more" button.
 * The button only appears when the content really overflows, so short cards stay clean.
 */
export function Expandable({ children, collapsedHeight = 96, accentColor, className }: ExpandableProps) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [fullHeight, setFullHeight] = useState<number>();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      setOverflows(el.scrollHeight > collapsedHeight + 8);
      setFullHeight(el.scrollHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsedHeight, children]);

  const collapsed = overflows && !open;

  return (
    <div className={className}>
      <div
        id={id}
        ref={ref}
        className="relative overflow-hidden transition-[max-height] duration-300 ease-out"
        style={{
          maxHeight: collapsed ? collapsedHeight : open ? fullHeight : undefined,
          // Fade the last lines out with a mask; the cards are translucent so a solid overlay would show.
          ...(collapsed && {
            maskImage: "linear-gradient(to bottom, #000 55%, transparent)",
            WebkitMaskImage: "linear-gradient(to bottom, #000 55%, transparent)",
          }),
        }}
      >
        {children}
      </div>
      {overflows && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="mt-2 text-xs font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ color: accentColor }}
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
