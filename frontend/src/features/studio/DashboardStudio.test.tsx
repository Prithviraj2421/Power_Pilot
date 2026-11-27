import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiClient } from '../../api/apiClient';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { DashboardStudio } from './DashboardStudio';
import { studioView } from './studioFixture';
import { useStudioStore } from './useStudioStore';

type Body = { filters: { categories: Record<string, string[]>; date?: unknown }; measure: string | null };

/** The request bodies the dashboard has sent, oldest first. */
function bodies(post: { mock: { calls: unknown[][] } }): Body[] {
  return post.mock.calls.map((call) => call[1] as Body);
}

describe('DashboardStudio', () => {
  beforeEach(() => {
    useAnalysisStore.setState({ datasetId: 'abc', intelligenceResult: { dataset_profile: { metadata: { currency: 'INR' } } } as never });
    useStudioStore.setState({ datasetId: null, from: null, to: null, categories: {}, measure: null, dimension: null });
  });
  afterEach(() => {
    useAnalysisStore.setState({ datasetId: null, intelligenceResult: null });
    vi.restoreAllMocks();
  });

  it('shows a skeleton while the first answer is computed, then the key numbers, what stands out and the charts', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { dashboard: studioView() } });
    render(<DashboardStudio />);

    expect(screen.getByTestId('studio-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('studio-kpis')).toBeInTheDocument();
    expect(screen.getAllByTestId('studio-kpi')).toHaveLength(2);
    expect(screen.getByTestId('callout')).toHaveTextContent('East brings ₹3,000');
    expect(screen.getAllByTestId('studio-chart').map((c) => within(c).getByRole('heading').textContent)).toEqual(['Over time', 'By Region', 'Share by Segment']);
  });

  it('lists a chart that cannot be drawn with its reason, instead of drawing it with invented points', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { dashboard: studioView() } });
    render(<DashboardStudio />);

    const note = await screen.findByTestId('studio-not-drawn');
    expect(note).toHaveTextContent('1 chart was not drawn');
    expect(note).toHaveTextContent('passed the statistical checks');
    expect(screen.queryByText('Two columns together', { selector: 'h3' })).not.toBeInTheDocument();
  });

  it('clicking a part of a chart filters everything by it: the next request carries the filter and the chip appears', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { dashboard: studioView() } });
    render(<DashboardStudio />);
    await screen.findByTestId('studio-kpis');

    await userEvent.click(within(screen.getByTestId('chart-share')).getByRole('button', { name: /Retail/ }));

    await waitFor(() => expect(bodies(post).at(-1)?.filters.categories).toEqual({ Segment: ['Retail'] }));
    expect(screen.getByRole('button', { name: /remove the segment filter/i })).toBeInTheDocument();
  });

  it('keeps the page up (dimmed) while a new choice is computed, and says so when no row passes', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: { dashboard: studioView() } });
    render(<DashboardStudio />);
    await screen.findByTestId('studio-kpis');

    const nothing = studioView({
      charts: [],
      callouts: [],
      summary: { rows_total: 120, rows_used: 0, date_from: null, date_to: null },
      empty: 'No rows pass these filters. Clear a filter to see data again.',
      applied: { date: null, categories: { Region: ['East'] }, active: true, measure: 'Sales', dimension: 'Region' },
    });
    post.mockResolvedValueOnce({ data: { dashboard: nothing } });
    await userEvent.click(screen.getByRole('button', { name: /^Region/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /East/ }));

    expect(await screen.findByTestId('studio-empty')).toHaveTextContent('No rows pass these filters');
    expect(screen.getByTestId('studio-rows')).toHaveTextContent('0 of 120 rows');
    expect(screen.getByRole('button', { name: /clear all filters/i })).toBeInTheDocument(); // the way out is still on screen
  });

  it('says what went wrong and offers a retry when the first answer fails', async () => {
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('The server is busy')).mockResolvedValueOnce({ data: { dashboard: studioView() } });
    render(<DashboardStudio />);

    expect(await screen.findByText('The server is busy')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByTestId('studio-kpis')).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('asks for a dataset when there is none', () => {
    useAnalysisStore.setState({ datasetId: null });
    render(<DashboardStudio />);

    expect(screen.getByText(/no dataset yet/i)).toBeInTheDocument();
  });
});
