import {
  Activity, Bot, Boxes, Cloud, Cpu, Database, GitBranch, Globe, Layers, Network, Server, Shield, ShoppingCart, Smartphone,
  Sparkles, Workflow, type LucideIcon,
} from "lucide-react";

interface Topic {
  re: RegExp;
  label: string;
  icon: LucideIcon;
}

// What a project is about, read from its name and description. Earlier entries win the main icon.
const TOPICS: Topic[] = [
  { re: /phone farm|device|thiết bị/i, label: "Device fleet", icon: Smartphone },
  { re: /mobile|ios|android|app store|google play/i, label: "Mobile", icon: Smartphone },
  { re: /ai agent|agent builder|llm|gpt|\bai\b/i, label: "AI Agents", icon: Bot },
  { re: /workflow|automation|tự động hóa/i, label: "Workflow", icon: Workflow },
  { re: /orchestrat/i, label: "Orchestration", icon: Network },
  { re: /monitor|observab|giám sát/i, label: "Monitoring", icon: Activity },
  { re: /concurrency|high load|realtime|real-time/i, label: "High concurrency", icon: Cpu },
  { re: /distributed|microservice/i, label: "Distributed", icon: Boxes },
  { re: /modular|scalab|mở rộng/i, label: "Scalable", icon: Layers },
  { re: /secur|bảo mật|siem|pam/i, label: "Security", icon: Shield },
  { re: /retail|bán lẻ|e-?commerce|cửa hàng/i, label: "Retail", icon: ShoppingCart },
  { re: /\bci\/?cd\b|pipeline|deploy/i, label: "CI/CD", icon: GitBranch },
  { re: /cloud|aws|serverless/i, label: "Cloud", icon: Cloud },
  { re: /database|sql|dữ liệu/i, label: "Data", icon: Database },
  { re: /backend|api|server/i, label: "Backend", icon: Server },
  { re: /web|website|portal/i, label: "Web", icon: Globe },
];

function readTopics(name: string, description: string) {
  const text = `${name} ${description.replace(/<[^>]*>/g, " ")}`;
  const found = TOPICS.filter((t) => t.re.test(text));
  // A headline figure such as "1000+" makes a good badge.
  const stat = text.match(/\b\d[\d.,]*\s?\+/)?.[0]?.replace(/\s/g, "");
  return { found, stat };
}

/** A thumbnail generated from the project's own name and description, used when no image was uploaded. */
export function ProjectArt({
  name,
  description = "",
  technologies = [],
  accentColor,
}: {
  name: string;
  description?: string;
  technologies?: string[];
  accentColor: string;
}) {
  const { found, stat } = readTopics(name, description);
  const Main = found[0]?.icon ?? Sparkles;
  const chips = (technologies.length > 0 ? technologies : found.slice(0, 4).map((t) => t.label)).slice(0, 4);

  return (
    <div className="gm-art absolute inset-0 overflow-hidden" style={{ backgroundColor: "#1A0B2E" }} role="img" aria-label={`${name} illustration`}>
      {/* Soft colour fields and a faint grid */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(60% 70% at 15% 20%, ${accentColor}55, transparent 70%), radial-gradient(55% 60% at 90% 90%, ${accentColor}33, transparent 70%)`,
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
          maskImage: "radial-gradient(70% 70% at 50% 50%, #000, transparent)",
          WebkitMaskImage: "radial-gradient(70% 70% at 50% 50%, #000, transparent)",
        }}
      />

      {/* Oversized watermark icon */}
      <Main
        className="absolute -right-6 -bottom-8 h-56 w-56 opacity-[0.07] text-white"
        strokeWidth={1.2}
        aria-hidden
      />

      {/* Centre tile */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="flex h-24 w-24 items-center justify-center rounded-3xl border border-white/20 shadow-2xl backdrop-blur-sm"
          style={{ background: `linear-gradient(135deg, ${accentColor}cc, ${accentColor}55)` }}
        >
          <Main className="h-11 w-11 text-white" strokeWidth={1.6} aria-hidden />
        </div>
      </div>

      {stat && (
        <div className="absolute right-4 top-4 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm">
          {stat}
        </div>
      )}

      {chips.length > 0 && (
        <div className="absolute inset-x-4 bottom-4 flex flex-wrap gap-2">
          {chips.map((c) => (
            <span key={c} className="rounded-full border border-white/15 bg-black/30 px-2.5 py-1 text-[11px] font-medium text-white/80 backdrop-blur-sm">
              {c}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
