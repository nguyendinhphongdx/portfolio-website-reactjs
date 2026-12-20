"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HttpAgent } from "@ag-ui/client";
import type { Message } from "@ag-ui/core";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { CLIENT_TOOLS, PageLiteSchema } from "@/lib/builder/spike/page";
import { useSpikeStore } from "@/lib/builder/spike/store";

// SPIKE page (dev only): chat on the left, live preview on the right.

function textOf(m: Message): string {
  return typeof m.content === "string" ? m.content : "";
}

export default function SpikePage() {
  const { page, highlightId, log, setPage, highlight, pushLog } = useSpikeStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const agent = useMemo(
    () =>
      new HttpAgent({
        url: "/api/spike/agent",
        threadId: crypto.randomUUID(),
      }),
    []
  );

  useEffect(() => {
    if (!highlightId) return;
    sectionRefs.current[highlightId]?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    const t = setTimeout(() => highlight(null), 2500);
    return () => clearTimeout(t);
  }, [highlightId, highlight]);

  async function send(text: string) {
    if (!text.trim() || running) return;
    setInput("");
    setRunning(true);
    // The client is the source of truth: send the current page with every run.
    agent.setState({ page: useSpikeStore.getState().page });
    agent.addMessage({ id: crypto.randomUUID(), role: "user", content: text });
    setMessages([...agent.messages]);

    try {
      await agent.runAgent(
        { tools: [...CLIENT_TOOLS] as never },
        {
          onEvent: ({ event }) => pushLog(event.type),
          onMessagesChanged: ({ messages }) => setMessages([...messages]),
          onStateChanged: ({ state }) => {
            const parsed = PageLiteSchema.safeParse(state?.page);
            if (parsed.success) setPage(parsed.data);
            else pushLog("rejected invalid state from agent");
          },
          // Client tool: executed in the browser when the call is complete.
          onToolCallEndEvent: ({ toolCallName, toolCallArgs }) => {
            if (toolCallName === "highlightSection") {
              highlight(String(toolCallArgs.id));
              pushLog(`client tool: highlightSection(${String(toolCallArgs.id)})`);
            }
          },
        }
      );
    } catch (e) {
      pushLog(`error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRunning(false);
    }
  }

  const visibleMessages = messages.filter(
    (m) => (m.role === "user" || m.role === "assistant") && textOf(m)
  );

  return (
    <div className="grid h-screen grid-cols-[380px_1fr]">
      <aside className="flex min-h-0 flex-col border-r">
        <div className="border-b p-3 text-sm font-medium">
          Spike: LangGraph + AG-UI
        </div>
        <Conversation className="min-h-0">
          <ConversationContent>
            {visibleMessages.length === 0 && (
              <ConversationEmptyState
                title="Thử một yêu cầu"
                description="“đổi màu chủ đạo sang xanh lá” hoặc “cho mình xem phần dự án”"
              />
            )}
            {visibleMessages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === "user"
                    ? "ml-8 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
                    : "mr-8 rounded-lg bg-muted px-3 py-2 text-sm"
                }
              >
                {textOf(m)}
              </div>
            ))}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
        <details className="border-t px-3 py-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">Sự kiện AG-UI ({log.length})</summary>
          <pre data-testid="event-log" className="mt-2 max-h-40 overflow-auto">
            {log.join("\n")}
          </pre>
        </details>
        <form
          className="flex gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Nhắn cho agent…"
            disabled={running}
          />
          <Button type="submit" size="icon" disabled={running || !input.trim()}>
            <Send className="size-4" />
          </Button>
        </form>
      </aside>

      <main
        className="min-h-0 overflow-auto p-6"
        style={{ background: page.theme.mode === "dark" ? "#0b0b0f" : "#fafafa" }}
      >
        <div className="mx-auto max-w-3xl space-y-6">
          {page.sections
            .filter((s) => s.visible)
            .map((s) => (
              <div
                key={s.id}
                ref={(el) => {
                  sectionRefs.current[s.id] = el;
                }}
                data-section-id={s.id}
                className="rounded-xl border p-8 transition-all duration-300"
                style={{
                  background: `color-mix(in srgb, ${page.theme.primary} 14%, white)`,
                  borderColor: page.theme.primary,
                  boxShadow:
                    highlightId === s.id
                      ? `0 0 0 4px ${page.theme.primary}`
                      : undefined,
                }}
              >
                <div
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: page.theme.primary }}
                >
                  {s.type} · {s.variant}
                </div>
                <div className="mt-2 h-16 rounded-md bg-white/60" />
              </div>
            ))}
          <p data-testid="primary" className="text-xs text-muted-foreground">
            primary = {page.theme.primary}
          </p>
        </div>
      </main>
    </div>
  );
}
