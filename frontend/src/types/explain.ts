import type { DatasetRecord } from './dataset';
import type { MasterIntelligenceResult } from './master';

export type ExplainLanguage = 'en' | 'hi' | 'mr';
export type SpotCheckAnswer = 'yes' | 'no' | 'dont_know';

export interface ExplainRoleChoice {
  role: string;
  chosen: string;
  set_by: 'detected' | 'you';
  text: string;
  alternatives: { column: string; reason: string }[];
}

/** The explanation card of one KPI, built by the server from the KPI's recorded decision trace. */
export interface ExplainCard {
  kpi_id: string;
  name: string;
  lang: ExplainLanguage;
  value: number | null;
  value_text: string | null;
  /** "12.35 lakh", only for money in INR */
  value_words: string | null;
  currency: string | null;
  titles: Record<'question' | 'how' | 'rows' | 'why' | 'left_out' | 'check' | 'confidence' | 'warnings' | 'usefulness' | 'technical', string>;
  question: string;
  how: string;
  rows: {
    summary: string;
    note: string;
    used: number;
    total: number;
    columns: string[];
    sample: Record<string, string | number | null>[];
    link: string;
  };
  why_columns: ExplainRoleChoice[];
  additivity: { column: string; class: string; reason: string; confidence: number }[];
  left_out: { reason: string; count: number; example_rows: (number | string)[]; text: string }[];
  check: { question: string; value: number | null; value_text?: string; label?: string; kind: string; filter_ir?: Record<string, unknown>[] };
  confidence: { level: 'high' | 'medium' | 'low'; text: string; reasons: string[] };
  warnings: string[];
  usefulness: { score: number | null; useful: boolean; text: string; reasons: string[] };
  notes: string[];
  technical: { dax: string | null; lines: { indent: number; code: string; text: string }[] };
  rephrased: boolean;
  rephrase_note: string | null;
  feedback?: { spot_check: SpotCheckAnswer | null };
}

/** One page of the rows that went into a KPI (GET .../kpis/{id}/rows). */
export interface KpiRowsPage {
  columns: string[];
  total: number;
  offset: number;
  limit: number;
  rows: Record<string, string | number | null>[];
}

export interface FixOption {
  column: string;
  reason: string;
  /** PowerPilot would refuse to add this column up (a price, a rate, an id) */
  refused: boolean;
}

export interface FixAlternatives {
  role: string;
  chosen: string | null;
  options: FixOption[];
}

export interface SpotCheckResponse {
  status: string;
  kpi_id: string;
  answer: SpotCheckAnswer;
  alternatives?: FixAlternatives[];
}

export interface FixResponse {
  status: string;
  applied: boolean;
  can_force?: boolean;
  reason?: string;
  hint?: string;
  kpi_id?: string | null;
  dataset?: DatasetRecord;
  result?: MasterIntelligenceResult;
}
