import { DatasetDomain } from './domain';
import { Priority } from './insight';

/** The parts of a KPI's recorded decision trace the UI reads (the full trace is what the explanation card is built from). */
export interface KPITraceSummary {
  question?: string;
  /** The checks the KPI went through: correct, sensible, useful (and engine when Power BI's own engine was asked). */
  gates?: { name: string; passed: boolean; reasons: { text: string }[] }[];
  roles?: { role: string; chosen: string | null }[];
  rows?: { total: number; used: number; skipped?: { reason: string; count: number }[] } | null;
  basis?: string;
  key?: string;
}

/** How a value is written: money, percent, count or a plain number. Decided by the server from the KPI's expression. */
export type KpiValueKind = 'money' | 'percent' | 'count' | 'number';

export interface KPIRecommendation {
  name: string;
  priority: Priority;
  confidence: number;
  reason: string;
  formula?: string | null;
  /** A baseline computed from the data, or an explicitly labelled example, or a note that there is none. */
  target_threshold?: string | null;
  business_impact?: string | null;
  /** The value of the KPI computed on the cleaned dataset. Present only when `verified`. */
  computed_value?: number | null;
  /** True when the KPI's columns exist, the DAX matches them, and the computed value is finite. */
  verified?: boolean;
  verification_note?: string;
  /** The question this KPI answers, in plain words. */
  question?: string;
  /** Calculated correctly (`verified`) AND worth calculating this way (never a sum of a price or an id). */
  sensible?: boolean;
  warnings?: string[];
  /** 0-1: does it vary, cover most rows and add something the other KPIs do not. */
  usefulness_score?: number | null;
  useful?: boolean;
  usefulness_reasons?: string[];
  /** Added because the domain's own KPIs were few: one generic KPI for a numeric column, listed after the domain's. */
  generic?: boolean;
  value_kind?: KpiValueKind | '';
  /** What the engine recorded while building it: columns chosen, rows used. */
  trace?: KPITraceSummary | null;
}

export interface KPIReport {
  primary_kpis: KPIRecommendation[];
  secondary_kpis: KPIRecommendation[];
  all_kpis: KPIRecommendation[];
  /** KPIs that failed verification. They are never exported as measures. */
  rejected_kpis?: KPIRecommendation[];
  domain: DatasetDomain;
  total_kpis_recommended: number;
}
