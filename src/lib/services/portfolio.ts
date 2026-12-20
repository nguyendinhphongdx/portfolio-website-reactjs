import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isValidGoogleAnalyticsId } from "@/lib/security";

export const portfolioUpdateSchema = z.object({
  // Personal info
  fullName: z.string().optional().nullable(),
  title: z.string().optional().nullable(),
  tagline: z.string().optional().nullable(),
  bio: z.string().optional().nullable(),
  avatar: z.string().optional().nullable(),
  coverImage: z.string().optional().nullable(),
  cvUrl: z.string().optional().nullable(),

  // Contact
  email: z.string().email().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  timezone: z.string().optional().nullable(),

  // Theme & Customization
  template: z.enum([
    "minimal", "modern", "creative", "developer",
    "designer", "photographer", "executive",
    "glassmorphism", "neubrutalism", "bento"
  ]).optional(),
  templateSettings: z.record(z.string(), z.unknown()).optional().nullable(),
  primaryColor: z.string().optional(),
  secondaryColor: z.string().optional().nullable(),
  accentColor: z.string().optional().nullable(),
  fontFamily: z.string().optional().nullable(),
  darkMode: z.boolean().optional(),

  // Section visibility
  showSkills: z.boolean().optional(),
  showExperience: z.boolean().optional(),
  showProjects: z.boolean().optional(),
  showEducation: z.boolean().optional(),
  showCertifications: z.boolean().optional(),
  showTestimonials: z.boolean().optional(),
  showBlog: z.boolean().optional(),
  showAchievements: z.boolean().optional(),

  // Social links (dynamic array)
  socialLinks: z.array(z.object({
    id: z.string(),
    type: z.string(),
    url: z.string(),
    label: z.string().optional(),
  })).optional().nullable(),

  // Content (JSON)
  skills: z.array(z.any()).optional().nullable(),
  experience: z.array(z.any()).optional().nullable(),
  education: z.array(z.any()).optional().nullable(),
  projects: z.array(z.any()).optional().nullable(),
  certifications: z.array(z.any()).optional().nullable(),
  testimonials: z.array(z.any()).optional().nullable(),
  achievements: z.array(z.any()).optional().nullable(),
  blogPosts: z.array(z.any()).optional().nullable(),
  languages: z.array(z.any()).optional().nullable(),
  interests: z.array(z.string()).optional().nullable(),

  // SEO & Analytics
  seoTitle: z.string().optional().nullable(),
  seoDescription: z.string().optional().nullable(),
  ogImage: z.string().optional().nullable(),
  googleAnalyticsId: z
    .string()
    .trim()
    .refine((v) => v === "" || isValidGoogleAnalyticsId(v), {
      message: "Invalid Google Analytics ID (expected e.g. G-XXXXXXXXXX)",
    })
    .optional()
    .nullable(),

  // Status
  isPublished: z.boolean().optional(),
  customDomain: z.string().optional().nullable(),
});

export type PortfolioUpdate = z.infer<typeof portfolioUpdateSchema>;

const JSON_FIELDS = [
  "templateSettings", "socialLinks", "skills", "experience", "education", "projects",
  "certifications", "testimonials", "achievements", "blogPosts", "languages", "interests",
] as const;

/** Profile content sections that are arrays (used by append). */
export const LIST_SECTIONS = [
  "skills", "experience", "education", "projects", "certifications",
  "testimonials", "achievements", "blogPosts", "languages", "interests", "socialLinks",
] as const;
export type ListSection = (typeof LIST_SECTIONS)[number];

export async function getPortfolioWithUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { portfolio: true } });
  if (!user) return null;
  const portfolio =
    user.portfolio ??
    (await prisma.portfolio.create({ data: { userId, template: "minimal", primaryColor: "#3b82f6" } }));
  return { ...portfolio, username: user.username };
}

export async function updatePortfolio(userId: string, data: PortfolioUpdate) {
  // Prisma can't take null for these JSON columns; treat null as "leave unchanged".
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sanitized: any = { ...data };
  for (const f of JSON_FIELDS) if (sanitized[f] === null) sanitized[f] = undefined;

  return prisma.portfolio.upsert({
    where: { userId },
    update: sanitized,
    create: {
      userId,
      ...sanitized,
      template: sanitized.template || "minimal",
      primaryColor: sanitized.primaryColor || "#3b82f6",
    },
  });
}
