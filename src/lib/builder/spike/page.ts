import { z } from "zod";

// SPIKE: a tiny stand-in for the real `Page` schema described in docs/BUILDER_PLAN.md.

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const SectionSchema = z.object({
  id: z.string(),
  type: z.enum(["hero", "about", "projects", "contact"]),
  variant: z.string(),
  visible: z.boolean(),
});

export const PageLiteSchema = z.object({
  theme: z.object({
    primary: z.string().regex(HEX_COLOR),
    mode: z.enum(["light", "dark"]),
  }),
  sections: z.array(SectionSchema),
});

export type PageLite = z.infer<typeof PageLiteSchema>;

export const DEFAULT_PAGE: PageLite = {
  theme: { primary: "#3b82f6", mode: "light" },
  sections: [
    { id: "hero", type: "hero", variant: "split", visible: true },
    { id: "about", type: "about", variant: "simple", visible: true },
    { id: "projects", type: "projects", variant: "grid", visible: true },
    { id: "contact", type: "contact", variant: "simple", visible: true },
  ],
};

// Tools the client exposes to the agent (sent in RunAgentInput.tools).
export const CLIENT_TOOLS = [
  {
    name: "highlightSection",
    description: "Scroll the preview to a section and highlight it for the user.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "Section id" } },
      required: ["id"],
    },
  },
] as const;
