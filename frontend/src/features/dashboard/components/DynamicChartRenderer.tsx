import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, BarChart3, LineChart as LineChartIcon, PieChart as PieChartIcon } from 'lucide-react';
import { ColumnProfile, WidgetConfig, WidgetSeries } from '../../../types';
import { Card } from '../../../components/ui/Card';
import { Skeleton } from '../../../components/ui/Skeleton';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { chartColors } from '../../../theme/colors';
import { formatCompact, formatNumber, unitForKind } from '../../../utils/formatNumber';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import { usePreferencesStore } from '../../../store/usePreferencesStore';
import { useWidgetSeries } from '../../../hooks/useWidgetSeries';
import { useDatasetCurrency } from '../../../hooks/useDatasetCurrency';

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

function Note({ widget, children, tone = 'muted', testId }: { widget: WidgetConfig; children: React.ReactNode; tone?: 'muted' | 'warning'; testId: string }) {
  const Icon = tone === 'warning' ? AlertCircle : iconFor(widget);
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 text-center" data-testid={testId}>
      <Icon className={tone === 'warning' ? 'h-7 w-7 text-warning' : 'h-7 w-7 text-fg-subtle'} aria-hidden="true" />
      <p className="max-w-xs text-xs text-fg-muted">{children}</p>
    </div>
  );
}

const Plot: React.FC<{ series: WidgetSeries; currency: string | null }> = ({ series, currency }) => {
  const theme = usePreferencesStore((s) => s.theme);
  const colors = useMemo(() => chartColors(theme), [theme]);
  const unit = unitForKind(series.value_kind);
  const points = series.points ?? [];
  const show = (value: number) => formatNumber(value, { unit, currency }) ?? '';
  const tooltip = {
    contentStyle: { backgroundColor: colors.tooltipBackground, borderColor: colors.tooltipBorder, color: colors.tooltipText, borderRadius: 8, fontSize: 12 },
    formatter: (value: unknown) => [show(Number(value)), series.aggregate_text ?? ''] as [string, string],
  };
  const axis = { stroke: colors.axis, fontSize: 11, tickLine: false } as const;
  const kind = series.chart_type ?? 'bar';

  return (
    <ResponsiveContainer width="100%" height={220}>
      {kind === 'pie' ? (
        <PieChart>
          <Pie data={points} dataKey="value" nameKey="label" innerRadius={45} outerRadius={80} paddingAngle={3} stroke={colors.tooltipBackground}>
            {points.map((p, i) => (
              <Cell key={p.label} fill={colors.series[i % colors.series.length]} />
            ))}
          </Pie>
          <Tooltip {...tooltip} />
        </PieChart>
      ) : series.grain === 'month' || kind === 'line' ? (
        <LineChart data={points}>
          <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} tickFormatter={(v) => formatCompact(Number(v), currency)} width={48} />
          <Tooltip {...tooltip} />
          <Line type="monotone" dataKey="value" stroke={colors.primary} strokeWidth={2.5} dot={{ r: 3, fill: colors.primary }} />
        </LineChart>
      ) : (
        <BarChart data={points}>
          <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} />
          <XAxis dataKey="label" {...axis} interval={0} />
          <YAxis {...axis} tickFormatter={(v) => formatCompact(Number(v), currency)} width={48} />
          <Tooltip {...tooltip} cursor={{ fill: colors.grid, opacity: 0.4 }} />
          <Bar dataKey="value" fill={colors.primary} radius={[4, 4, 0, 0]} />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
};

/**
 * A recommended chart with its real values: the server computes the series from the cleaned data the way the measure allows (a sum for amounts, an
 * average for prices, the latest value for stock levels, a count for ids), and this draws it. It says what it shows and how many rows went in. When a
 * series cannot be computed, the reason is shown instead; there are no placeholder values.
 */
export const DynamicChartRenderer: React.FC<DynamicChartRendererProps> = React.memo(({ widget }) => {
  const datasetId = useAnalysisStore((s) => s.datasetId);
  const currency = useDatasetCurrency();
  const state = useWidgetSeries(datasetId, widget.widget_id);

  let body: React.ReactNode;
  if (state.phase === 'idle') {
    body = (
      <Note widget={widget} testId="chart-idle">
        Upload and analyse a dataset to see this chart.
      </Note>
    );
  } else if (state.phase === 'loading') {
    body = <Skeleton className="h-[220px] w-full" aria-label="Loading the chart" />;
  } else if (state.phase === 'error') {
    body = (
      <Note widget={widget} tone="warning" testId="chart-error">
        {state.message}
      </Note>
    );
  } else if (state.series.status !== 'ok') {
    body = (
      <Note widget={widget} tone={state.series.status === 'refused' ? 'warning' : 'muted'} testId="chart-not-drawn">
        {state.series.reason}
      </Note>
    );
  } else {
    const { series } = state;
    const unit = unitForKind(series.value_kind);
    body = (
      <>
        <Plot series={series} currency={currency} />
        <table className="sr-only" data-testid="chart-table">
          <caption>{series.aggregate_text}</caption>
          <tbody>
            {series.points?.map((p) => (
              <tr key={p.label}>
                <th scope="row">{p.label}</th>
                <td>{formatNumber(p.value, { unit, currency })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-1 text-[11px] text-fg-muted" data-testid="chart-provenance">
          <span>{series.aggregate_text}.</span>
          <VerifiedNumber value={series.rows_used} unit="count" size="sm" animate={false} status="derived" label="Rows used" />
          <span>of</span>
          <VerifiedNumber value={series.rows_total} unit="count" size="sm" animate={false} status="derived" label="Rows in the data" />
          <span>rows used.</span>
          {series.groups_total !== undefined && series.groups_shown !== undefined && series.groups_total > series.groups_shown && (
            <>
              <span>Top</span>
              <VerifiedNumber value={series.groups_shown} unit="count" size="sm" animate={false} status="derived" label="Groups shown" />
              <span>of</span>
              <VerifiedNumber value={series.groups_total} unit="count" size="sm" animate={false} status="derived" label="Groups in all" />
              <span>shown.</span>
            </>
          )}
        </p>
      </>
    );
  }

  return (
    <Card className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between border-b border-border pb-3">
        <div>
          <h4 className="text-sm font-semibold text-fg">{widget.title}</h4>
          {widget.metric_column && widget.dimension_column && (
            <p className="text-xs text-fg-muted">
              {widget.metric_column} by {widget.dimension_column}
            </p>
          )}
        </div>
      </div>
      <div className="w-full flex-1 pt-2">{body}</div>
    </Card>
  );
});

DynamicChartRenderer.displayName = 'DynamicChartRenderer';
