import type { Page, Section } from "./schema";

export interface Preset {
  id: string;
  name: string;
  description: string;
  page: Page;
}

function sec<T extends Section["type"]>(
  type: T,
  variant: string,
  props: Record<string, unknown> = {}
): Section {
  return { id: type, type, variant, visible: true, props } as unknown as Section;
}

const standardSections = (v: {
  hero: string;
  about: string;
  skills: string;
  projects: string;
  experience: string;
  contact: string;
}): Section[] => [
  sec("hero", v.hero, { ctaLabel: "Get in touch", ctaHref: "#contact" }),
  sec("about", v.about),
  sec("skills", v.skills),
  sec("projects", v.projects),
  sec("experience", v.experience),
  sec("education", "list"),
  { ...sec("contact", v.contact), id: "contact" },
];

export const PRESETS: Preset[] = [
  {
    id: "clean",
    name: "Clean",
    description: "Light, airy, sans-serif. Safe default.",
    page: {
      version: 1,
      theme: {
        primary: "#2563eb",
        accent: "#7c3aed",
        background: "#ffffff",
        foreground: "#0f172a",
        fontHeading: "sans",
        fontBody: "sans",
        radius: "md",
        spacing: "normal",
      },
      sections: standardSections({
        hero: "split",
        about: "simple",
        skills: "chips",
        projects: "grid",
        experience: "timeline",
        contact: "simple",
      }),
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Dark, high contrast, rounded cards.",
    page: {
      version: 1,
      theme: {
        primary: "#22d3ee",
        accent: "#a78bfa",
        background: "#0b1020",
        foreground: "#e5e7eb",
        fontHeading: "sans",
        fontBody: "sans",
        radius: "lg",
        spacing: "normal",
      },
      sections: standardSections({
        hero: "centered",
        about: "card",
        skills: "bars",
        projects: "grid",
        experience: "cards",
        contact: "card",
      }),
    },
  },
  {
    id: "editorial",
    name: "Editorial",
    description: "Warm paper tones with serif headings.",
    page: {
      version: 1,
      theme: {
        primary: "#b45309",
        accent: "#9f1239",
        background: "#fbf7f0",
        foreground: "#1c1917",
        fontHeading: "display",
        fontBody: "serif",
        radius: "sm",
        spacing: "relaxed",
      },
      sections: standardSections({
        hero: "centered",
        about: "simple",
        skills: "chips",
        projects: "list",
        experience: "timeline",
        contact: "simple",
      }),
    },
  },
  {
    id: "terminal",
    name: "Terminal",
    description: "Monospace, sharp corners, developer feel.",
    page: {
      version: 1,
      theme: {
        primary: "#22c55e",
        accent: "#eab308",
        background: "#0a0a0a",
        foreground: "#d4d4d8",
        fontHeading: "mono",
        fontBody: "mono",
        radius: "none",
        spacing: "compact",
      },
      sections: standardSections({
        hero: "split",
        about: "simple",
        skills: "bars",
        projects: "list",
        experience: "cards",
        contact: "simple",
      }),
    },
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

export const DEFAULT_PAGE: Page = PRESETS[0].page;
