import type { PageContent } from "./schema";

/** Fake profile used only by the dev harness. */
export const SAMPLE_CONTENT: PageContent = {
  fullName: "Ada Lovelace",
  title: "Software Engineer",
  tagline: "I build reliable, human-friendly software.",
  bio: "Engineer with 8 years of experience across web platforms and developer tooling. I like turning messy problems into small, well-tested tools.\n\nOutside work I write about computing history.",
  avatar: null,
  email: "ada@example.com",
  phone: "+1 555 0100",
  location: "London, UK",
  socialLinks: [
    { id: "1", type: "github", url: "https://github.com/example" },
    { id: "2", type: "linkedin", url: "https://linkedin.com/in/example" },
    { id: "3", type: "website", url: "javascript:alert('xss')", label: "bad link" },
  ],
  skills: [
    { name: "TypeScript", level: "expert", category: "Languages" },
    { name: "React", level: "advanced", category: "Frontend" },
    { name: "PostgreSQL", level: "advanced", category: "Backend" },
    { name: "Go", level: "intermediate", category: "Languages" },
    { name: "Docker", category: "DevOps" },
  ],
  experience: [
    {
      company: "Analytical Engines Ltd",
      position: "Staff Engineer",
      startDate: "2021",
      current: true,
      location: "London",
      description: "Lead the platform team.",
      highlights: ["Cut build times by 60%", "Mentored 6 engineers"],
    },
    { company: "Difference Co", position: "Engineer", startDate: "2017", endDate: "2021", description: "Built internal tools." },
  ],
  education: [{ institution: "University of London", degree: "BSc", field: "Mathematics", startDate: "2012", endDate: "2016" }],
  projects: [
    { name: "Notes Engine", description: "A tiny, fast note-taking engine.", technologies: ["TypeScript", "SQLite"], url: "https://example.com", github: "https://github.com/example/notes" },
    { name: "Loom", description: "Visual workflow builder.", technologies: ["React", "Go"] },
    { name: "Evil", description: "Link must be dropped.", url: "javascript:alert(1)", image: "javascript:alert(1)" },
  ],
};
