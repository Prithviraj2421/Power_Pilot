import type { DashboardRecommendationReport, Insight, KPIRecommendation, KPIReport, RelationshipReport, WidgetConfig } from '../../types';

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const CHARTS = ['BAR_CHART', 'LINE_CHART', 'PIE_CHART'];

/** The KPIs worth showing first: useful ones before those flagged not useful, the domain's own before generic top-ups, then the more useful (higher score) first. */
export function rankKpis(report?: KPIReport | null): KPIRecommendation[] {
  const kpis = [...(report?.all_kpis ?? [])];
  return kpis.sort((a, b) => {
    const byUseful = Number(b.useful !== false) - Number(a.useful !== false);
    if (byUseful) return byUseful;
    const byGeneric = Number(!!a.generic) - Number(!!b.generic);
    if (byGeneric) return byGeneric;
    return (b.usefulness_score ?? -1) - (a.usefulness_score ?? -1);
  });
}

/**
 * Most severe first; ties keep the engine's order (it ranks them already). The "Core Metric Alignment" insights are left out here: they only restate a
 * KPI (and carry the KPI's priority as a severity), and the KPI tiles above already show every one of them. The Insights tab still lists them.
 */
export function topInsights(insights: Insight[] | undefined, count = 5): Insight[] {
  return [...(insights ?? [])]
    .filter((insight) => insight.category !== 'KPI')
    .map((insight, index) => ({ insight, index }))
    .sort((a, b) => (SEVERITY_RANK[a.insight.severity] ?? 4) - (SEVERITY_RANK[b.insight.severity] ?? 4) || a.index - b.index)
    .slice(0, count)
    .map((entry) => entry.insight);
}

/** The first chart widgets of the dashboard, one per measure-and-dimension pair. */
export function overviewCharts(report?: DashboardRecommendationReport | null, count = 2): WidgetConfig[] {
  const seen = new Set<string>();
  const out: WidgetConfig[] = [];
  for (const widget of (report?.tabs ?? []).flatMap((tab) => tab.widgets)) {
    if (!CHARTS.includes(widget.widget_type)) continue;
    const key = `${widget.metric_column}|${widget.dimension_column}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(widget);
    if (out.length === count) break;
  }
  return out;
}

export interface GraphNode {
  name: string;
  x: number;
  y: number;
}

/** Columns in the relationships laid out on a circle, strongest links first, capped so the picture stays readable. */
export function relationshipGraph(report?: RelationshipReport | null, maxNodes = 10): { nodes: GraphNode[]; edges: { from: string; to: string; type: string }[]; hidden: number } {
  const all = [...(report?.all_relationships ?? [])].sort((a, b) => b.confidence - a.confidence);
  const names: string[] = [];
  for (const r of all) for (const n of [r.source_column, r.target_column]) if (!names.includes(n)) names.push(n);
  const shown = names.slice(0, maxNodes);
  const nodes = shown.map((name, i) => {
    const angle = (i / Math.max(shown.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return { name, x: 50 + 36 * Math.cos(angle), y: 50 + 36 * Math.sin(angle) };
  });
  const edges = all.filter((r) => shown.includes(r.source_column) && shown.includes(r.target_column)).map((r) => ({ from: r.source_column, to: r.target_column, type: r.relationship_type }));
  return { nodes, edges, hidden: Math.max(0, names.length - shown.length) };
}
