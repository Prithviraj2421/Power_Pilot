import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../api/apiClient';
import type { DashboardView, StudioRequest } from './types';

export type ViewState =
  | { phase: 'idle' }
  | { phase: 'loading'; view: DashboardView | null }
  | { phase: 'ready'; view: DashboardView }
  | { phase: 'error'; message: string; view: DashboardView | null };

const DEBOUNCE_MS = 200;

export async function fetchDashboard(datasetId: string, request: StudioRequest, signal?: AbortSignal): Promise<DashboardView> {
  const { data } = await apiClient.post<{ dashboard: DashboardView }>(`/api/v1/datasets/${datasetId}/dashboard`, request, { signal });
  return data.dashboard;
}

/**
 * The dashboard for the choices made. A change waits a moment (so dragging a date or ticking several boxes asks once), a newer choice cancels an older
 * answer, and the previous dashboard stays on screen, dimmed by the caller, while the next one is computed, so the page never jumps to empty.
 */
export function useDashboardView(datasetId: string | null, request: StudioRequest, retry = 0): ViewState {
  const [state, setState] = useState<ViewState>({ phase: datasetId ? 'loading' : 'idle', ...(datasetId ? { view: null } : {}) } as ViewState);
  const last = useRef<DashboardView | null>(null);
  const key = JSON.stringify(request);

  useEffect(() => {
    if (!datasetId) {
      last.current = null;
      setState({ phase: 'idle' });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setState({ phase: 'loading', view: last.current });
    const timer = setTimeout(() => {
      fetchDashboard(datasetId, JSON.parse(key) as StudioRequest, controller.signal).then(
        (view) => {
          if (cancelled) return;
          last.current = view;
          setState({ phase: 'ready', view });
        },
        (error: unknown) => {
          if (cancelled) return;
          setState({ phase: 'error', message: error instanceof Error ? error.message : 'The dashboard could not be computed.', view: last.current });
        }
      );
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [datasetId, key, retry]);

  return state;
}
