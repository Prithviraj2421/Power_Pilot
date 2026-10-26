import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OverviewView } from '../features/overview/OverviewView';
import { GalaxyView } from '../features/relationships/components/GalaxyView';
import { ProofWallView } from '../features/reverse/components/ProofWallView';
import { KpiPicker } from '../features/live/components/KpiPicker';
import { VerifiedNumber } from '../components/ui/VerifiedNumber';
import type { LiveTableAnalysis, MasterIntelligenceResult, ReverseReport } from '../types';

vi.mock('../features/dashboard/components/DynamicChartRenderer', () => ({ DynamicChartRenderer: () => <div /> }));

const INTERACTIVE = ['button', 'radio', 'checkbox', 'tab', 'link', 'combobox', 'textbox', 'application'] as const;

/** Every control a person can reach has a name a screen reader can say, and nothing jumps the tab order. */
function expectReachableAndNamed(container: HTMLElement) {
  for (const role of INTERACTIVE) {
    for (const element of screen.queryAllByRole(role)) {
      expect(element, `${role} without a name: ${element.outerHTML.slice(0, 120)}`).toHaveAccessibleName();
    }
  }
  const positive = [...container.querySelectorAll('[tabindex]')].filter((el) => Number(el.getAttribute('tabindex')) > 0);
  expect(positive).toHaveLength(0);
}

const result = {
  dataset_profile: { dataset_name: 'x', columns: [{ name: 'amount', physical_type: 'float', semantic_type: 'revenue', confidence: 0.9 }, { name: 'region', physical_type: 'text', semantic_type: 'region', confidence: 0.8 }], metadata: {} },
  quality_report: { overall_score: 88, grade: 'A', total_issues_count: 2, column_scores: [] },
  preparation_report: { rows_removed: 0 },
  kpi_report: { all_kpis: [{ name: 'Total Sales', priority: 'HIGH', confidence: 0.9, reason: '', computed_value: 10, verified: true, value_kind: 'money', question: 'How much?', trace: { roles: [{ role: 'revenue', chosen: 'amount' }] } }] },
  insight_report: { insights: [], rejected_as_noise: 3, tests_run: 5 },
  relationship_report: { all_relationships: [{ source_column: 'amount', target_column: 'region', relationship_type: 'SEMANTIC_LINK', confidence: 0.7, cardinality: 'MANY_TO_MANY', reasoning: '', evidence: [] }] },
  decision_report: { primary_decisions: [] },
  dashboard_report: { tabs: [] },
  data_intelligence_report: { correlations: [] },
} as unknown as MasterIntelligenceResult;

describe('keyboard and screen reader access', () => {
  it('the overview', () => {
    const { container } = render(<OverviewView result={result} onOpenTab={() => {}} />);
    expectReachableAndNamed(container);
  });

  it('the galaxy and its list', () => {
    const { container } = render(<GalaxyView result={result} />);
    expectReachableAndNamed(container);
  });

  it('the proof wall (table view) and its numbers', () => {
    const report = {
      report_id: 'r', filename: 'f.xlsx', table: 't', rows_analysed: 1, rows_total: 1, sampled: false, live: false, dataset_id: 'd', plan: null, warnings: [],
      summary: { cells: 1, reproduced: 1, ambiguous: 0, not_reproducible: 0, derived: 0, percent_reproduced: 100, suspected_errors: 0, seconds: 1, budget_exhausted: false },
      cells: [{ id: 'S!B2', status: 'REPRODUCED', basis: 'raw', target: { id: 'S!B2', sheet: 'S', cell_ref: 'B2', value: 1, shown_text: '1', decimals_shown: 0, unit: 'number', row_labels: [], col_labels: [], context_labels: [] }, formula: '', dax: null, recomputed: 1, exact: true, evidence: null, reasons: [], alternatives: [], closest: null, hint: null, notes: [], derived_check: null, writable: true, proposed_by: null }],
      layout: [{ name: 'S', rows: 3, cols: 3, cells: [{ ref: 'B2', row: 1, col: 1, text: '1', kind: 'value', target_id: 'S!B2' }] }],
    } as unknown as ReverseReport;
    const { container } = render(<ProofWallView report={report} selectedId={null} onSelect={() => {}} />);
    expectReachableAndNamed(container);
  });

  it('the Power BI KPI list', () => {
    const table = { table: 'Sales', dataset_id: 'd', rows_read: 1, rows_total: 1, sampled: false, can_write: true, domain: 'retail', currency: null, rejected: [], kpis: [{ id: 'd:a', name: 'A', formula: 'SUM(x)', computed_value: 1, value_kind: 'number', verified: true, baseline: null, note: '', name_taken: false, added_by_powerpilot: false }] } as LiveTableAnalysis;
    const { container } = render(<KpiPicker table={table} selected={new Set()} onToggle={() => {}} />);
    expectReachableAndNamed(container);
  });

  it('a number with a provenance card is reachable by Tab and named with its value and status', () => {
    render(<VerifiedNumber value={12} status="verified" label="Total" provenance={{ question: 'q' }} animate={false} />);
    const number = screen.getByLabelText('Total: 12, verified');
    expect(number).toHaveAttribute('tabindex', '0');
  });
});
