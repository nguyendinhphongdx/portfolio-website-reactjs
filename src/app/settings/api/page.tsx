import { Plug } from "lucide-react";
import { ApiTokens } from "@/components/settings/api-tokens";

export default function ApiSettingsPage() {
  return (
    <div className="space-y-8">
      <div className="animate-fade-up flex items-start gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/10 bg-gradient-to-br from-emerald-500/20 to-teal-500/20">
          <Plug className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight text-balance">API &amp; MCP</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">
            Let Claude Code, Codex or any MCP client work on your account: upload a CV, read and edit your
            profile, and design your page.
          </p>
        </div>
      </div>
      <ApiTokens />
    </div>
  );
}
