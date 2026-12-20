"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CloudUpload,
  ExternalLink,
  Eye,
  Loader2,
  Monitor,
  PencilLine,
  Redo2,
  Smartphone,
  Tablet,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import type { Page, PageContent } from "@/lib/builder/schema";
import { cn } from "@/lib/utils";
import { apiBackend, BackendError, type BuilderBackend } from "./backend";
import { HistoryDialog } from "./history-dialog";
import { AiPanel } from "./panels/ai-panel";
import { SectionsPanel } from "./panels/sections-panel";
import { ThemePanel } from "./panels/theme-panel";
import { PreviewPane } from "./preview-pane";
import { useBuilderStore, type Device } from "./store";
import { useAutosave } from "./use-autosave";

export interface BuilderInitial {
  portfolioId: string;
  username: string | null;
  page: Page;
  rev: number;
  content: PageContent;
  fromLegacy: boolean;
  isPublished: boolean;
  hasPublished: boolean;
}

type Tab = "sections" | "theme" | "ai";

const DEVICES: { id: Device; icon: typeof Monitor; label: string }[] = [
  { id: "desktop", icon: Monitor, label: "Desktop" },
  { id: "tablet", icon: Tablet, label: "Tablet" },
  { id: "mobile", icon: Smartphone, label: "Mobile" },
];

function SaveStatus() {
  const save = useBuilderStore((s) => s.save);
  const error = useBuilderStore((s) => s.saveError);
  const retry = () => {
    // Flip to dirty so the autosave loop picks it up again.
    useBuilderStore.getState().setSave("dirty");
  };
  if (save === "saving")
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
        <Loader2 className="size-3 animate-spin" /> <span className="hidden sm:inline">Saving…</span>
      </span>
    );
  if (save === "dirty")
    return <span className="text-xs text-muted-foreground" role="status">Unsaved<span className="hidden sm:inline"> changes</span></span>;
  if (save === "error")
    return (
      <span className="flex items-center gap-2 text-xs text-destructive" role="alert" title={error ?? undefined}>
        <AlertTriangle className="size-3" /> Not saved
        <button type="button" className="underline" onClick={retry}>Retry</button>
      </span>
    );
  if (save === "conflict")
    return <span className="text-xs text-destructive" role="alert">Out of date</span>;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
      <Check className="size-3" /> <span className="hidden sm:inline">Saved</span>
    </span>
  );
}

