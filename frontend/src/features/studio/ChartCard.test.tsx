import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChartCard } from './ChartCard';
import { studioView } from './studioFixture';

const provenance = studioView().charts.find((c) => c.id === 'by_dimension');

describe('ChartCard', () => {
  const card = (props = {}) =>
    render(
      <ChartCard title="By Region" provenance={provenance && 'provenance' in provenance ? provenance.provenance : undefined} table={<table><tbody><tr><td>the exact numbers</td></tr></tbody></table>} {...props}>
        <p>the chart</p>
      </ChartCard>
    );

  it('shows the chart, and swaps it for the exact numbers when asked, and back', async () => {
    card();
    expect(screen.getByText('the chart')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /show the numbers as a table/i }));
    expect(screen.getByText('the exact numbers')).toBeInTheDocument();
    expect(screen.queryByText('the chart')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /show the chart/i }));
    expect(screen.getByText('the chart')).toBeInTheDocument();
  });

  it('says how the chart was drawn: what it shows, from how many rows, and why this chart', async () => {
    card();
    expect(screen.queryByTestId('chart-provenance')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /how this chart was drawn/i }));

    const panel = screen.getByTestId('chart-provenance');
    expect(panel).toHaveTextContent('Sum of Sales by Region');
    expect(panel).toHaveTextContent('120 of 120');
    expect(panel).toHaveTextContent('Region has 2 different values here.');
  });

  it('offers no table switch or info panel for a chart that has neither', () => {
    render(<ChartCard title="Plain"><p>just this</p></ChartCard>);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
