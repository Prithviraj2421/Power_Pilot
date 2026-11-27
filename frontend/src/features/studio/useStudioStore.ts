import { create } from 'zustand';
import type { StudioRequest } from './types';

export interface StudioChoices {
  from: string | null;
  to: string | null;
  categories: Record<string, string[]>;
  measure: string | null;
  dimension: string | null;
}

interface StudioState extends StudioChoices {
  datasetId: string | null;
  /** A different dataset starts from a clean page: filters on one file's columns mean nothing on another's. */
  selectDataset: (datasetId: string | null) => void;
  setDateRange: (from: string | null, to: string | null) => void;
  /** Add the value to the filter on `column`, or take it out when it is already there (a click on a bar toggles). */
  toggleValue: (column: string, value: string) => void;
  setValues: (column: string, values: string[]) => void;
  clearColumn: (column: string) => void;
  clearFilters: () => void;
  setMeasure: (measure: string | null) => void;
  setDimension: (dimension: string | null) => void;
}

const blank: StudioChoices = { from: null, to: null, categories: {}, measure: null, dimension: null };

export const useStudioStore = create<StudioState>((set) => ({
  ...blank,
  datasetId: null,
  selectDataset: (datasetId) => set((s) => (s.datasetId === datasetId ? s : { ...blank, datasetId })),
  setDateRange: (from, to) => set({ from, to }),
  toggleValue: (column, value) =>
    set((s) => {
      const current = s.categories[column] ?? [];
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
      const { [column]: _removed, ...rest } = s.categories;
      void _removed;
      return { categories: next.length ? { ...rest, [column]: next } : rest };
    }),
  setValues: (column, values) =>
    set((s) => {
      const { [column]: _removed, ...rest } = s.categories;
      void _removed;
      return { categories: values.length ? { ...rest, [column]: values } : rest };
    }),
  clearColumn: (column) =>
    set((s) => {
      const { [column]: _removed, ...rest } = s.categories;
      void _removed;
      return { categories: rest };
    }),
  clearFilters: () => set({ from: null, to: null, categories: {} }),
  setMeasure: (measure) => set({ measure }),
  setDimension: (dimension) => set({ dimension }),
}));

/** The request body for the choices made: dates only when one is set, only columns with values chosen. */
export function toRequest(choices: StudioChoices): StudioRequest {
  return {
    filters: { ...(choices.from || choices.to ? { date: { from: choices.from, to: choices.to } } : {}), categories: choices.categories },
    measure: choices.measure,
    dimension: choices.dimension,
  };
}
