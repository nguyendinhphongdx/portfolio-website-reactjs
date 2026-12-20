import { z } from "zod";
import type { PortfolioData } from "@/types/portfolio";
import { BlockSchema, validateBlockTree } from "./blocks";

/**
 * The portfolio "Page": a theme plus an ordered list of sections.
 * It is plain data. Only our own renderer ever turns it into UI, so no
 * user- or AI-supplied code is executed anywhere.
 */

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const hex = z.string().regex(HEX_COLOR, "Expected a #RRGGBB color");

export const FONT_IDS = ["sans", "serif", "mono", "rounded", "display"] as const;
export type FontId = (typeof FONT_IDS)[number];

export const FONT_STACKS: Record<FontId, string> = {
  sans: 'var(--font-geist-sans), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'ui-serif, Georgia, "Times New Roman", serif',
  mono: 'var(--font-geist-mono), ui-monospace, "SF Mono", Menlo, monospace',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif',
  display: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
};

export const RADII = ["none", "sm", "md", "lg", "full"] as const;
export type Radius = (typeof RADII)[number];
export const RADIUS_PX: Record<Radius, string> = {
  none: "0px",
  sm: "6px",
  md: "12px",
  lg: "20px",
  full: "28px",
};

export const SPACINGS = ["compact", "normal", "relaxed"] as const;
export type Spacing = (typeof SPACINGS)[number];
export const SPACING_PX: Record<Spacing, string> = {
  compact: "48px",
  normal: "80px",
  relaxed: "120px",
};

export const ThemeSchema = z.object({
  primary: hex,
  accent: hex,
  background: hex,
  foreground: hex,
  fontHeading: z.enum(FONT_IDS),
  fontBody: z.enum(FONT_IDS),
  radius: z.enum(RADII),
  spacing: z.enum(SPACINGS),
});
export type Theme = z.infer<typeof ThemeSchema>;

const text = (max: number) => z.string().max(max);
const href = z.string().max(500);

// ---- per-type props (strict: unknown keys are errors the agent can learn from)
const HeroProps = z
  .object({
    heading: text(120),
    subheading: text(300),
    showAvatar: z.boolean(),
    ctaLabel: text(40),
    ctaHref: href,
  })
  .partial()
  .strict();
const AboutProps = z.object({ heading: text(80), text: text(3000) }).partial().strict();
const SkillsProps = z
  .object({ heading: text(80), groupByCategory: z.boolean() })
  .partial()
  .strict();
const ProjectsProps = z
  .object({
    heading: text(80),
    limit: z.number().int().min(1).max(24),
    showTech: z.boolean(),
  })
  .partial()
  .strict();
const ExperienceProps = z
  .object({
    heading: text(80),
    limit: z.number().int().min(1).max(20),
    maxHighlights: z.number().int().min(0).max(10),
  })
  .partial()
  .strict();
const EducationProps = z.object({ heading: text(80) }).partial().strict();
const ContactProps = z
  .object({ heading: text(80), text: text(500), showSocial: z.boolean() })
  .partial()
  .strict();
const LayoutProps = z
  .object({
    width: z.enum(["narrow", "normal", "wide", "full"]),
    paddingY: z.enum(["none", "sm", "md", "lg"]),
    background: z.enum(["none", "card", "primary", "accent"]),
    children: z.array(BlockSchema).max(24),
  })
  .partial()
  .strict();
const CustomProps = z
  .object({
    html: text(20000),
    css: text(20000),
    height: z.number().int().min(120).max(1600),
    prompt: text(1000),
  })
  .partial()
  .strict();

export const SECTION_VARIANTS = {
  hero: ["split", "centered"],
  about: ["simple", "card"],
  skills: ["chips", "bars"],
  projects: ["grid", "list"],
  experience: ["timeline", "cards"],
  education: ["list"],
  contact: ["simple", "card"],
  layout: ["free"],
  custom: ["html"],
} as const;

export type SectionType = keyof typeof SECTION_VARIANTS;
export const SECTION_TYPES = Object.keys(SECTION_VARIANTS) as SectionType[];

const base = { id: z.string().min(1).max(64), visible: z.boolean() };

export const SectionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("hero"), variant: z.enum(SECTION_VARIANTS.hero), props: HeroProps }),
  z.object({ ...base, type: z.literal("about"), variant: z.enum(SECTION_VARIANTS.about), props: AboutProps }),
  z.object({ ...base, type: z.literal("skills"), variant: z.enum(SECTION_VARIANTS.skills), props: SkillsProps }),
  z.object({ ...base, type: z.literal("projects"), variant: z.enum(SECTION_VARIANTS.projects), props: ProjectsProps }),
  z.object({ ...base, type: z.literal("experience"), variant: z.enum(SECTION_VARIANTS.experience), props: ExperienceProps }),
  z.object({ ...base, type: z.literal("education"), variant: z.enum(SECTION_VARIANTS.education), props: EducationProps }),
  z.object({ ...base, type: z.literal("contact"), variant: z.enum(SECTION_VARIANTS.contact), props: ContactProps }),
  z.object({ ...base, type: z.literal("layout"), variant: z.enum(SECTION_VARIANTS.layout), props: LayoutProps }),
  z.object({ ...base, type: z.literal("custom"), variant: z.enum(SECTION_VARIANTS.custom), props: CustomProps }),
]);
export type Section = z.infer<typeof SectionSchema>;

export const MAX_SECTIONS = 30;

export const PageSchema = z
  .object({
    version: z.literal(1),
    theme: ThemeSchema,
    sections: z.array(SectionSchema).max(MAX_SECTIONS),
  })
  .superRefine((page, ctx) => {
    const seen = new Set<string>();
    const blockIds = new Set<string>(page.sections.map((s) => s.id));
    page.sections.forEach((s, i) => {
      if (s.type === "layout" && s.props.children) {
        const err = validateBlockTree(s.props.children, blockIds);
        if (err) ctx.addIssue({ code: "custom", message: err, path: ["sections", i, "props", "children"] });
      }
      if (seen.has(s.id)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate section id "${s.id}"`,
          path: ["sections", i, "id"],
        });
      }
      seen.add(s.id);
    });
  });
export type Page = z.infer<typeof PageSchema>;

/** What the renderer needs from the user's portfolio record. */
export type PageContent = Pick<
  PortfolioData,
  | "fullName"
  | "title"
  | "tagline"
  | "bio"
  | "avatar"
  | "email"
  | "phone"
  | "location"
  | "socialLinks"
  | "skills"
  | "experience"
  | "education"
  | "projects"
> & { cvUrl?: string | null };

export function parsePage(input: unknown) {
  return PageSchema.safeParse(input);
}

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "page"}: ${i.message}`)
    .join("; ");
}
