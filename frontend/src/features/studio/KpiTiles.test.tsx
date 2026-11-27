import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useExplainStore } from '../../store/useExplainStore';
import { KpiTiles } from './KpiTiles';
import { studioView } from './studioFixture';

describe('KpiTiles', () => {
  beforeEach(() => useExplainStore.setState({ kpiName: null, datasetId: null }));

  it('shows each KPI\'s value in its own unit, with the change against the earlier period and what it was compared with', () => {
    render(<KpiTiles tiles={studioView().kpis} currency="INR" filtered={false} />);

    const [revenue] = screen.getAllByTestId('studio-kpi');
    expect(within(revenue).getByTestId('kpi-value')).toHaveTextContent('₹5,000');
    expect(within(revenue).getByTestId('kpi-delta')).toHaveTextContent('+10.0%');
    expect(within(revenue).getByTestId('kpi-delta')).toHaveTextContent('Latest complete month 2024-05 vs 2024-04');
    expect(within(revenue).getByRole('img', { name: 'Total Sales Revenue by month' })).toBeInTheDocument();
  });

  it('says "not computed" instead of a made-up zero when the KPI has no value on these rows, and shows no change', () => {
    render(<KpiTiles tiles={studioView().kpis} currency={null} filtered={false} />);

    const customers = screen.getAllByTestId('studio-kpi')[1];
    expect(within(customers).getByTestId('kpi-value')).toHaveTextContent('not computed');
    expect(within(customers).queryByTestId('kpi-delta')).not.toBeInTheDocument();
  });

  it('opens the KPI\'s explanation, and says when the tile is filtered but the explanation is not', async () => {
    const { rerender } = render(<KpiTiles tiles={studioView().kpis} currency={null} filtered={false} />);
    expect(screen.queryByText(/this tile is filtered/i)).not.toBeInTheDocument();

    await userEvent.click(within(screen.getAllByTestId('studio-kpi')[0]).getByRole('button', { name: /how was this worked out/i }));
    expect(useExplainStore.getState().kpiName).toBe('Total Sales Revenue');

    rerender(<KpiTiles tiles={studioView().kpis} currency={null} filtered />);
    expect(screen.getAllByText(/this tile is filtered/i).length).toBeGreaterThan(0);
  });

  it('draws nothing at all without KPIs', () => {
    const { container } = render(<KpiTiles tiles={[]} currency={null} filtered={false} />);

    expect(container).toBeEmptyDOMElement();
  });
});
