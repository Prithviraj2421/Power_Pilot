import React from 'react';
import { BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon } from 'lucide-react';
import { ColumnProfile, WidgetConfig } from '../../../types';
import { Card } from '../../../components/ui/Card';

export interface DynamicChartRendererProps {
  widget: WidgetConfig;
  columns?: ColumnProfile[];
}

function iconFor(widget: WidgetConfig) {
  const kind = (widget.chart_type || widget.widget_type).toLowerCase();
  if (kind.includes('line')) return LineChartIcon;
  if (kind.includes('pie')) return PieChartIcon;
  return BarChart3;
}

/**
 * A recommended chart: which measure by which dimension. It draws no values.
 *
 * It used to draw a series built from sample values and `(index + 1) * 45`, which are not numbers from the user's data (rule 2). The widget carries
 * no data, so until the backend computes each widget's series (grouped, with the additivity-correct aggregate) the card says what it will show
 * instead of showing something that looks like a result.
 */
export const DynamicChartRenderer: React.FC<DynamicChartRendererProps> = React.memo(({ widget }) => {
  const Icon = iconFor(widget);
  return (
    <Card className="flex flex-col h-full">
      <div className="flex items-center justify-between pb-3 mb-2 border-b border-border">
        <div>
          <h4 className="text-sm font-semibold text-fg">{widget.title}</h4>
          {widget.metric_column && widget.dimension_column && (
            <p className="text-xs text-fg-muted">
              {widget.metric_column} by {widget.dimension_column}
            </p>
          )}
        </div>
      </div>
      <div className="flex-1 w-full pt-2 min-h-[160px] flex flex-col items-center justify-center gap-2 text-center" data-testid="chart-not-computed">
        <Icon className="w-8 h-8 text-fg-subtle" aria-hidden="true" />
        <p className="text-sm text-fg-2">Recommended chart, values not drawn yet</p>
        <p className="text-xs text-fg-muted max-w-xs">PowerPilot only draws numbers it has computed from your data. This chart is a recommendation of what to look at.</p>
      </div>
    </Card>
  );
});

DynamicChartRenderer.displayName = 'DynamicChartRenderer';
