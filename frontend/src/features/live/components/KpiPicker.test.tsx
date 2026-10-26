import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { KpiPicker } from './KpiPicker';
import { useExplainStore } from '../../../store/useExplainStore';
import type { LiveKpi, LiveTableAnalysis } from '../../../types';

const kpi = (name: string, extra: Partial<LiveKpi> = {}): LiveKpi => ({
  id: `ds9:${name.toLowerCase().replace(/\W+/g, '-')}`, name, formula: `SUM('Sales'[Amount])`, computed_value: 100, value_kind: 'money', verified: true, baseline: null, note: 'computed on 10 rows', name_taken: false, added_by_powerpilot: false, ...extra,
});

const table: LiveTableAnalysis = {
  table: 'Sales', dataset_id: 'ds9', rows_read: 10, rows_total: 10, sampled: false, can_write: true, domain: 'retail', currency: 'INR',
  kpis: [kpi('Total Sales'), kpi('Units', { computed_value: 5, value_kind: 'count' }), kpi('Discount', { verified: false })], rejected: [],
};

describe('KpiPicker in the Power BI window', () => {
  beforeEach(() => useExplainStore.setState({ kpiName: null, datasetId: null, allowFix: true }));

  it('says PowerPilot checked a KPI until Power BI engine has been asked, and does not claim more', () => {
    render(<KpiPicker table={table} selected={new Set()} onToggle={() => {}} />);
    expect(screen.getAllByText('Checked by PowerPilot')).toHaveLength(2);
    expect(screen.queryByText(/Verified by Power BI/)).not.toBeInTheDocument();
  });

  it('shows what the engine said, per KPI, once it has been asked', () => {
    render(
      <KpiPicker
        table={table}
        selected={new Set()}
        onToggle={() => {}}
        engine={{ 'ds9:total-sales': 'verified', 'ds9:units': 'refused' }}
      />
    );
    const items = screen.getAllByRole('listitem');
    expect(within(items[0]).getByText(/Verified by Power BI.s engine/)).toBeInTheDocument();
    expect(within(items[1]).getByText('Power BI disagreed')).toBeInTheDocument();
    expect(within(items[2]).queryByText(/Power BI/)).not.toBeInTheDocument();
  });

  it('a KPI that was written counts as verified by the engine', () => {
    render(<KpiPicker table={table} selected={new Set()} onToggle={() => {}} engine={{ 'ds9:total-sales': 'written' }} />);
    expect(screen.getByText(/Verified by Power BI.s engine/)).toBeInTheDocument();
  });

  it('opens the explanation of a verified KPI for its own table, without the fix flow', async () => {
    render(<KpiPicker table={table} selected={new Set()} onToggle={() => {}} />);
    const buttons = screen.getAllByRole('button', { name: 'How was this worked out?' });
    expect(buttons).toHaveLength(2); // not for the KPI that failed verification
    await userEvent.click(buttons[0]);
    expect(useExplainStore.getState()).toMatchObject({ kpiName: 'Total Sales', datasetId: 'ds9', allowFix: false });
  });

  it('does not tick the box when the explanation link is clicked', async () => {
    const onToggle = vi.fn();
    render(<KpiPicker table={table} selected={new Set()} onToggle={onToggle} />);
    await userEvent.click(screen.getAllByRole('button', { name: 'How was this worked out?' })[0]);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
