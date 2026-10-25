import { DatasetDomain } from './domain';

export interface WidgetConfig {
  widget_id: string;
  title: string;
  widget_type: "KPI_CARD" | "BAR_CHART" | "LINE_CHART" | "SCATTER_PLOT" | "PIE_CHART" | "TABLE" | "FILTER_PANEL" | string;
  metric_column?: string | null;
  dimension_column?: string | null;
  chart_type?: string | null;
  grid_row: number;
  grid_col: number;
  grid_width: number;
  grid_height: number;
  options?: Record<string, string>;
}

export interface DashboardTab {
  tab_id: string;
  tab_name: string;
  description: string;
  widgets: WidgetConfig[];
}

export interface DashboardRecommendationReport {
  dashboard_title: string;
  description: string;
  domain: DatasetDomain;
  tabs: DashboardTab[];
  global_filters: string[];
  time_intelligence_dimensions: string[];
}

/** The values behind a recommended chart, computed by the server from the cleaned data. A refused or unavailable series has a reason and no points. */
export interface WidgetSeries {
  status: 'ok' | 'refused' | 'unavailable' | 'unsupported';
  widget_id: string;
  title: string;
  reason?: string;
  chart_type?: string;
  metric?: string;
  dimension?: string;
  /** sum | mean | last | distinct */
  aggregate?: string;
  /** "Sum of Sales by Category": what the chart shows, in words. */
  aggregate_text?: string;
  value_kind?: 'money' | 'count' | 'number';
  grain?: 'month' | 'category';
  points?: { label: string; value: number; rows: number }[];
  rows_used?: number;
  rows_total?: number;
  groups_total?: number;
  groups_shown?: number;
}
