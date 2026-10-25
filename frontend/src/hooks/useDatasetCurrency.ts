import { useAnalysisStore } from '../store/useAnalysisStore';

/** The dataset's currency as the backend found it from evidence in the data (e.g. "INR"), or null. Never assumed. */
export function useDatasetCurrency(): string | null {
  return useAnalysisStore((s) => s.intelligenceResult?.dataset_profile?.metadata?.currency ?? null);
}
