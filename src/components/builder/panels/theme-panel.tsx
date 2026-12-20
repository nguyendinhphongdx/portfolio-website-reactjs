"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { applyPreset, setTheme, themeWarnings } from "@/lib/builder/ops";
import { PRESETS } from "@/lib/builder/presets";
import {
  FONT_IDS,
  HEX_COLOR,
  RADII,
  SPACINGS,
  type Theme,
} from "@/lib/builder/schema";
import { useBuilderStore } from "../store";

type ColorKey = "primary" | "accent" | "background" | "foreground";

function ColorField({
  label,
  field,
  value,
  onChange,
}: {
  label: string;
  field: ColorKey;
  value: string;
  onChange: (v: string) => void;
}) {
  // Keep what the user is typing; only commit when it is a complete #RRGGBB.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const invalid = !HEX_COLOR.test(shown);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`color-${field}`}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
        />
        <Input
          id={`color-${field}`}
          value={shown}
          maxLength={7}
          aria-invalid={invalid}
          className="font-mono"
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            if (HEX_COLOR.test(v)) {
              setDraft(null);
              onChange(v.toLowerCase());
            } else {
              setDraft(v);
            }
          }}
        />
      </div>
    </div>
  );
}

const LABELS = {
  fontHeading: "Heading font",
  fontBody: "Body font",
  radius: "Corner radius",
  spacing: "Spacing",
} as const;

export function ThemePanel() {
  const page = useBuilderStore((s) => s.page);
  const apply = useBuilderStore((s) => s.apply);
  const theme = page.theme;

  const update = (patch: Partial<Theme>, key: string) => {
    const r = setTheme(page, patch);
    if (r.ok) apply(r.page, { key: `theme.${key}` });
    else toast.error(r.error);
  };
  const warnings = themeWarnings(theme);

  const select = (
    field: "fontHeading" | "fontBody" | "radius" | "spacing",
    options: readonly string[]
  ) => (
    <div className="space-y-1.5">
      <Label>{LABELS[field]}</Label>
      <Select value={theme[field]} onValueChange={(v) => update({ [field]: v } as Partial<Theme>, field)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-semibold">Presets</h3>
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                const r = applyPreset(page, p.id);
                if (r.ok) {
                  apply(r.page);
                  toast.success(`Applied “${p.name}”`, {
                    description: "Your content is kept. Press Ctrl/⌘+Z to undo.",
                  });
                } else toast.error(r.error);
              }}
              className="rounded-lg border p-2 text-left transition-colors hover:border-primary"
            >
              <div className="mb-2 flex h-8 overflow-hidden rounded" style={{ background: p.page.theme.background }}>
                <span className="w-1/3" style={{ background: p.page.theme.primary }} />
                <span className="w-1/6" style={{ background: p.page.theme.accent }} />
                <span className="flex flex-1 items-center justify-end pr-2 text-xs font-semibold" style={{ color: p.page.theme.foreground }}>
                  Aa
                </span>
              </div>
              <span className="block text-sm font-medium">{p.name}</span>
              <span className="block text-xs text-muted-foreground">{p.description}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Applying a preset replaces the theme and the standard sections; custom blocks are kept.
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">Colors</h3>
        <div className="grid grid-cols-2 gap-3">
          <ColorField label="Primary" field="primary" value={theme.primary} onChange={(v) => update({ primary: v }, "primary")} />
          <ColorField label="Accent" field="accent" value={theme.accent} onChange={(v) => update({ accent: v }, "accent")} />
          <ColorField label="Background" field="background" value={theme.background} onChange={(v) => update({ background: v }, "background")} />
          <ColorField label="Text" field="foreground" value={theme.foreground} onChange={(v) => update({ foreground: v }, "foreground")} />
        </div>
        {warnings.map((w) => (
          <p key={w} className="flex items-start gap-2 rounded-md bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {w}
          </p>
        ))}
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">Style</h3>
        <div className="grid grid-cols-2 gap-3">
          {select("fontHeading", FONT_IDS)}
          {select("fontBody", FONT_IDS)}
          {select("radius", RADII)}
          {select("spacing", SPACINGS)}
        </div>
      </section>

    </div>
  );
}
