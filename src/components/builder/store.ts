import { create } from "zustand";
import { DEFAULT_PAGE } from "@/lib/builder/presets";
import type { Page, PageContent } from "@/lib/builder/schema";

export type Device = "desktop" | "tablet" | "mobile";
export type SaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict";

const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000;

interface BuilderStore {
  page: Page;
  content: PageContent;
  past: Page[];
  future: Page[];
  rev: number;
  save: SaveStatus;
  saveError: string | null;
  selectedId: string | null;
  /** A block inside the selected layout section. May be stale after edits; readers must check it exists. */
  selectedBlockId: string | null;
  highlightId: string | null;
  device: Device;
  /** True while the AI is editing: manual edits are blocked so the two cannot clash. */
  locked: boolean;
  /** While an agent run is in flight its many changes become ONE undo step. */
  batchBase: Page | null;
  lastKey: string | null;
  lastAt: number;

  init: (input: { page: Page; rev: number; content: PageContent; dirty?: boolean }) => void;
  /** A user edit. `key` coalesces rapid edits to the same field into one undo step. */
  apply: (page: Page, opts?: { key?: string }) => void;
  /** A change that came from outside the user's hands (agent, server sanitizing). */
  applyRemote: (page: Page) => void;
  beginBatch: () => void;
  endBatch: () => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  selectBlock: (blockId: string | null, sectionId?: string) => void;
  highlight: (id: string | null) => void;
  setDevice: (d: Device) => void;
  setLocked: (v: boolean) => void;
  setSave: (s: SaveStatus, error?: string | null) => void;
  markSaved: (rev: number, sent: Page, serverPage: Page) => void;
  replaceAll: (page: Page, rev: number) => void;
}

export const useBuilderStore = create<BuilderStore>((set, get) => ({
  page: DEFAULT_PAGE,
  content: {} as PageContent,
  past: [],
  future: [],
  rev: 0,
  save: "saved",
  saveError: null,
  selectedId: null,
  selectedBlockId: null,
  highlightId: null,
  device: "desktop",
  locked: false,
  batchBase: null,
  lastKey: null,
  lastAt: 0,

  init: ({ page, rev, content, dirty }) =>
    set({
      page,
      rev,
      content,
      past: [],
      future: [],
      save: dirty ? "dirty" : "saved",
      saveError: null,
      selectedId: null,
      highlightId: null,
      batchBase: null,
      lastKey: null,
    }),

  apply: (page, opts) => {
    const s = get();
    if (page === s.page) return;
    const now = Date.now();
    const coalesce =
      !!opts?.key && opts.key === s.lastKey && now - s.lastAt < COALESCE_MS;
    const pushHistory = s.batchBase === null && !coalesce;
    set({
      page,
      past: pushHistory ? [...s.past, s.page].slice(-HISTORY_LIMIT) : s.past,
      future: [],
      save: s.save === "conflict" ? "conflict" : "dirty",
      lastKey: opts?.key ?? null,
      lastAt: now,
      selectedId:
        s.selectedId && page.sections.some((x) => x.id === s.selectedId)
          ? s.selectedId
          : null,
    });
  },

  applyRemote: (page) => {
    const s = get();
    if (page === s.page) return;
    set({
      page,
      save: s.save === "conflict" ? "conflict" : "dirty",
      lastKey: null,
      selectedId:
        s.selectedId && page.sections.some((x) => x.id === s.selectedId)
          ? s.selectedId
          : null,
    });
  },

  beginBatch: () => set((s) => (s.batchBase ? s : { batchBase: s.page, lastKey: null })),

  endBatch: () =>
    set((s) => {
      if (!s.batchBase) return s;
      const changed = s.batchBase !== s.page;
      return {
        batchBase: null,
        past: changed ? [...s.past, s.batchBase].slice(-HISTORY_LIMIT) : s.past,
        future: changed ? [] : s.future,
      };
    }),

  undo: () => {
    const s = get();
    if (s.batchBase || s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    set({
      page: prev,
      past: s.past.slice(0, -1),
      future: [s.page, ...s.future].slice(0, HISTORY_LIMIT),
      save: s.save === "conflict" ? "conflict" : "dirty",
      lastKey: null,
      selectedId: s.selectedId && prev.sections.some((x) => x.id === s.selectedId) ? s.selectedId : null,
    });
  },

  redo: () => {
    const s = get();
    if (s.batchBase || s.future.length === 0) return;
    const next = s.future[0];
    set({
      page: next,
      past: [...s.past, s.page].slice(-HISTORY_LIMIT),
      future: s.future.slice(1),
      save: s.save === "conflict" ? "conflict" : "dirty",
      lastKey: null,
      selectedId: s.selectedId && next.sections.some((x) => x.id === s.selectedId) ? s.selectedId : null,
    });
  },

  select: (selectedId) => set({ selectedId, selectedBlockId: null }),
  selectBlock: (selectedBlockId, sectionId) =>
    set((s) => ({ selectedBlockId, selectedId: sectionId ?? s.selectedId })),
  highlight: (highlightId) => set({ highlightId }),
  setDevice: (device) => set({ device }),
  setLocked: (locked) => set({ locked }),
  setSave: (save, saveError = null) => set({ save, saveError }),

  markSaved: (rev, sent, serverPage) => {
    const s = get();
    if (s.page === sent) {
      // Server may have cleaned custom HTML; adopt its version without an undo step.
      const differs = JSON.stringify(serverPage) !== JSON.stringify(sent);
      set({ rev, save: "saved", saveError: null, page: differs ? serverPage : s.page });
    } else {
      set({ rev, save: "dirty", saveError: null }); // edited while saving: save again
    }
  },

  replaceAll: (page, rev) =>
    set({ page, rev, past: [], future: [], save: "saved", saveError: null, selectedId: null, batchBase: null }),
}));
