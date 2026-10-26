import { create } from 'zustand';

export interface ExplainOptions {
  /** The dataset the KPI belongs to; the analysed dataset when omitted (a table of a live Power BI model has its own). */
  datasetId?: string;
  /** Offer "pick the right column". Off inside Power BI, where the list of measures is built from a fixed read of the model. */
  allowFix?: boolean;
}

interface ExplainState {
  /** The KPI whose explanation is open in the slide-over, by name; null when it is closed. */
  kpiName: string | null;
  datasetId: string | null;
  allowFix: boolean;
  open: (kpiName: string, options?: ExplainOptions) => void;
  close: () => void;
}

/** One slide-over for the whole app: a KPI card, an overview tile or a live KPI row can all open the same explanation. */
export const useExplainStore = create<ExplainState>((set) => ({
  kpiName: null,
  datasetId: null,
  allowFix: true,
  open: (kpiName, options = {}) => set({ kpiName, datasetId: options.datasetId ?? null, allowFix: options.allowFix ?? true }),
  close: () => set({ kpiName: null, datasetId: null, allowFix: true }),
}));
