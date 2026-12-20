import { EventType, type BaseEvent } from "@ag-ui/core";

export { EventType };
export type { BaseEvent };

export function ev(type: EventType, rest: Record<string, unknown> = {}): BaseEvent {
  return { type, timestamp: Date.now(), ...rest } as unknown as BaseEvent;
}

/** Minimal async queue: producers push, one consumer iterates until close(). */
export class EventQueue {
  private items: BaseEvent[] = [];
  private waiter: (() => void) | null = null;
  private closed = false;

  push(event: BaseEvent) {
    if (this.closed) return;
    this.items.push(event);
    this.wake();
  }

  close() {
    this.closed = true;
    this.wake();
  }

  private wake() {
    const w = this.waiter;
    this.waiter = null;
    w?.();
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<BaseEvent> {
    for (;;) {
      while (this.items.length > 0) yield this.items.shift()!;
      if (this.closed) return;
      await new Promise<void>((resolve) => (this.waiter = resolve));
    }
  }
}
