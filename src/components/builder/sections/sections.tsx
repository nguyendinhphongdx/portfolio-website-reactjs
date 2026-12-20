/* eslint-disable @next/next/no-img-element */
import type { Section, PageContent } from "@/lib/builder/schema";
import { safeHref, safeImageSrc } from "@/lib/builder/url";
import {
  Chip,
  EmptyHint,
  formatRange,
  Heading,
  LEVEL_PERCENT,
  Shell,
  cardStyle,
  type RenderMode,
} from "./shared";

type Props<T extends Section["type"]> = {
  section: Extract<Section, { type: T }>;
  content: PageContent;
  mode: RenderMode;
};

const initials = (name?: string | null) =>
  (name ?? "?")
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

function Avatar({ content, size, round }: { content: PageContent; size: number; round?: boolean }) {
  const src = safeImageSrc(content.avatar);
  const style = {
    width: size,
    height: size,
    borderRadius: round ? "9999px" : "var(--pb-radius)",
    objectFit: "cover" as const,
  };
  return src ? (
    <img src={src} alt={content.fullName ?? "Avatar"} style={style} />
  ) : (
    <div
      aria-hidden
      className="flex items-center justify-center text-4xl font-bold"
      style={{
        ...style,
        background: "linear-gradient(135deg, var(--pb-primary), var(--pb-accent))",
        color: "var(--pb-on-primary)",
      }}
    >
      {initials(content.fullName)}
    </div>
  );
}

/** CV parsers often store the same bullets as both `description` and `highlights`; show them once. */
function repeatsHighlights(e: { description?: string | null; highlights?: string[] | null }): boolean {
  if (!e.description || !e.highlights?.length) return false;
  const desc = e.description;
  return e.highlights.every((h) => desc.includes(h.slice(0, 40)));
}

