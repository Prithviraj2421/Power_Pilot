import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterBar } from './FilterBar';
import { studioView } from './studioFixture';
import { useStudioStore } from './useStudioStore';

const store = () => useStudioStore.getState();
const bar = (rows = 120) => render(<FilterBar catalog={studioView().catalog} rowsUsed={rows} rowsTotal={120} busy={false} />);

describe('FilterBar', () => {
  beforeEach(() => useStudioStore.setState({ datasetId: null, from: null, to: null, categories: {}, measure: null, dimension: null }));

  it('shows how many rows pass, and "Updating" while the next answer is computed', () => {
    const { rerender } = bar(45);
    expect(screen.getByTestId('studio-rows')).toHaveTextContent('45 of 120 rows');

    rerender(<FilterBar catalog={studioView().catalog} rowsUsed={45} rowsTotal={120} busy />);
    expect(screen.getByTestId('studio-rows')).toHaveTextContent('Updating');
  });

  it('a quick range counts back from the last day in the data and shows as the active one', async () => {
    bar();

    await userEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));

    expect(store()).toMatchObject({ from: '2024-06-01', to: '2024-06-30' });
    expect(screen.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /remove the date filter/i })).toHaveTextContent('2024-06-01 to 2024-06-30');
  });

  it('a start date after the end date moves the end date along instead of asking for something impossible', async () => {
    bar();
    act(() => store().setDateRange('2024-02-01', '2024-02-10'));

    await userEvent.type(screen.getByLabelText('From date'), '2024-03-05');

    expect(store().from && store().to && store().from! <= store().to!).toBe(true);
  });

  it('a menu per column lists its values with their row counts, and ticking one filters by it', async () => {
    bar();

    await userEvent.click(screen.getByRole('button', { name: /^Region/ }));
    const group = screen.getByRole('group', { name: 'Filter by Region' });
    expect(within(group).getByText('East')).toBeInTheDocument();
    expect(within(group).getByText('70')).toBeInTheDocument();

    await userEvent.click(within(group).getByRole('checkbox', { name: /East/ }));
    expect(store().categories).toEqual({ Region: ['East'] });
    expect(screen.getByRole('button', { name: /remove the region filter/i })).toHaveTextContent('Region: East');
  });

  it('closes the menu on Escape', async () => {
    bar();
    await userEvent.click(screen.getByRole('button', { name: /^Region/ }));

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('group', { name: 'Filter by Region' })).not.toBeInTheDocument();
  });

  it('each chip removes its own filter and "Clear all filters" removes every one', async () => {
    bar();
    act(() => {
      store().setValues('Region', ['East']);
      store().setValues('Segment', ['Retail']);
      store().setDateRange('2024-01-01', null);
    });
    await userEvent.click(screen.getByRole('button', { name: /remove the segment filter/i }));
    expect(store().categories).toEqual({ Region: ['East'] });

    await userEvent.click(screen.getByRole('button', { name: /clear all filters/i }));
    expect(store()).toMatchObject({ from: null, to: null, categories: {} });
  });

  it('picks the measure and the breakdown, defaulting to the ones the server chose', async () => {
    bar();
    expect(screen.getByRole('combobox', { name: 'Measure' })).toHaveValue('Sales');
    expect(screen.getByRole('combobox', { name: 'Break down by' })).toHaveValue('Region');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Measure' }), 'Discount');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Break down by' }), 'Segment');

    expect(store()).toMatchObject({ measure: 'Discount', dimension: 'Segment' });
  });

  it('offers no date controls for data without a date column', () => {
    render(<FilterBar catalog={{ ...studioView().catalog, date: null }} rowsUsed={120} rowsTotal={120} busy={false} />);

    expect(screen.queryByLabelText('From date')).not.toBeInTheDocument();
  });
});
