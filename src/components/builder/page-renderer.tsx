"use client";

import { Component, memo, type CSSProperties, type ReactNode } from "react";
import { readableOn } from "@/lib/builder/color";
import {
  FONT_STACKS,
  RADIUS_PX,
  SPACING_PX,
  type Page,
  type PageContent,
  type Section,
} from "@/lib/builder/schema";
import { LayoutSection } from "./sections/layout-section";
import { CustomSection } from "./sections/custom-section";
import {
  AboutSection,
  ContactSection,
  EducationSection,
  ExperienceSection,
  HeroSection,
  ProjectsSection,
  SkillsSection,
} from "./sections/sections";
import type { RenderMode } from "./sections/shared";

export function themeVars(theme: Page["theme"]): CSSProperties {
  return {
    "--pb-primary": theme.primary,
    "--pb-accent": theme.accent,
    "--pb-bg": theme.background,
    "--pb-fg": theme.foreground,
    "--pb-on-primary": readableOn(theme.primary),
    "--pb-on-accent": readableOn(theme.accent),
    // Fixed copies: blocks on a colored background swap --pb-primary/--pb-on-primary locally.
    "--pb-primary-fixed": theme.primary,
    "--pb-accent-fixed": theme.accent,
    "--pb-on-primary-fixed": readableOn(theme.primary),
    "--pb-on-accent-fixed": readableOn(theme.accent),
    "--pb-soft": "color-mix(in srgb, var(--pb-fg) 68%, var(--pb-bg))",
    "--pb-card": "color-mix(in srgb, var(--pb-fg) 5%, var(--pb-bg))",
    "--pb-border": "color-mix(in srgb, var(--pb-fg) 14%, var(--pb-bg))",
    "--pb-radius": RADIUS_PX[theme.radius],
    "--pb-space": SPACING_PX[theme.spacing],
    "--pb-font-heading": FONT_STACKS[theme.fontHeading],
    "--pb-font-body": FONT_STACKS[theme.fontBody],
    background: "var(--pb-bg)",
    color: "var(--pb-fg)",
    fontFamily: "var(--pb-font-body)",
  } as CSSProperties;
}

class SectionBoundary extends Component<
  { id: string; mode: RenderMode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Section failed to render:", this.props.id, error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    // Never take the whole page down because one section is broken.
    return this.props.mode === "preview" ? (
      <p className="m-6 rounded border border-dashed border-red-400 p-4 text-sm text-red-500">
        This section could not be rendered.
      </p>
    ) : null;
  }
}

interface SectionViewProps {
  section: Section;
  content: PageContent;
  mode: RenderMode;
  theme: { fg: string; bg: string };
}

const SectionView = memo(function SectionView({ section, content, mode, theme }: SectionViewProps) {
  switch (section.type) {
    case "hero":
      return <HeroSection section={section} content={content} mode={mode} />;
    case "about":
      return <AboutSection section={section} content={content} mode={mode} />;
    case "skills":
      return <SkillsSection section={section} content={content} mode={mode} />;
    case "projects":
      return <ProjectsSection section={section} content={content} mode={mode} />;
    case "experience":
      return <ExperienceSection section={section} content={content} mode={mode} />;
    case "education":
      return <EducationSection section={section} content={content} mode={mode} />;
    case "contact":
      return <ContactSection section={section} content={content} mode={mode} />;
    case "layout":
      return <LayoutSection section={section} content={content} mode={mode} />;
    case "custom":
      return (
        <CustomSection
          id={section.id}
          html={section.props.html}
          css={section.props.css}
          height={section.props.height}
          theme={theme}
          empty={mode === "preview"}
        />
      );
  }
});

export function PageRenderer({
  page,
  content,
  mode = "public",
  selectedId,
  highlightId,
}: {
  page: Page;
  content: PageContent;
  mode?: RenderMode;
  selectedId?: string | null;
  highlightId?: string | null;
}) {
  const theme = { fg: page.theme.foreground, bg: page.theme.background };
  return (
    <div style={themeVars(page.theme)} className="min-h-screen antialiased">
      {page.sections
        .filter((s) => s.visible)
        .map((s) => (
          <div
            key={s.id}
            data-pb-wrap={s.id}
            className="transition-shadow duration-300"
            style={{
              outline:
                mode === "preview" && (selectedId === s.id || highlightId === s.id)
                  ? `2px solid ${highlightId === s.id ? page.theme.accent : page.theme.primary}`
                  : undefined,
              outlineOffset: -2,
              cursor: mode === "preview" ? "pointer" : undefined,
            }}
          >
            <SectionBoundary id={s.id} mode={mode}>
              <SectionView section={s} content={content} mode={mode} theme={theme} />
            </SectionBoundary>
          </div>
        ))}
    </div>
  );
}
