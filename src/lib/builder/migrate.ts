import { HEX_COLOR, type Page, type Section } from "./schema";
import { DEFAULT_PAGE, PRESETS } from "./presets";
import { readableOn } from "./color";

/**
 * Build a first Page for a user who has only the legacy template fields.
 * Content is not copied: sections read it from the portfolio record at render time.
 */

type Legacy = {
  template?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  darkMode?: boolean | null;
  fontFamily?: string | null;
  showSkills?: boolean | null;
  showExperience?: boolean | null;
  showProjects?: boolean | null;
  showEducation?: boolean | null;
};

const TEMPLATE_TO_PRESET: Record<string, string> = {
  minimal: "clean",
  modern: "midnight",
  glassmorphism: "midnight",
  neubrutalism: "terminal",
  bento: "clean",
};

export function pageFromLegacy(legacy: Legacy): Page {
  const preset =
    PRESETS.find((p) => p.id === TEMPLATE_TO_PRESET[legacy.template ?? ""]) ?? PRESETS[0];

  const theme = { ...preset.page.theme };
  if (legacy.primaryColor && HEX_COLOR.test(legacy.primaryColor)) {
    theme.primary = legacy.primaryColor;
  }
  if (legacy.accentColor && HEX_COLOR.test(legacy.accentColor)) {
    theme.accent = legacy.accentColor;
  }
  if (legacy.darkMode === true && readableOn(theme.background) === "#000000") {
    // light preset but the user had dark mode on
    theme.background = "#0b1020";
    theme.foreground = "#e5e7eb";
  }
  if (legacy.darkMode === false && readableOn(theme.background) === "#ffffff") {
    theme.background = "#ffffff";
    theme.foreground = "#0f172a";
  }

  const hidden = new Set<string>();
  if (legacy.showSkills === false) hidden.add("skills");
  if (legacy.showExperience === false) hidden.add("experience");
  if (legacy.showProjects === false) hidden.add("projects");
  if (legacy.showEducation === false) hidden.add("education");

  const sections: Section[] = (preset.page.sections ?? DEFAULT_PAGE.sections).map((s) => ({
    ...s,
    visible: !hidden.has(s.type),
  }));

  return { version: 1, theme, sections };
}
