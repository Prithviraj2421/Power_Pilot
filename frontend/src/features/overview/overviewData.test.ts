import { describe, expect, it } from 'vitest';
import type { DashboardRecommendationReport, Insight, KPIRecommendation, KPIReport, RelationshipReport } from '../../types';
import { overviewCharts, rankKpis, relationshipGraph, topInsights } from './overviewData';

const kpi = (name: string, extra: Partial<KPIRecommendation> = {}) => ({ name, priority: 'HIGH', confidence: 0.9, reason: '', ...extra }) as KPIRecommendation;

describe('rankKpis', () => {
  it('puts useful ones first, the domain own before generic top-ups, then by usefulness', () => {
    const report = {
      all_kpis: [
        kpi('generic strong', { generic: true, usefulness_score: 0.99 }),
        kpi('not useful', { useful: false, usefulness_score: 0.95 }),
        kpi('own weak', { usefulness_score: 0.2 }),
        kpi('own strong', { usefulness_score: 0.8 }),
        kpi('own unscored'),
      ],
    } as KPIReport;
    expect(rankKpis(report).map((k) => k.name)).toEqual(['own strong', 'own weak', 'own unscored', 'generic strong', 'not useful']);
  });

  it('is empty for no report and does not change the report', () => {
    expect(rankKpis(undefined)).toEqual([]);
    const report = { all_kpis: [kpi('b', { usefulness_score: 0.1 }), kpi('a', { usefulness_score: 0.9 })] } as KPIReport;
    rankKpis(report);
    expect(report.all_kpis.map((k) => k.name)).toEqual(['b', 'a']);
  });
});

describe('topInsights', () => {
  const insight = (title: string, severity: string) => ({ title, severity, description: '', category: 'TREND', priority: severity, confidence: 1, business_impact: '', supporting_evidence: [] }) as unknown as Insight;

  it('is most severe first, keeps the engine order for ties, and stops at five', () => {
    const list = [insight('low', 'LOW'), insight('high-a', 'HIGH'), insight('crit', 'CRITICAL'), insight('high-b', 'HIGH'), insight('med', 'MEDIUM'), insight('low2', 'LOW'), insight('low3', 'LOW')];
    expect(topInsights(list).map((i) => i.title)).toEqual(['crit', 'high-a', 'high-b', 'med', 'low']);
  });

  it('leaves out the insights that only restate a KPI, which the tiles already show', () => {
    const kpiInsight = { ...insight('Core Metric Alignment: Total Sales', 'CRITICAL'), category: 'KPI' } as Insight;
    expect(topInsights([kpiInsight, insight('real finding', 'LOW')]).map((i) => i.title)).toEqual(['real finding']);
  });

  it('copes with nothing', () => {
    expect(topInsights(undefined)).toEqual([]);
  });
});

describe('overviewCharts', () => {
  const widget = (id: string, type: string, metric: string, dimension: string) => ({ widget_id: id, title: id, widget_type: type, metric_column: metric, dimension_column: dimension, grid_row: 0, grid_col: 0, grid_width: 1, grid_height: 1 });

  it('takes the first two charts, skips tables, scatters, KPI cards and repeats of the same pair', () => {
    const report = {
      tabs: [
        { tab_id: 't1', tab_name: 'A', description: '', widgets: [widget('k', 'KPI_CARD', 'a', 'b'), widget('s', 'SCATTER_PLOT', 'a', 'b'), widget('c1', 'BAR_CHART', 'amount', 'product'), widget('c1b', 'PIE_CHART', 'amount', 'product')] },
        { tab_id: 't2', tab_name: 'B', description: '', widgets: [widget('c2', 'LINE_CHART', 'amount', 'date'), widget('c3', 'BAR_CHART', 'qty', 'product')] },
      ],
    } as unknown as DashboardRecommendationReport;
    expect(overviewCharts(report).map((w) => w.widget_id)).toEqual(['c1', 'c2']);
  });
});

describe('relationshipGraph', () => {
  const rel = (source_column: string, target_column: string, confidence: number, relationship_type = 'FOREIGN_KEY') => ({ source_column, target_column, confidence, relationship_type }) as never;

  it('lays the columns out on a circle and keeps only the links between drawn columns', () => {
    const report = { all_relationships: [rel('a', 'b', 0.9), rel('b', 'c', 0.8), rel('c', 'd', 0.1)] } as unknown as RelationshipReport;
    const graph = relationshipGraph(report, 3);
    expect(graph.nodes.map((n) => n.name)).toEqual(['a', 'b', 'c']);
    expect(graph.edges).toEqual([
      { from: 'a', to: 'b', type: 'FOREIGN_KEY' },
      { from: 'b', to: 'c', type: 'FOREIGN_KEY' },
    ]);
    expect(graph.hidden).toBe(1);
    expect(graph.nodes.every((n) => n.x >= 0 && n.x <= 100 && n.y >= 0 && n.y <= 100)).toBe(true);
  });

  it('is empty without relationships', () => {
    expect(relationshipGraph(undefined)).toEqual({ nodes: [], edges: [], hidden: 0 });
  });
});
