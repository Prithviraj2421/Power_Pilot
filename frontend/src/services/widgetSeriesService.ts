import { apiClient } from '../api/apiClient';
import { API_ENDPOINTS } from '../api/endpoints';
import type { WidgetSeries } from '../types';

export class WidgetSeriesService {
  /** The chart's real values, aggregated the way the measure allows (sum, average, latest value or a count), or the reason it cannot be drawn. */
  public static async get(datasetId: string, widgetId: string): Promise<WidgetSeries> {
    const response = await apiClient.get<{ series: WidgetSeries }>(API_ENDPOINTS.DATASETS.WIDGET_SERIES(datasetId, widgetId));
    return response.data.series;
  }
}
