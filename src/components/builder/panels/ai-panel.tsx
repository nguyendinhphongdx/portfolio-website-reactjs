"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HttpAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { ImagePlus, Loader2, SendHorizontal, Sparkles, Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { PageSchema } from "@/lib/builder/schema";
import { cn } from "@/lib/utils";
import {
  AttachError,
  MAX_ATTACHMENTS,
  isAcceptableImage,
  prepareImage,
  type Attachment,
} from "../image-attach";
import { useBuilderStore } from "../store";

const SUGGESTIONS = [
  "Switch to a dark theme with a teal accent",
  "Use the Editorial preset",
  "Add a custom block with an animated aurora gradient and my name",
  "Make the projects section a list and move it above skills",
];

const TOOL_LABELS: Record<string, string> = {
  setTheme: "Updating theme",
  addSection: "Adding a section",
  updateSection: "Editing a section",
  changeVariant: "Changing layout",
  moveSection: "Reordering",
  removeSection: "Removing a section",
  setSectionVisible: "Toggling visibility",
  applyPreset: "Applying preset",
  generateCustomBlock: "Designing a custom block",
  highlightSection: "Showing you",
  selectSection: "Selecting",
  readPage: "Reading the page",
};

const MAX_HISTORY = 12;

function textOf(m: Message): string {
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) {
    return m.content
      .map((p) => (p && typeof p === "object" && "text" in p && typeof p.text === "string" ? p.text : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/** Older turns are re-sent as text only: images are uploaded once, with the message they belong to. */
function withoutImages(m: Message): Message {
  if (m.role !== "user" || !Array.isArray(m.content)) return m;
  return { ...m, content: textOf(m) } as Message;
}

export function AiPanel({ agentUrl, threadId }: { agentUrl: string; threadId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [activity, setActivity] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});
  const [dragging, setDragging] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const agent = useMemo(() => new HttpAgent({ url: agentUrl, threadId }), [agentUrl, threadId]);

  // Leaving the panel mid-run must not leave the editor locked.
  useEffect(
    () => () => {
      if (runningRef.current) {
        agent.abortRun();
        useBuilderStore.getState().endBatch();
        useBuilderStore.getState().setLocked(false);
      }
    },
    [agent]
  );

  async function addFiles(files: File[]) {
    const images = files.filter(isAcceptableImage);
    if (files.length > 0 && images.length === 0) {
      toast.error("Only PNG, JPEG, WebP or GIF images are supported.");
      return;
    }
    const room = MAX_ATTACHMENTS - attachments.length;
    if (room <= 0) {
      toast.error(`You can attach up to ${MAX_ATTACHMENTS} images.`);
      return;
    }
    if (images.length > room) toast.message(`Only the first ${room} image(s) were added.`);
    for (const file of images.slice(0, room)) {
      try {
        const att = await prepareImage(file);
        setAttachments((a) => (a.length < MAX_ATTACHMENTS ? [...a, att] : a));
      } catch (e) {
        toast.error(e instanceof AttachError ? e.message : "Could not add that image.");
      }
    }
  }

  async function send(raw: string) {
    const typed = raw.trim();
    const images = attachments;
    if ((!typed && images.length === 0) || runningRef.current) return;
    const text = typed || "Use the attached image(s) as the reference.";
    const store = useBuilderStore.getState();
    if (store.save === "conflict") {
      toast.error("Reload the page first: it was changed elsewhere.");
      return;
    }

    runningRef.current = true;
    setRunning(true);
    setError(null);
    setActivity([]);
    setInput("");
    setAttachments([]);

    // The browser owns the page: send the current version with every run.
    agent.setState({ page: store.page });
    agent.messages = agent.messages.slice(-MAX_HISTORY).map(withoutImages);
    const messageId = crypto.randomUUID();
    if (images.length > 0) setThumbs((t) => ({ ...t, [messageId]: images.map((i) => i.preview) }));
    agent.addMessage({
      id: messageId,
      role: "user",
      content:
        images.length > 0
          ? [
              { type: "text", text },
              ...images.map((i) => ({
                type: "image" as const,
                source: { type: "data" as const, value: i.base64, mimeType: i.mimeType },
              })),
            ]
          : text,
    });
    setMessages([...agent.messages]);

    store.beginBatch(); // the whole run becomes a single undo step
    store.setLocked(true);

    try {
      await agent.runAgent(
        {},
        {
          onMessagesChanged: ({ messages }) => setMessages([...messages]),
          onStateChanged: ({ state }) => {
            const parsed = PageSchema.safeParse((state as { page?: unknown } | undefined)?.page);
            if (!parsed.success) return;
            const current = useBuilderStore.getState().page;
            // Compare by content: a replayed snapshot must not count as a change.
            if (JSON.stringify(parsed.data) !== JSON.stringify(current)) {
              useBuilderStore.getState().applyRemote(parsed.data);
            }
          },
          onToolCallStartEvent: ({ event }) => {
            const label = TOOL_LABELS[event.toolCallName] ?? event.toolCallName;
            setActivity((a) => (a[a.length - 1] === label ? a : [...a, label]));
          },
          // Client-side tools: the server asks, the browser performs.
          onToolCallEndEvent: ({ toolCallName, toolCallArgs }) => {
            const id = typeof toolCallArgs?.id === "string" ? toolCallArgs.id : null;
            const s = useBuilderStore.getState();
            if (!id || !s.page.sections.some((x) => x.id === id)) return;
            if (toolCallName === "highlightSection") {
              s.highlight(id);
              setTimeout(() => useBuilderStore.getState().highlight(null), 2500);
            } else if (toolCallName === "selectSection") {
              s.select(id);
            }
          },
          onRunErrorEvent: ({ event }) => setError(event.message),
        }
      );
    } catch (e) {
      const aborted = e instanceof Error && /abort/i.test(e.message + e.name);
      if (!aborted) setError(e instanceof Error ? e.message : "The AI request failed.");
    } finally {
      runningRef.current = false;
      setRunning(false);
      setActivity([]);
      useBuilderStore.getState().endBatch();
      useBuilderStore.getState().setLocked(false);
    }
  }

  const visible = messages.filter(
    (m) => (m.role === "user" || m.role === "assistant") && (textOf(m) || thumbs[m.id]?.length)
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-3 p-0">
          {visible.length === 0 && (
            <ConversationEmptyState
              icon={<Sparkles className="size-8" />}
              title="Describe the change you want"
              description="The AI edits your page step by step. Every request is one undo step."
            />
          )}
          {visible.map((m) => (
            <div
              key={m.id}
              className={cn(
                "max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm",
                m.role === "user"
                  ? "ml-auto bg-primary text-primary-foreground"
                  : "mr-auto bg-muted"
              )}
            >
              {thumbs[m.id]?.length ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {thumbs[m.id].map((src, i) => (
                    <button key={i} type="button" aria-label={`View image ${i + 1}`} onClick={() => setLightbox(src)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`Attachment ${i + 1}`} className="h-16 w-16 cursor-zoom-in rounded-md object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
              {textOf(m)}
            </div>
          ))}
          {running && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="size-3.5 animate-spin" />
              {activity.length ? `${activity[activity.length - 1]}…` : "Thinking…"}
            </div>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {visible.length === 0 && !running && (
        <div className="flex flex-wrap gap-1.5 pb-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void send(s)}
              className="rounded-full border px-3 py-1 text-left text-xs transition-colors hover:border-primary hover:text-primary"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        className={cn("space-y-2 pt-2", dragging && "rounded-lg ring-2 ring-primary")}
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        onDragOver={(e) => {
          if (running) return;
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          setDragging(false);
          if (running || e.dataTransfer.files.length === 0) return;
          e.preventDefault();
          void addFiles(Array.from(e.dataTransfer.files));
        }}
      >
        {attachments.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Attached images">
            {attachments.map((a, i) => (
              <li key={a.id} className="relative">
                <button type="button" aria-label={`View image ${i + 1}`} onClick={() => setLightbox(a.preview)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.preview} alt={`Attachment ${i + 1}`} className="h-14 w-14 cursor-zoom-in rounded-md border object-cover" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove image ${i + 1}`}
                  className="absolute -right-1.5 -top-1.5 rounded-full border bg-background p-0.5 shadow"
                  onClick={() => setAttachments((all) => all.filter((x) => x.id !== a.id))}
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Attach image"
            disabled={running || attachments.length >= MAX_ATTACHMENTS}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus className="size-4" />
          </Button>
          <Textarea
            value={input}
            rows={2}
            maxLength={2000}
            disabled={running}
            placeholder="Describe a change, or paste / drop an image…"
            className="min-h-0 resize-none"
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files).filter(isAcceptableImage);
              if (files.length > 0) {
                e.preventDefault(); // keep pasted images out of the text box
                void addFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          {running ? (
            <Button type="button" size="icon" variant="outline" aria-label="Stop" onClick={() => agent.abortRun()}>
              <Square className="size-4" />
            </Button>
          ) : (
            <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim() && attachments.length === 0}>
              <SendHorizontal className="size-4" />
            </Button>
          )}
        </div>
      </form>
      <Dialog open={lightbox !== null} onOpenChange={(o) => !o && setLightbox(null)}>
        <DialogContent className="max-w-[min(95vw,1100px)] p-2 sm:max-w-[min(95vw,1100px)]">
          <DialogTitle className="sr-only">Image preview</DialogTitle>
          <DialogDescription className="sr-only">Full-size view of the attached image</DialogDescription>
          {lightbox && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightbox} alt="Full-size attachment" className="max-h-[85vh] w-full rounded-md object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