export function BuilderApp({
  initial,
  backend = apiBackend,
  previewUrl,
  settingsHref = "/settings",
}: {
  initial: BuilderInitial;
  backend?: BuilderBackend;
  previewUrl?: string;
  settingsHref?: string;
}) {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("sections");
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(initial.hasPublished && initial.isPublished);

  const { flush } = useAutosave(backend);
  const locked = useBuilderStore((s) => s.locked);
  const canUndo = useBuilderStore((s) => s.past.length > 0);
  const canRedo = useBuilderStore((s) => s.future.length > 0);
  const device = useBuilderStore((s) => s.device);
  const selectedId = useBuilderStore((s) => s.selectedId);
  const save = useBuilderStore((s) => s.save);

  useEffect(() => {
    useBuilderStore.getState().init({
      page: initial.page,
      rev: initial.rev,
      content: initial.content,
      // A page generated from the legacy template has never been saved.
      dirty: initial.fromLegacy,
    });
    setReady(true);
  }, [initial]);

  // Clicking a section in the preview jumps to its editor.
  useEffect(() => {
    if (selectedId) {
      setTab("sections");
      setMobileView("edit");
    }
  }, [selectedId]);

  // Keyboard shortcuts. Undo/redo are left to the browser inside text fields.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      const t = e.target as HTMLElement | null;
      const editing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (key === "s") {
        e.preventDefault();
        void flush();
      } else if (!editing && key === "z") {
        e.preventDefault();
        if (e.shiftKey) useBuilderStore.getState().redo();
        else useBuilderStore.getState().undo();
      } else if (!editing && key === "y") {
        e.preventDefault();
        useBuilderStore.getState().redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flush]);

  async function publish() {
    setPublishing(true);
    try {
      if (!(await flush())) {
        toast.error("Could not save your latest changes, so nothing was published.");
        return;
      }
      const res = await backend.publish();
      setPublished(true);
      toast.success("Published!", {
        description: res.username ? `Live at /${res.username}` : "Set a username to get a public link.",
        action: res.username
          ? { label: "Open", onClick: () => window.open(`/${res.username}`, "_blank", "noopener") }
          : undefined,
      });
    } catch (e) {
      toast.error(e instanceof BackendError ? e.message : "Could not publish.");
    } finally {
      setPublishing(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" /> Loading builder…
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:gap-2 sm:px-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={settingsHref}>
            <ArrowLeft className="mr-1 size-4" /> <span className="hidden sm:inline">Settings</span>
          </Link>
        </Button>
        <div className="mx-1 hidden h-5 w-px bg-border sm:block" />

        <div className="hidden items-center md:flex" role="group" aria-label="Device">
          {DEVICES.map(({ id, icon: Icon, label }) => (
            <Button
              key={id}
              variant={device === id ? "secondary" : "ghost"}
              size="icon"
              className="size-8"
              aria-label={label}
              aria-pressed={device === id}
              onClick={() => useBuilderStore.getState().setDevice(id)}
            >
              <Icon className="size-4" />
            </Button>
          ))}
        </div>

        <Button variant="ghost" size="icon" className="size-8" aria-label="Undo" disabled={!canUndo || locked} onClick={() => useBuilderStore.getState().undo()}>
          <Undo2 className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Redo" disabled={!canRedo || locked} onClick={() => useBuilderStore.getState().redo()}>
          <Redo2 className="size-4" />
        </Button>

        <div className="flex-1" />
        <SaveStatus />
        <HistoryDialog backend={backend} flush={flush} />

        {initial.username && published && (
          <Button asChild variant="ghost" size="sm">
            <a href={`/${initial.username}`} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="mr-1 size-4" /> <span className="hidden md:inline">View site</span>
            </a>
          </Button>
        )}
        <Button size="sm" className="shrink-0" disabled={publishing || locked || save === "conflict"} onClick={() => void publish()}>
          {publishing ? <Loader2 className="mr-1 size-4 animate-spin" /> : <CloudUpload className="mr-1 size-4" />}
          Publish
        </Button>

        <div className="ml-1 flex lg:hidden" role="group" aria-label="View">
          <Button variant={mobileView === "edit" ? "secondary" : "ghost"} size="icon" className="size-8" aria-label="Edit" onClick={() => setMobileView("edit")}>
            <PencilLine className="size-4" />
          </Button>
          <Button variant={mobileView === "preview" ? "secondary" : "ghost"} size="icon" className="size-8" aria-label="Preview" onClick={() => setMobileView("preview")}>
            <Eye className="size-4" />
          </Button>
        </div>
      </header>

      {save === "conflict" && (
        <div role="alert" className="flex items-center justify-center gap-3 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          This page was changed in another tab or session.
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>Reload</Button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        <aside className={cn("min-h-0 flex-col border-r", mobileView === "edit" ? "flex" : "hidden lg:flex")}>
          <div className="flex shrink-0 gap-1 border-b p-2" role="tablist" aria-label="Builder panels">
            {(["sections", "theme", "ai"] as const).map((t) => (
              <Button
                key={t}
                role="tab"
                aria-selected={tab === t}
                variant={tab === t ? "secondary" : "ghost"}
                size="sm"
                className="flex-1 capitalize"
                onClick={() => setTab(t)}
              >
                {t === "ai" ? "AI" : t}
              </Button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4" hidden={tab === "ai"}>
            {locked && (
              <p className="mb-3 flex items-center gap-2 rounded-md bg-primary/10 p-2 text-xs" role="status">
                <Loader2 className="size-3.5 animate-spin" /> The AI is editing. Manual edits are paused.
              </p>
            )}
            <div inert={locked} aria-busy={locked} className={cn(locked && "opacity-60")}>
              {tab === "sections" && <SectionsPanel />}
              {tab === "theme" && <ThemePanel />}
            </div>
          </div>
          {/* AiPanel stays mounted so a running request and chat history survive tab switches. */}
          <div className={cn("min-h-0 flex-1 flex-col p-4", tab === "ai" ? "flex" : "hidden")}>
            <AiPanel agentUrl={backend.agentUrl} threadId={initial.portfolioId} />
          </div>
        </aside>

        <main className={cn("min-h-0", mobileView === "preview" ? "block" : "hidden lg:block")}>
          <PreviewPane previewUrl={previewUrl} />
        </main>
      </div>
      <Toaster position="bottom-right" />
    </div>
  );
}
