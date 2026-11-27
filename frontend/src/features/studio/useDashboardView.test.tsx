import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { apiClient } from '../../api/apiClient';
import type { DashboardView, StudioRequest } from './types';
import { useDashboardView } from './useDashboardView';

const request = (region?: string): StudioRequest => ({ filters: { categories: region ? { Region: [region] } : {} }, measure: null, dimension: null });
const view = (rows: number): DashboardView => ({
  catalog: { date: null, slicers: [], measures: [], dimensions: [] },
  applied: { date: null, categories: {}, active: false, measure: null, dimension: null },
  summary: { rows_total: 100, rows_used: rows, date_from: null, date_to: null },
  kpis: [], charts: [], callouts: [],
});

describe('useDashboardView', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('asks once after a short wait, then shows the answer', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { dashboard: view(100) } });
    const { result } = renderHook(() => useDashboardView('abc', request()));

    expect(result.current.phase).toBe('loading');
    expect(post).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe('/api/v1/datasets/abc/dashboard');
    expect(result.current).toMatchObject({ phase: 'ready', view: { summary: { rows_used: 100 } } });
  });

  it('keeps the previous dashboard on screen while the next one is computed, and drops an answer that has been overtaken', async () => {
    let finishSlow: (value: unknown) => void = () => undefined;
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValueOnce({ data: { dashboard: view(100) } })
      .mockImplementationOnce(() => new Promise((resolve) => (finishSlow = resolve)))
      .mockResolvedValueOnce({ data: { dashboard: view(25) } });
    const { result, rerender } = renderHook(({ r }) => useDashboardView('abc', r), { initialProps: { r: request() } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    rerender({ r: request('East') });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(result.current).toMatchObject({ phase: 'loading', view: { summary: { rows_used: 100 } } }); // the old one, not a blank page

    rerender({ r: request('West') });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    finishSlow({ data: { dashboard: view(60) } }); // the East answer arrives late and is ignored

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(post).toHaveBeenCalledTimes(3);
    expect(result.current).toMatchObject({ phase: 'ready', view: { summary: { rows_used: 25 } } });
  });

  it('says what went wrong and keeps the last good dashboard', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: { dashboard: view(100) } }).mockRejectedValueOnce(new Error('Choose at most 50 values of Region.'));
    const { result, rerender } = renderHook(({ r }) => useDashboardView('abc', r), { initialProps: { r: request() } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    rerender({ r: request('East') });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(result.current).toMatchObject({ phase: 'error', message: 'Choose at most 50 values of Region.', view: { summary: { rows_used: 100 } } });
  });

  it('does nothing without a dataset', () => {
    const post = vi.spyOn(apiClient, 'post');
    const { result } = renderHook(() => useDashboardView(null, request()));

    expect(result.current.phase).toBe('idle');
    expect(post).not.toHaveBeenCalled();
  });
});
