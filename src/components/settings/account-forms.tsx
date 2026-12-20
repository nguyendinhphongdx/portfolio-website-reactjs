"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Account {
  email: string;
  name: string;
  username: string;
  hasPassword: boolean;
}

async function call(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data } as { ok: boolean; data: { error?: string; username?: string } };
}

function ProfileCard({ account, onSaved }: { account: Account; onSaved: (a: Partial<Account>) => void }) {
  const [name, setName] = useState(account.name);
  const [username, setUsername] = useState(account.username);
  const [saving, setSaving] = useState(false);
  const dirty = name.trim() !== account.name || username.trim().toLowerCase() !== account.username;

  async function save() {
    setSaving(true);
    const patch: Record<string, string> = {};
    if (name.trim() !== account.name) patch.name = name.trim();
    if (username.trim().toLowerCase() !== account.username) patch.username = username.trim().toLowerCase();
    const { ok, data } = await call("/api/account", "PATCH", patch);
    setSaving(false);
    if (!ok) return toast.error(data.error ?? "Could not save");
    toast.success("Account updated");
    onSaved({ name: patch.name ?? account.name, username: data.username ?? account.username });
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">Profile</h2>
      <div className="space-y-1.5">
        <Label htmlFor="acc-email">Email</Label>
        <Input id="acc-email" value={account.email} disabled readOnly />
        <p className="text-xs text-muted-foreground">Your sign-in email can&apos;t be changed here.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="acc-name">Name</Label>
        <Input id="acc-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="acc-username">Username</Label>
        <Input id="acc-username" value={username} maxLength={30} onChange={(e) => setUsername(e.target.value)} />
        <p className="text-xs text-muted-foreground">
          Your public page lives at <code>/{username.trim().toLowerCase() || "username"}</code>. Changing it breaks links
          you already shared.
        </p>
      </div>
      <Button disabled={!dirty || saving} onClick={() => void save()}>
        {saving && <Loader2 className="mr-2 size-4 animate-spin" />} Save changes
      </Button>
    </section>
  );
}

function PasswordCard({ hasPassword, onDone }: { hasPassword: boolean; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const mismatch = confirm !== "" && next !== confirm;
  const tooShort = next !== "" && next.length < 8;
  const ready = next.length >= 8 && next === confirm && (!hasPassword || current !== "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    const { ok, data } = await call("/api/account/password", "POST", {
      ...(hasPassword && { currentPassword: current }),
      newPassword: next,
    });
    setSaving(false);
    if (!ok) return toast.error(data.error ?? "Could not update password");
    toast.success(hasPassword ? "Password changed" : "Password set. You can now also sign in with your email.");
    setCurrent("");
    setNext("");
    setConfirm("");
    onDone();
  }

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">{hasPassword ? "Change password" : "Set a password"}</h2>
      {!hasPassword && (
        <p className="mt-1 text-sm text-muted-foreground">
          You signed in with Google or GitHub, so your account has no password yet. Set one to also sign in with your
          email and password.
        </p>
      )}
      <form className="mt-4 space-y-4" onSubmit={(e) => void submit(e)}>
        {/* Helps password managers attach the new password to the right account. */}
        <input type="text" name="username" autoComplete="username" value="" readOnly hidden />
        {hasPassword && (
          <div className="space-y-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pw-new">New password</Label>
          <Input id="pw-new" type="password" autoComplete="new-password" value={next} aria-invalid={tooShort} onChange={(e) => setNext(e.target.value)} />
          <p className={`text-xs ${tooShort ? "text-destructive" : "text-muted-foreground"}`}>At least 8 characters.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw-confirm">Confirm new password</Label>
          <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} aria-invalid={mismatch} onChange={(e) => setConfirm(e.target.value)} />
          {mismatch && <p className="text-xs text-destructive">Passwords don&apos;t match.</p>}
        </div>
        <Button type="submit" disabled={!ready || saving}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />} {hasPassword ? "Change password" : "Set password"}
        </Button>
      </form>
    </section>
  );
}

export function AccountForms() {
  const [account, setAccount] = useState<Account | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setAccount)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-sm text-destructive">Could not load your account. Reload the page.</p>;
  if (!account) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-6">
      {/* Remount the form after a save so its "unsaved changes" baseline is the new values. */}
      <ProfileCard key={`${account.name}|${account.username}`} account={account} onSaved={(a) => setAccount({ ...account, ...a })} />
      <PasswordCard key={String(account.hasPassword)} hasPassword={account.hasPassword} onDone={() => setAccount({ ...account, hasPassword: true })} />
    </div>
  );
}
