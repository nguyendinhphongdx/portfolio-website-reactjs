"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HttpAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { Loader2, SendHorizontal, Sparkles, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { PageSchema } from "@/lib/builder/schema";
import { cn } from "@/lib/utils";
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
  return typeof m.content === "string" ? m.content : "";
}

export function AiPanel({ agentUrl, threadId }: { agentUrl: string; threadId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [activity, setActivity] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);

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

  async function send(raw: string) {
    const text = raw.trim();
    if (!text || runningRef.current) return;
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

    // The browser owns the page: send the current version with every run.
    agent.setState({ page: store.page });
    agent.messages = agent.messages.slice(-MAX_HISTORY);
    agent.addMessage({ id: crypto.randomUUID(), role: "user", content: text });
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

  const visible = messages.filter((m) => (m.role === "user" || m.role === "assistant") && textOf(m));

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
        className="flex items-end gap-2 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <Textarea
          value={input}
          rows={2}
          maxLength={2000}
          disabled={running}
          placeholder="e.g. make the hero centered and the colors warmer"
          className="min-h-0 resize-none"
          onChange={(e) => setInput(e.target.value)}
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
          <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim()}>
            <SendHorizontal className="size-4" />
          </Button>
        )}
      </form>
    </div>
  );
}
