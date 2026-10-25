import { create } from 'zustand';

interface ExplainState {
  /** The KPI whose explanation is open in the slide-over, by name; null when it is closed. */
  kpiName: string | null;
  open: (kpiName: string) => void;
  close: () => void;
}

/** One slide-over for the whole workspace: a KPI card, an overview tile or a copilot citation can all open the same explanation. */
export const useExplainStore = create<ExplainState>((set) => ({
  kpiName: null,
  open: (kpiName) => set({ kpiName }),
  close: () => set({ kpiName: null }),
}));