export function HeroSection({ section: s, content, mode }: Props<"hero">) {
  const p = s.props;
  const name = p.heading || content.fullName || (mode === "preview" ? "Your name" : "");
  if (!name) return null;
  const sub = p.subheading || content.tagline || content.bio?.slice(0, 220) || "";
  const cta = safeHref(p.ctaHref);
  const showAvatar = p.showAvatar !== false;
  const centered = s.variant === "centered";

  const text = (
    <div className={centered ? "mx-auto max-w-3xl text-center" : ""}>
      {content.title && (
        <p className="mb-3 text-sm font-semibold uppercase tracking-widest" style={{ color: "var(--pb-primary)" }}>
          {content.title}
        </p>
      )}
      <h1
        className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl"
        style={{ fontFamily: "var(--pb-font-heading)" }}
      >
        {name}
      </h1>
      {sub && (
        <p className="mt-5 text-lg leading-relaxed sm:text-xl" style={{ color: "var(--pb-soft)" }}>
          {sub}
        </p>
      )}
      {p.ctaLabel && cta && (
        <a
          href={cta}
          className="mt-8 inline-block px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
          style={{
            background: "var(--pb-primary)",
            color: "var(--pb-on-primary)",
            borderRadius: "calc(var(--pb-radius) * 0.8)",
          }}
        >
          {p.ctaLabel}
        </a>
      )}
    </div>
  );

  return (
    <Shell id={s.id}>
      {centered ? (
        <div className="flex flex-col items-center gap-8">
          {showAvatar && <Avatar content={content} size={128} round />}
          {text}
        </div>
      ) : (
        <div className="grid items-center gap-10 md:grid-cols-[1.4fr_1fr]">
          {text}
          {showAvatar && (
            <div className="flex justify-center md:justify-end">
              <Avatar content={content} size={280} />
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

export function AboutSection({ section: s, content, mode }: Props<"about">) {
  const text = s.props.text || content.bio;
  if (!text && mode === "public") return null;
  const body = text ? (
    <p className="whitespace-pre-line text-lg leading-relaxed" style={{ color: "var(--pb-soft)" }}>
      {text}
    </p>
  ) : (
    <EmptyHint>No bio yet. Add one in Settings → Profile.</EmptyHint>
  );
  return (
    <Shell id={s.id}>
      <Heading>{s.props.heading || "About me"}</Heading>
      {s.variant === "card" ? <div className="p-6 sm:p-8" style={cardStyle}>{body}</div> : <div className="max-w-3xl">{body}</div>}
    </Shell>
  );
}

export function SkillsSection({ section: s, content, mode }: Props<"skills">) {
  const skills = content.skills ?? [];
  if (skills.length === 0 && mode === "public") return null;
  const heading = s.props.heading || "Skills";

  if (skills.length === 0) {
    return (
      <Shell id={s.id}>
        <Heading>{heading}</Heading>
        <EmptyHint>No skills yet. Add them in Settings → Profile.</EmptyHint>
      </Shell>
    );
  }

  const groups: [string, typeof skills][] = s.props.groupByCategory
    ? Object.entries(
        skills.reduce<Record<string, typeof skills>>((acc, sk) => {
          (acc[sk.category || "Other"] ||= []).push(sk);
          return acc;
        }, {})
      )
    : [["", skills]];

  return (
    <Shell id={s.id}>
      <Heading>{heading}</Heading>
      <div className="space-y-8">
        {groups.map(([group, list]) => (
          <div key={group || "all"} className={group ? "gap-6 sm:grid sm:grid-cols-[150px_1fr]" : undefined}>
            {group && (
              <h3 className="mb-3 pt-1 text-sm font-semibold uppercase tracking-wider sm:mb-0" style={{ color: "var(--pb-soft)" }}>
                {group}
              </h3>
            )}
            {s.variant === "bars" ? (
              <div className="space-y-4">
                {list.some((sk) => sk.level) && (
                  <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
                    {list.filter((sk) => sk.level).map((sk, i) => (
                      <div key={`${sk.name}-${i}`}>
                        <div className="mb-1 flex justify-between text-sm">
                          <span>{sk.name}</span>
                          <span style={{ color: "var(--pb-soft)" }}>{sk.level}</span>
                        </div>
                        <div className="h-2 overflow-hidden" style={{ background: "var(--pb-border)", borderRadius: 9999 }}>
                          <div className="h-full" style={{ width: `${LEVEL_PERCENT[sk.level!]}%`, background: "var(--pb-primary)", borderRadius: 9999 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {/* Skills without a level flow as chips instead of sitting in the bar grid. */}
                <div className="flex flex-wrap gap-2">
                  {list.filter((sk) => !sk.level).map((sk, i) => <Chip key={`${sk.name}-${i}`}>{sk.name}</Chip>)}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {list.map((sk, i) => <Chip key={`${sk.name}-${i}`}>{sk.name}</Chip>)}
              </div>
            )}
          </div>
        ))}
      </div>
    </Shell>
  );
}

function Links({ url, github }: { url?: string; github?: string }) {
  const u = safeHref(url);
  const g = safeHref(github);
  if (!u && !g) return null;
  return (
    <div className="mt-3 flex gap-4 text-sm font-medium">
      {u && <a href={u} target="_blank" rel="noopener noreferrer" style={{ color: "var(--pb-primary)" }}>Visit ↗</a>}
      {g && <a href={g} target="_blank" rel="noopener noreferrer" style={{ color: "var(--pb-primary)" }}>Code ↗</a>}
    </div>
  );
}

export function ProjectsSection({ section: s, content, mode }: Props<"projects">) {
  const all = content.projects ?? [];
  if (all.length === 0 && mode === "public") return null;
  const projects = all.slice(0, s.props.limit ?? 24);
  const showTech = s.props.showTech !== false;
  const heading = s.props.heading || "Projects";

  if (projects.length === 0) {
    return (
      <Shell id={s.id}>
        <Heading>{heading}</Heading>
        <EmptyHint>No projects yet. Add them in Settings → Profile.</EmptyHint>
      </Shell>
    );
  }

  const tech = (list?: string[]) =>
    showTech && list && list.length > 0 ? (
      <div className="mt-3 flex flex-wrap gap-1.5">
        {list.map((t, i) => (
          <span key={`${t}-${i}`} className="px-2 py-0.5 text-xs" style={{ background: "var(--pb-border)", borderRadius: 6 }}>{t}</span>
        ))}
      </div>
    ) : null;

  return (
    <Shell id={s.id}>
      <Heading>{heading}</Heading>
      {s.variant === "list" ? (
        <div className="divide-y" style={{ borderColor: "var(--pb-border)" }}>
          {projects.map((pr, i) => (
            <div key={`${pr.name}-${i}`} className="py-6 first:pt-0" style={{ borderColor: "var(--pb-border)" }}>
              <h3 className="text-xl font-semibold" style={{ fontFamily: "var(--pb-font-heading)" }}>{pr.name}</h3>
              {pr.description && <p className="mt-2 max-w-3xl whitespace-pre-line" style={{ color: "var(--pb-soft)" }}>{pr.description}</p>}
              {tech(pr.technologies)}
              <Links url={pr.url} github={pr.github} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((pr, i) => {
            const img = safeImageSrc(pr.image);
            return (
              <article key={`${pr.name}-${i}`} className="flex flex-col overflow-hidden" style={cardStyle}>
                {img && <img src={img} alt="" loading="lazy" className="h-40 w-full object-cover" />}
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-semibold" style={{ fontFamily: "var(--pb-font-heading)" }}>{pr.name}</h3>
                  {pr.description && <p className="mt-2 line-clamp-6 whitespace-pre-line text-sm leading-relaxed" style={{ color: "var(--pb-soft)" }}>{pr.description}</p>}
                  {tech(pr.technologies)}
                  <Links url={pr.url} github={pr.github} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

export function ExperienceSection({ section: s, content, mode }: Props<"experience">) {
  const all = content.experience ?? [];
  if (all.length === 0 && mode === "public") return null;
  const items = all.slice(0, s.props.limit ?? 20);
  const heading = s.props.heading || "Experience";

  if (items.length === 0) {
    return (
      <Shell id={s.id}>
        <Heading>{heading}</Heading>
        <EmptyHint>No experience yet. Add it in Settings → Profile.</EmptyHint>
      </Shell>
    );
  }

  const maxHighlights = s.props.maxHighlights ?? 3;
  const body = (e: (typeof items)[number]) => (
    <>
      <h3 className="text-lg font-semibold" style={{ fontFamily: "var(--pb-font-heading)" }}>
        {e.position} <span style={{ color: "var(--pb-primary)" }}>@ {e.company}</span>
      </h3>
      <p className="mt-1 text-sm" style={{ color: "var(--pb-soft)" }}>
        {[formatRange(e.startDate, e.endDate, e.current), e.location].filter(Boolean).join(" · ")}
      </p>
      {e.description && !repeatsHighlights(e) && (
        <p className="mt-3 whitespace-pre-line leading-relaxed" style={{ color: "var(--pb-soft)" }}>{e.description}</p>
      )}
      {e.highlights && e.highlights.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5" style={{ color: "var(--pb-soft)" }}>
          {e.highlights.slice(0, maxHighlights).map((h, i) => <li key={i}>{h}</li>)}
        </ul>
      )}
    </>
  );

  return (
    <Shell id={s.id}>
      <Heading>{heading}</Heading>
      {s.variant === "cards" ? (
        <div className="grid gap-6 md:grid-cols-2">
          {items.map((e, i) => <article key={i} className="p-6" style={cardStyle}>{body(e)}</article>)}
        </div>
      ) : (
        <ol className="relative space-y-10 border-l pl-8" style={{ borderColor: "var(--pb-border)" }}>
          {items.map((e, i) => (
            <li key={i} className="relative">
              <span
                aria-hidden
                className="absolute -left-[39px] top-1.5 h-3 w-3 rounded-full"
                style={{ background: "var(--pb-primary)", boxShadow: "0 0 0 4px var(--pb-bg)" }}
              />
              {body(e)}
            </li>
          ))}
        </ol>
      )}
    </Shell>
  );
}

export function EducationSection({ section: s, content, mode }: Props<"education">) {
  const items = content.education ?? [];
  if (items.length === 0 && mode === "public") return null;
  return (
    <Shell id={s.id}>
      <Heading>{s.props.heading || "Education"}</Heading>
      {items.length === 0 ? (
        <EmptyHint>No education yet. Add it in Settings → Profile.</EmptyHint>
      ) : (
        <div className="space-y-6">
          {items.map((e, i) => (
            <div key={i}>
              <h3 className="text-lg font-semibold" style={{ fontFamily: "var(--pb-font-heading)" }}>
                {e.degree}{e.field ? `, ${e.field}` : ""}
              </h3>
              <p style={{ color: "var(--pb-soft)" }}>
                {[e.institution, formatRange(e.startDate, e.endDate, e.current)].filter(Boolean).join(" · ")}
              </p>
              {e.description && !repeatsHighlights(e) && <p className="mt-2 whitespace-pre-line" style={{ color: "var(--pb-soft)" }}>{e.description}</p>}
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}

export function ContactSection({ section: s, content, mode }: Props<"contact">) {
  const email = content.email;
  const links = (content.socialLinks ?? []).filter((l) => safeHref(l.url));
  const showSocial = s.props.showSocial !== false;
  const has = email || content.phone || content.location || (showSocial && links.length > 0);
  if (!has && mode === "public") return null;

  const body = has ? (
    <div className="space-y-3">
      {s.props.text && <p className="mb-4 max-w-xl" style={{ color: "var(--pb-soft)" }}>{s.props.text}</p>}
      {email && (
        <p>
          <a href={`mailto:${email}`} className="text-xl font-semibold" style={{ color: "var(--pb-primary)" }}>{email}</a>
        </p>
      )}
      {content.phone && <p style={{ color: "var(--pb-soft)" }}>{content.phone}</p>}
      {content.location && <p style={{ color: "var(--pb-soft)" }}>{content.location}</p>}
      {showSocial && links.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-2">
          {links.map((l) => (
            <a key={l.id} href={safeHref(l.url)} target="_blank" rel="noopener noreferrer me" className="contents">
              <Chip>{l.label || l.type}</Chip>
            </a>
          ))}
        </div>
      )}
    </div>
  ) : (
    <EmptyHint>No contact details yet. Add them in Settings → Profile.</EmptyHint>
  );

  return (
    <Shell id={s.id}>
      <Heading>{s.props.heading || "Get in touch"}</Heading>
      {s.variant === "card" ? <div className="p-6 sm:p-8" style={cardStyle}>{body}</div> : body}
    </Shell>
  );
}
