"use client";

import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { BackendError, type BuilderBackend, type VersionInfo } from "./backend";
import { useBuilderStore } from "./store";

export function HistoryDialog({
  backend,
  flush,
}: {
  backend: BuilderBackend;
  flush: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<VersionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVersions(null);
    setError(null);
    backend
      .listVersions()
      .then(setVersions)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load history."));
  }, [open, backend]);

  async function restore(id: string) {
    setBusy(id);
    try {
      // Save pending edits first so the server revision matches what we restore over.
      if (!(await flush())) {
        toast.error("Could not save your current changes first.");
        return;
      }
      const res = await backend.restoreVersion(id);
      useBuilderStore.getState().replaceAll(res.page, res.rev);
      toast.success("Version restored to your draft. Publish to make it live.");
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof BackendError ? e.message : "Could not restore.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <History className="mr-1 size-4" /> <span className="hidden md:inline">History</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Published versions</DialogTitle>
          <DialogDescription>
            Every time you publish, a copy is kept. Restoring puts it in your draft; it
            goes live only when you publish again.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!versions && !error && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </p>
          )}
          {versions?.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing published yet.</p>
          )}
          {versions?.map((v) => (
            <div key={v.id} className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">{new Date(v.createdAt).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">{v.label ?? v.source}</p>
              </div>
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void restore(v.id)}>
                {busy === v.id ? <Loader2 className="size-4 animate-spin" /> : "Restore"}
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
