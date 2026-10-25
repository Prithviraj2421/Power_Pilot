import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DynamicChartRenderer } from './DynamicChartRenderer';
import { WidgetSeriesService } from '../../../services/widgetSeriesService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { WidgetConfig, WidgetSeries } from '../../../types';

vi.mock('../../../services/widgetSeriesService', () => ({ WidgetSeriesService: { get: vi.fn() } }));

const widget: WidgetConfig = { widget_id: 'w_top', title: 'Top products', widget_type: 'BAR_CHART', metric_column: 'amount', dimension_column: 'product', grid_row: 0, grid_col: 0, grid_width: 6, grid_height: 4 };

const ok: WidgetSeries = {
  status: 'ok', widget_id: 'w_top', title: 'Top products', chart_type: 'bar', metric: 'amount', dimension: 'product', aggregate: 'sum', aggregate_text: 'Sum of amount by product', value_kind: 'money', grain: 'category',
  points: [{ label: 'Tea', value: 2100.5, rows: 12 }, { label: 'Rice', value: 1500, rows: 9 }], rows_used: 120, rows_total: 125, groups_total: 12, groups_shown: 2,
};

describe('DynamicChartRenderer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAnalysisStore.setState({ datasetId: 'ds1', intelligenceResult: { dataset_profile: { metadata: { currency: 'INR' } } } as never });
  });

  it('asks for the widget series of this dataset and shows its real values with where they came from', async () => {
    vi.mocked(WidgetSeriesService.get).mockResolvedValue(ok);
    render(<DynamicChartRenderer widget={widget} />);

    const table = await screen.findByTestId('chart-table');
    expect(WidgetSeriesService.get).toHaveBeenCalledWith('ds1', 'w_top');
    expect(table).toHaveTextContent('Tea');
    expect(table).toHaveTextContent('₹2,101');
    const provenance = screen.getByTestId('chart-provenance');
    expect(provenance).toHaveTextContent('Sum of amount by product');
    expect(provenance).toHaveTextContent('120');
    expect(provenance).toHaveTextContent('125');
    expect(provenance).toHaveTextContent(/Top\s*2\s*of\s*12\s*shown/);
  });

  it('shows the reason, and no values, when the series was refused', async () => {
    vi.mocked(WidgetSeriesService.get).mockResolvedValue({ status: 'refused', widget_id: 'w_top', title: 't', reason: 'A level over time cannot be added up.' });
    render(<DynamicChartRenderer widget={widget} />);
    expect(await screen.findByTestId('chart-not-drawn')).toHaveTextContent('A level over time cannot be added up.');
    expect(screen.queryByTestId('chart-table')).not.toBeInTheDocument();
  });

  it('says so when the series cannot be loaded', async () => {
    vi.mocked(WidgetSeriesService.get).mockRejectedValue(new Error('The server is not reachable'));
    render(<DynamicChartRenderer widget={widget} />);
    expect(await screen.findByTestId('chart-error')).toHaveTextContent('The server is not reachable');
  });

  it('asks for nothing and invents nothing without a dataset', () => {
    useAnalysisStore.setState({ datasetId: null });
    render(<DynamicChartRenderer widget={widget} />);
    expect(screen.getByTestId('chart-idle')).toBeInTheDocument();
    expect(WidgetSeriesService.get).not.toHaveBeenCalled();
  });
});
