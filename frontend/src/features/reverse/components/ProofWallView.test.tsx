import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProofWallView } from './ProofWallView';
import { CellDetailPanel } from './CellDetailPanel';
import type { ReverseCell, ReverseReport } from '../../../types';

let tier: 'static' | 'standard' = 'static';
vi.mock('../../../three/useQualityTier', () => ({ useQualityTier: () => tier }));
vi.mock('../../../three/ProofWall/ProofWallScene', () => ({
  default: ({ selectedId, focusedId, onSelect }: { selectedId: string | null; focusedId: string | null; onSelect: (id: string) => void }) => (
    <div data-testid="scene" data-selected={selectedId ?? ''} data-focused={focusedId ?? ''}>
      <button type="button" onClick={() => onSelect('S!C2')}>
        tile C2
      </button>
    </div>
  ),
}));

const target = (ref: string) => ({ id: ref, sheet: 'S', cell_ref: ref, value: 10, shown_text: '10', decimals_shown: 0, unit: 'number', row_labels: ['West'], col_labels: ['Sales'], context_labels: [] });
const cell = (ref: string, status: ReverseCell['status'], extra: Partial<ReverseCell> = {}): ReverseCell =>
  ({ id: ref, status, basis: 'raw', target: target(ref), formula: 'Sum of Sales', dax: "SUM('t'[Sales])", recomputed: 10, exact: true, evidence: 'strong', reasons: [], alternatives: [], closest: null, hint: null, notes: [], derived_check: null, writable: true, proposed_by: null, ...extra }) as ReverseCell;

const report = {
  report_id: 'r', filename: 'legacy.xlsx', table: 't', rows_analysed: 10, rows_total: 10, sampled: false, live: false, dataset_id: 'd', plan: null, warnings: [],
  summary: { cells: 3, reproduced: 1, ambiguous: 1, not_reproducible: 1, derived: 0, percent_reproduced: 33.3, suspected_errors: 1, seconds: 1, budget_exhausted: false },
  cells: [cell('S!B2', 'REPRODUCED'), cell('S!C2', 'NOT_REPRODUCIBLE', { hint: 'Two digits look swapped', closest: { value: 12, formula: 'Sum of Sales where Region is East', difference: -2, relative: 0.1 } }), cell('S!B3', 'AMBIGUOUS')],
  layout: [{ name: 'S', rows: 4, cols: 3, cells: [
    { ref: 'B2', row: 1, col: 1, text: '10', kind: 'value', target_id: 'S!B2' },
    { ref: 'C2', row: 1, col: 2, text: '10', kind: 'value', target_id: 'S!C2' },
    { ref: 'B3', row: 2, col: 1, text: '10', kind: 'value', target_id: 'S!B3' },
  ] }],
} as unknown as ReverseReport;

describe('ProofWallView', () => {
  beforeEach(() => {
    tier = 'static';
  });

  it('shows the report as a table, and says why there is no 3D wall, on a device that should not run it', () => {
    render(<ProofWallView report={report} selectedId={null} onSelect={() => {}} />);
    expect(screen.getByTestId('report-grid')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
    expect(screen.getByText(/The 3D wall is off on this device/)).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Report view' })).not.toBeInTheDocument();
  });

  it('shows the wall with a switch to the table where 3D is allowed', async () => {
    tier = 'standard';
    const user = userEvent.setup();
    render(<ProofWallView report={report} selectedId={null} onSelect={() => {}} />);

    expect(await screen.findByTestId('scene')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Wall' })).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('radio', { name: 'Table' }));
    expect(screen.getByTestId('report-grid')).toBeInTheDocument();
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
  });

  it('opens a tile from the wall', async () => {
    tier = 'standard';
    const onSelect = vi.fn();
    render(<ProofWallView report={report} selectedId={null} onSelect={onSelect} />);
    await userEvent.click(await screen.findByRole('button', { name: 'tile C2' }));
    expect(onSelect).toHaveBeenCalledWith('S!C2');
  });

  it('has a keyboard path: arrows move between numbers (and are announced), Enter opens one', async () => {
    tier = 'standard';
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<ProofWallView report={report} selectedId={null} onSelect={onSelect} />);
    await screen.findByTestId('scene');

    const wall = screen.getByRole('application');
    expect(wall).toHaveAttribute('tabindex', '0'); // reachable with Tab, after the view switch
    wall.focus();
    expect(wall).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('wall-announcement')).toHaveTextContent('S!B2');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('wall-announcement')).toHaveTextContent('S!C2');
    expect(screen.getByTestId('wall-announcement')).toHaveTextContent('not reproduced');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-focused', 'S!C2');
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('S!C2');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-focused', 'S!B3');
  });

  it('has no wall to show for a report without numbers, only the table', () => {
    tier = 'standard';
    render(<ProofWallView report={{ ...report, cells: [], layout: [] }} selectedId={null} onSelect={() => {}} />);
    expect(screen.queryByTestId('scene')).not.toBeInTheDocument();
  });
});

describe('the number panel', () => {
  it('stamps a reproduced number PROVEN, and only a reproduced one', () => {
    const { rerender } = render(<CellDetailPanel cell={cell('S!B2', 'REPRODUCED')} />);
    expect(screen.getByTestId('proven-stamp')).toHaveTextContent('Proven');
    for (const status of ['AMBIGUOUS', 'NOT_REPRODUCIBLE', 'DERIVED'] as const) {
      rerender(<CellDetailPanel cell={cell('S!B2', status)} />);
      expect(screen.queryByTestId('proven-stamp')).not.toBeInTheDocument();
    }
  });

  it('shows the closest value, the difference and the hint for a number that was not reproduced', () => {
    render(<CellDetailPanel cell={report.cells[1]} />);
    const panel = within(screen.getByTestId('cell-detail'));
    expect(panel.getByTestId('cell-hint')).toHaveTextContent('Two digits look swapped');
    expect(panel.getByText(/Closest:/)).toHaveTextContent('Sum of Sales where Region is East');
    expect(panel.getByText(/Closest:/)).toHaveTextContent(/the report is 2 lower/);
  });
});
