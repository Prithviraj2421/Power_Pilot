/** The dashboard's server payload (backend/app/intelligence/dashboard/studio.py). Every value in it was computed on the rows that passed the filters. */

export type ValueKind = 'money' | 'number' | 'count' | 'percent';

export interface NumberPart {
  value: number | null;
  kind: ValueKind | 'percent';
}
export type CalloutPart = { text: string } | NumberPart;

export interface Callout {
  id: string;
  title: string;
  parts: CalloutPart[];
}

export interface SlicerValue {
  value: string;
  rows: number;
}
export interface Slicer {
  column: string;
  values: SlicerValue[];
  distinct: number;
}
export interface MeasureOption {
  column: string;
  label: string;
  aggregate: 'sum' | 'mean' | 'last' | 'distinct';
  text: string;
  value_kind: ValueKind;
  default: boolean;
}
export interface DimensionOption {
  column: string;
  default: boolean;
}

export interface Catalog {
  date: { column: string; min: string; max: string } | null;
  slicers: Slicer[];
  measures: MeasureOption[];
  dimensions: DimensionOption[];
}

export interface Compare {
  label: string;
  current: number | null;
  previous: number | null;
  change_pct: number | null;
}
export interface KpiTile {
  name: string;
  question: string;
  value: number | null;
  value_kind: string;
  compare: Compare | null;
  spark: { label: string; value: number | null }[];
  formula: string | null;
}

export interface Provenance {
  measure: string;
  aggregate: string;
  text: string;
  rows_used: number;
  rows_total: number;
  why: string;
}

interface ChartBase {
  id: string;
  title: string;
}
export interface UnavailableChart extends ChartBase {
  type: 'note';
  status: 'unavailable';
  reason: string;
}
interface OkChart extends ChartBase {
  status: 'ok';
  provenance: Provenance;
  value_kind: ValueKind;
}
export interface Point {
  label: string;
  value: number | null;
  rows?: number;
  share?: number | null;
}
export interface LineChart extends OkChart {
  type: 'line';
  points: Point[];
  partial_last: boolean;
  reference: number | null;
}
export interface BarChart extends OkChart {
  type: 'bar' | 'donut';
  dimension?: string;
  points: Point[];
  groups_total?: number;
  groups_shown?: number;
  total?: number | null;
}
export interface StackedChart extends OkChart {
  type: 'stacked';
  dimension: string;
  months: string[];
  series: { name: string; values: (number | null)[] }[];
}
export interface HistogramChart extends OkChart {
  type: 'histogram';
  bins: { from: number | null; to: number | null; count: number }[];
  outside: number;
}
export interface ScatterChart extends Omit<OkChart, 'value_kind'> {
  type: 'scatter';
  x: string;
  y: string;
  r: number | null;
  points: { x: number | null; y: number | null }[];
  points_total: number;
}
export interface TableChart extends OkChart {
  type: 'table';
  dimension: string;
  rows: { label: string; value: number | null; share: number | null; rows: number }[];
}
export type Chart = UnavailableChart | LineChart | BarChart | StackedChart | HistogramChart | ScatterChart | TableChart;

export interface Applied {
  date: { from: string | null; to: string | null } | null;
  categories: Record<string, string[]>;
  active: boolean;
  measure: string | null;
  dimension: string | null;
}

export interface DashboardView {
  catalog: Catalog;
  applied: Applied;
  summary: { rows_total: number; rows_used: number; date_from: string | null; date_to: string | null };
  kpis: KpiTile[];
  charts: Chart[];
  callouts: Callout[];
  empty?: string;
}

/** What the person has chosen: the request body. */
export interface StudioRequest {
  filters: { date?: { from: string | null; to: string | null }; categories: Record<string, string[]> };
  measure: string | null;
  dimension: string | null;
}
