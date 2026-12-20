"use client";

import { useRef, useState } from "react";
import { Building2, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const MAX_BYTES = 1024 * 1024;

/** Upload a small company logo (PNG/JPG/WebP, up to 1MB) and report its public URL. */
export function LogoUpload({ value, onChange }: { value?: string; onChange: (url: string | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast.error("Use a PNG, JPG or WebP image");
    if (file.size > MAX_BYTES) return toast.error("Logo must be 1MB or smaller");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("type", "logo");
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Upload failed");
      onChange(data.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="Company logo" className="h-full w-full object-contain p-1" />
        ) : (
          <Building2 className="h-5 w-5 text-muted-foreground" />
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Upload className="mr-2 size-4" />}
        {value ? "Replace" : "Upload logo"}
      </Button>
      {value && (
        <Button type="button" variant="ghost" size="sm" aria-label="Remove logo" onClick={() => onChange(undefined)}>
          <X className="size-4" />
        </Button>
      )}
      <span className="text-xs text-muted-foreground">PNG, JPG or WebP, up to 1MB</span>
    </div>
  );
}
