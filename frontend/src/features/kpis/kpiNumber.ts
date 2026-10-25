import type { KPIRecommendation } from '../../types';
import type { NumberStatus, Provenance } from '../../components/ui/VerifiedNumber';

/** verified: recomputed and sensible. ambiguous: computed, but flagged (a warning, or not a sensible way to add it up). failed: not reproduced. Nothing recorded: derived. */
export function kpiStatus(kpi: Pick<KPIRecommendation, 'verified' | 'sensible' | 'warnings' | 'computed_value'>): NumberStatus {
  if (kpi.verified === undefined) return 'derived';
  if (!kpi.verified) return 'failed';
  if (kpi.sensible === false || (kpi.warnings?.length ?? 0) > 0) return 'ambiguous';
  return 'verified';
}

/** Only what the server recorded: nothing here is written by the UI. Undefined when there is nothing to show. */
export function kpiProvenance(kpi: KPIRecommendation): Provenance | undefined {
  const trace = kpi.trace;
  const columns = Array.from(new Set((trace?.roles ?? []).map((r) => r.chosen).filter((c): c is string => !!c)));
  const notes = [kpi.verification_note, ...(kpi.warnings ?? [])].filter((n): n is string => !!n);
  const provenance: Provenance = {
    question: kpi.question || trace?.question || null,
    formula: kpi.formula ?? null,
    columns,
    rowsUsed: trace?.rows?.used,
    rowsTotal: trace?.rows?.total,
    notes,
  };
  const empty = !provenance.question && !provenance.formula && columns.length === 0 && provenance.rowsTotal === undefined && notes.length === 0;
  return empty ? undefined : provenance;
}
