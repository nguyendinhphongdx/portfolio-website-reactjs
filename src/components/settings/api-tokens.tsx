"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface TokenRow {
  id: string;
  name: string;
  scope: "read" | "write";
  prefix: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString() : "never");

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">{label}</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }}
        >
          {done ? <Check className="mr-1 size-3.5" /> : <Copy className="mr-1 size-3.5" />}
          {done ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed">{value}</pre>
    </div>
  );
}

export function ApiTokens() {
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"read" | "write">("write");
  const [expires, setExpires] = useState("90");
  const [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  const load = useCallback(async () => {
    const res = await fetch("/api/tokens");
    if (res.ok) setTokens(await res.json());
    else toast.error("Could not load tokens");
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    setCreating(true);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scope, expiresInDays: expires === "never" ? null : Number(expires) }),
      });
      const data = await res.json();
      if (!res.ok) return toast.error(data.error ?? "Could not create token");
      setFresh(data.token);
      setName("");
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    const res = await fetch(`/api/tokens?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Token revoked");
      await load();
    } else toast.error("Could not revoke token");
  }

  const url = `${origin}/api/mcp`;
  const shown = fresh ?? "pfk_YOUR_TOKEN";

  return (
    <div className="space-y-8">
      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-4" /> Create a token
        </h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_150px_150px_auto] sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="tname">Name</Label>
            <Input id="tname" placeholder="e.g. Claude Code on my laptop" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Access</Label>
            <Select value={scope} onValueChange={(v) => setScope(v as "read" | "write")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="write">Read &amp; write</SelectItem>
                <SelectItem value="read">Read only</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Expires</Label>
            <Select value={expires} onValueChange={setExpires}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 days</SelectItem>
                <SelectItem value="90">90 days</SelectItem>
                <SelectItem value="365">1 year</SelectItem>
                <SelectItem value="never">Never</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button disabled={creating || !name.trim()} onClick={() => void create()}>
            {creating && <Loader2 className="mr-2 size-4 animate-spin" />} Create
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          A token acts as you: with write access an AI client can edit your profile and page, upload files and publish.
          Use read-only when you only want it to look. Treat it like a password.
        </p>

        {fresh && (
          <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <p className="text-sm font-medium">Copy your token now. It will not be shown again.</p>
            <CopyBlock label="Token" value={fresh} />
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Your tokens</h2>
        {tokens === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : tokens.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No tokens yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <code>{t.prefix}…</code> · created {fmt(t.createdAt)} · last used {fmt(t.lastUsedAt)}
                    {t.expiresAt && ` · expires ${fmt(t.expiresAt)}`}
                  </p>
                </div>
                <Badge variant={t.scope === "write" ? "default" : "secondary"}>{t.scope}</Badge>
                <Button variant="ghost" size="icon" aria-label={`Revoke ${t.name}`} onClick={() => void revoke(t.id)}>
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <h2 className="font-semibold">Connect a client</h2>
        <CopyBlock label="Claude Code" value={`claude mcp add --transport http portfolio ${url} --header "Authorization: Bearer ${shown}"`} />
        <CopyBlock
          label="Codex (~/.codex/config.toml; export PORTFOLIO_MCP_TOKEN first)"
          value={`[mcp_servers.portfolio]\nurl = "${url}"\nbearer_token_env_var = "PORTFOLIO_MCP_TOKEN"`}
        />
        <CopyBlock
          label="Any client that reads mcp.json"
          value={JSON.stringify({ mcpServers: { portfolio: { type: "http", url, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2)}
        />
      </section>
    </div>
  );
}
