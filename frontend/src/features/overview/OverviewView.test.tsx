import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OverviewView } from './OverviewView';
import { useExplainStore } from '../../store/useExplainStore';
import type { MasterIntelligenceResult } from '../../types';

vi.mock('../dashboard/components/DynamicChartRenderer', () => ({ DynamicChartRenderer: ({ widget }: { widget: { widget_id: string } }) => <div data-testid="chart">{widget.widget_id}</div> }));

const kpi = (name: string, value: number, extra: Record<string, unknown> = {}) => ({
  name, priority: 'HIGH', confidence: 0.9, reason: '', computed_value: value, verified: true, sensible: true, question: `What is ${name}?`, value_kind: 'number', usefulness_score: 0.5, ...extra,
});

const result = {
  dataset_profile: { dataset_name: 'x.csv', columns: [], metadata: {} },
  quality_report: { overall_score: 87.7, grade: 'B', total_issues_count: 6 },
  preparation_report: { rows_removed: 3 },
  kpi_report: { all_kpis: [kpi('Total Sales', 1200, { usefulness_score: 0.9 }), kpi('Units', 40), kpi('Orders', 10), kpi('Customers', 5), kpi('Fifth', 1, { usefulness_score: 0.1 })] },
  insight_report: {
    insights: [
      { title: 'Low one', severity: 'LOW', description: 'minor', category: 'TREND' },
      { title: 'Sales are rising', severity: 'HIGH', description: 'up each month', category: 'TREND' },
    ],
    rejected_as_noise: 18,
    tests_run: 21,
  },
  relationship_report: { all_relationships: [{ source_column: 'a', target_column: 'b', relationship_type: 'FOREIGN_KEY', confidence: 0.9, cardinality: 'ONE_TO_MANY', reasoning: '', evidence: [] }] },
  decision_report: { primary_decisions: [] },
  dashboard_report: { tabs: [{ tab_id: 't', tab_name: 'T', description: '', widgets: [{ widget_id: 'w1', title: 'W1', widget_type: 'BAR_CHART', metric_column: 'a', dimension_column: 'b' }] }] },
} as unknown as MasterIntelligenceResult;

describe('OverviewView', () => {
  beforeEach(() => useExplainStore.setState({ kpiName: null }));

  it('shows the four most useful KPIs first, with the question each answers', () => {
    render(<OverviewView result={result} onOpenTab={() => {}} />);
    const tiles = screen.getAllByTestId('overview-kpi');
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toHaveTextContent('Total Sales');
    expect(tiles[0]).toHaveTextContent('What is Total Sales?');
    expect(screen.queryByText('Fifth')).not.toBeInTheDocument();
  });

  it('opens the explanation of a KPI from its tile', async () => {
    render(<OverviewView result={result} onOpenTab={() => {}} />);
    await userEvent.click(within(screen.getAllByTestId('overview-kpi')[0]).getByRole('button', { name: /How was this worked out/ }));
    expect(useExplainStore.getState().kpiName).toBe('Total Sales');
  });

  it('shows the quality score as a ring with the same number in words, and what was removed', () => {
    render(<OverviewView result={result} onOpenTab={() => {}} />);
    const ring = screen.getByTestId('quality-ring');
    expect(within(ring).getByRole('img', { name: /Data quality score 88 out of 100/ })).toBeInTheDocument();
    expect(ring).toHaveTextContent('88%');
    expect(ring).toHaveTextContent('grade B');
    expect(ring).toHaveTextContent('6');
    expect(ring).toHaveTextContent('3');
  });

  it('lists the most severe findings first and says how many were rejected as noise', () => {
    render(<OverviewView result={result} onOpenTab={() => {}} />);
    const insights = screen.getByTestId('overview-insights');
    expect(within(insights).getAllByRole('listitem').map((li) => li.textContent)[0]).toContain('Sales are rising');
    const noise = screen.getByTestId('overview-noise');
    expect(noise).toHaveTextContent('18');
    expect(noise).toHaveTextContent('findings rejected as noise');
    expect(noise).toHaveTextContent('21');
  });

  it('says plainly when there is nothing to decide', () => {
    render(<OverviewView result={result} onOpenTab={() => {}} />);
    expect(screen.getByTestId('overview-decisions')).toHaveTextContent(/Nothing in this data moved enough/);
  });

  it('draws the relationship map and the first charts, and links to the full tabs', async () => {
    const onOpenTab = vi.fn();
    render(<OverviewView result={result} onOpenTab={onOpenTab} />);
    expect(screen.getByTestId('relationship-graph')).toHaveTextContent('1 links between 2 columns');
    expect(screen.getByTestId('chart')).toHaveTextContent('w1');
    await userEvent.click(screen.getByRole('button', { name: 'All insights' }));
    expect(onOpenTab).toHaveBeenCalledWith('insights');
  });

  it('is honest when nothing can be shown', () => {
    const empty = { dataset_profile: { dataset_name: 'x', columns: [], metadata: {} }, kpi_report: { all_kpis: [] }, insight_report: { insights: [] } } as unknown as MasterIntelligenceResult;
    render(<OverviewView result={empty} onOpenTab={() => {}} />);
    expect(screen.getByText('No KPI could be verified')).toBeInTheDocument();
    expect(screen.getByText(/No finding survived the checks/)).toBeInTheDocument();
    expect(screen.getByText(/No links between columns/)).toBeInTheDocument();
    expect(screen.queryByTestId('overview-charts')).not.toBeInTheDocument();
  });
});
