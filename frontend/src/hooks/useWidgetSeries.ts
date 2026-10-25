import { useEffect, useState } from 'react';
import { WidgetSeriesService } from '../services/widgetSeriesService';
import type { WidgetSeries } from '../types';

export type SeriesState = { phase: 'idle' } | { phase: 'loading' } | { phase: 'ready'; series: WidgetSeries } | { phase: 'error'; message: string };

/** Loads a widget's series once per dataset and widget. Idle without a dataset. */
export function useWidgetSeries(datasetId: string | null, widgetId: string): SeriesState {
  const [state, setState] = useState<SeriesState>({ phase: datasetId ? 'loading' : 'idle' });

  useEffect(() => {
    if (!datasetId) {
      setState({ phase: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ phase: 'loading' });
    WidgetSeriesService.get(datasetId, widgetId).then(
      (series) => !cancelled && setState({ phase: 'ready', series }),
      (error) => !cancelled && setState({ phase: 'error', message: error instanceof Error ? error.message : 'Could not load the chart.' })
    );
    return () => {
      cancelled = true;
    };
  }, [datasetId, widgetId]);

  return state;
}
