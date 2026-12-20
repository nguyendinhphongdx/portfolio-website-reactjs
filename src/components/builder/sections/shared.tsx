import type { CSSProperties, ReactNode } from "react";

export type RenderMode = "public" | "preview";

export function Shell({
  id,
  children,
  className = "",
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      data-section-id={id}
      className={`px-5 sm:px-8 ${className}`}
      style={{ paddingBlock: "var(--pb-space)" }}
    >
      <div className="mx-auto w-full max-w-5xl">{children}</div>
    </section>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <h2
      className="mb-8 text-3xl font-bold tracking-tight sm:text-4xl"
      style={{ fontFamily: "var(--pb-font-heading)", color: "var(--pb-fg)" }}
    >
      {children}
    </h2>
  );
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <p
      className="border border-dashed p-6 text-sm"
      style={{
        borderColor: "var(--pb-border)",
        color: "var(--pb-soft)",
        borderRadius: "var(--pb-radius)",
      }}
    >
      {children}
    </p>
  );
}

export const cardStyle: CSSProperties = {
  background: "var(--pb-card)",
  border: "1px solid var(--pb-border)",
  borderRadius: "var(--pb-radius)",
};

export function Chip({ children }: { children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center px-3 py-1 text-sm"
      style={{
        border: "1px solid var(--pb-border)",
        background: "var(--pb-card)",
        borderRadius: "calc(var(--pb-radius) * 0.7)",
      }}
    >
      {children}
    </span>
  );
}

export function formatRange(
  start?: string,
  end?: string,
  current?: boolean
): string {
  const to = current ? "Present" : end;
  if (start && to) return `${start} – ${to}`;
  return start || to || "";
}

export const LEVEL_PERCENT = {
  beginner: 25,
  intermediate: 50,
  advanced: 75,
  expert: 95,
} as const;
