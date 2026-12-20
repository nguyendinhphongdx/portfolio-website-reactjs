import { create } from "zustand";
import { DEFAULT_PAGE, type PageLite } from "./page";

// SPIKE store: the client owns the page and is the single source of truth.
interface SpikeState {
  page: PageLite;
  highlightId: string | null;
  log: string[];
  setPage: (page: PageLite) => void;
  highlight: (id: string | null) => void;
  pushLog: (line: string) => void;
}

export const useSpikeStore = create<SpikeState>((set) => ({
  page: DEFAULT_PAGE,
  highlightId: null,
  log: [],
  setPage: (page) => set({ page }),
  highlight: (highlightId) => set({ highlightId }),
  pushLog: (line) => set((s) => ({ log: [...s.log.slice(-40), line] })),
}));
