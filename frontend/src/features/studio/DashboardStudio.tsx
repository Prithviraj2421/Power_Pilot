import React, { useEffect, useMemo, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { useDatasetCurrency } from '../../hooks/useDatasetCurrency';
import { Callouts } from './Callouts';
import { ChartCard } from './ChartCard';
import { BarsChart, DonutChart, Histogram, PointsTable, ScatterPlot, StackedBars, TopTable, TrendChart, WeekdayChart } from './charts';
import { FilterBar } from './FilterBar';
import { KpiTiles } from './KpiTiles';
import { formatKind } from './studioFormat';
import { toRequest, useStudioStore } from './useStudioStore';
import { useDashboardView } from './useDashboardView';
import type { Chart, DashboardView } from './types';

/** Where each chart sits on a wide screen (12 columns); on a narrow one they stack in this order. */
const SPAN: Record<string, string> = {
  trend: 'xl:col-span-8',
  share: 'xl:col-span-4',
  by_dimension: 'xl:col-span-6',
  second_dimension: 'xl:col-span-6',
  stacked: 'xl:col-span-8',
  weekday: 'xl:col-span-4',
  distribution: 'xl:col-span-4',
  scatter: 'xl:col-span-4',
  table: 'xl:col-span-4',
};

const StackedTable: React.FC<{ chart: Extract<Chart, { type: 'stacked' }>; currency: string | null }> = ({ chart, currency }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-wider text-fg-muted">
          <th className="pb-2 font-semibold">Month</th>
          {chart.series.map((s) => (
            <th key={s.name} className="pb-2 text-right font-semibold">{s.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {chart.months.map((month, i) => (
          <tr key={month} className="border-t border-border">
            <td className="py-1.5 text-fg">{month}</td>
            {chart.series.map((s) => (
              <td key={s.name} className="py-1.5 text-right tabular-nums text-fg-2">{formatKind(s.values[i], chart.value_kind, currency)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const HistogramTable: React.FC<{ chart: Extract<Chart, { type: 'histogram' }>; currency: string | null }> = ({ chart, currency }) => (
  <table className="w-full text-xs">
    <thead>
      <tr className="text-left text-[11px] uppercase tracking-wider text-fg-muted">
        <th className="pb-2 font-semibold">Range</th>
        <th className="pb-2 text-right font-semibold">Rows</th>
      </tr>
    </thead>
    <tbody>
      {chart.bins.map((b, i) => (
        <tr key={i} className="border-t border-border">
          <td className="py-1.5 text-fg">{formatKind(b.from, chart.value_kind, currency)} to {formatKind(b.to, chart.value_kind, currency)}</td>
          <td className="py-1.5 text-right tabular-nums text-fg-2">{b.count.toLocaleString()}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const Skeletons: React.FC = () => (
  <div className="space-y-4" data-testid="studio-loading" aria-busy="true">
    <Skeleton className="h-28 w-full" />
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-32" />
      ))}
    </div>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <Skeleton className="h-72 xl:col-span-8" />
      <Skeleton className="h-72 xl:col-span-4" />
    </div>
  </div>
);

const Charts: React.FC<{ view: DashboardView; currency: string | null }> = ({ view, currency }) => {
  const categories = useStudioStore((s) => s.categories);
  const toggleValue = useStudioStore((s) => s.toggleValue);
  const picked = (dimension?: string) => (dimension ? categories[dimension] ?? [] : []);
  const pick = (dimension?: string) => (dimension ? (label: string) => toggleValue(dimension, label) : undefined);

  const drawn = view.charts.filter((c) => c.status === 'ok');
  const notDrawn = view.charts.filter((c): c is Extract<Chart, { status: 'unavailable' }> => c.status === 'unavailable');
  return (
    <>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 [grid-auto-flow:dense]" data-testid="studio-charts">
        {drawn.map((chart) => {
          // the table takes the scatter's place when there is no scatter, so the last row has no hole in it
          const span = chart.id === 'table' && !drawn.some((c) => c.id === 'scatter') ? 'xl:col-span-8' : SPAN[chart.id] ?? 'xl:col-span-6';
          switch (chart.type) {
            case 'line':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart" table={<PointsTable points={chart.points} kind={chart.value_kind} currency={currency} heading="Month" />}>
                  <TrendChart chart={chart} currency={currency} />
                  {chart.partial_last && <p className="mt-1 text-[11px] text-fg-muted">The hollow last point is a month the data does not cover fully.</p>}
                </ChartCard>
              );
            case 'bar':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart" table={<PointsTable points={chart.points} kind={chart.value_kind} currency={currency} heading={chart.dimension ?? 'Group'} />}>
                  {chart.id === 'weekday' ? <WeekdayChart chart={chart} currency={currency} /> : <BarsChart chart={chart} currency={currency} selected={picked(chart.dimension)} onSelect={pick(chart.dimension)} />}
                  {chart.groups_total && chart.groups_shown && chart.groups_total > chart.groups_shown ? <p className="mt-1 text-[11px] text-fg-muted">The {chart.groups_shown} biggest of {chart.groups_total} values. Click a bar to filter by it.</p> : chart.dimension ? <p className="mt-1 text-[11px] text-fg-muted">Click a bar to filter by it.</p> : null}
                </ChartCard>
              );
            case 'donut':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart" table={<PointsTable points={chart.points} kind={chart.value_kind} currency={currency} heading={chart.dimension ?? 'Group'} />}>
                  <DonutChart chart={chart} currency={currency} selected={picked(chart.dimension)} onSelect={pick(chart.dimension)} />
                </ChartCard>
              );
            case 'stacked':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart" table={<StackedTable chart={chart} currency={currency} />}>
                  <StackedBars chart={chart} currency={currency} />
                </ChartCard>
              );
            case 'histogram':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart" table={<HistogramTable chart={chart} currency={currency} />}>
                  <Histogram chart={chart} currency={currency} />
                </ChartCard>
              );
            case 'scatter':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart">
                  <ScatterPlot chart={chart} />
                </ChartCard>
              );
            case 'table':
              return (
                <ChartCard key={chart.id} title={chart.title} provenance={chart.provenance} className={span} testId="studio-chart">
                  <TopTable chart={chart} currency={currency} selected={picked(chart.dimension)} onSelect={pick(chart.dimension)} />
                </ChartCard>
              );
            default:
              return null;
          }
        })}
      </div>
      {notDrawn.length > 0 && (
        <details className="rounded-xl border border-border bg-card/60 px-4 py-3 text-xs" data-testid="studio-not-drawn">
          <summary className="cursor-pointer font-semibold text-fg-2">
            {notDrawn.length} {notDrawn.length === 1 ? 'chart was' : 'charts were'} not drawn, and why
          </summary>
          <ul className="mt-2 space-y-1.5">
            {notDrawn.map((chart) => (
              <li key={chart.id} className="text-fg-muted">
                <span className="font-semibold text-fg-2">{chart.title}:</span> {chart.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
};

/**
 * The dashboard: key numbers, what stands out, and a set of charts chosen from the data, all of it recomputed on the rows that pass the filters. Nothing on it
 * is drawn that was not computed from those rows; a chart that cannot be drawn honestly is listed with the reason instead.
 */
export const DashboardStudio: React.FC = () => {
  const datasetId = useAnalysisStore((s) => s.datasetId);
  const currency = useDatasetCurrency();
  const { from, to, categories, measure, dimension, selectDataset } = useStudioStore();
  const [retry, setRetry] = useState(0);
  useEffect(() => selectDataset(datasetId), [datasetId, selectDataset]);

  const request = useMemo(() => toRequest({ from, to, categories, measure, dimension }), [from, to, categories, measure, dimension]);
  const state = useDashboardView(datasetId, request, retry);
  const view = state.phase === 'idle' ? null : state.view;

  if (!datasetId) return <EmptyState title="No dataset yet" description="Upload a file and the dashboard is built from it." />;
  if (!view) {
    if (state.phase === 'error') return <ErrorState title="The dashboard could not be computed" message={state.message} onRetry={() => setRetry((n) => n + 1)} />;
    return <Skeletons />;
  }

  const busy = state.phase === 'loading';
  const { summary } = view;
  return (
    <div className="space-y-4" data-testid="studio" aria-busy={busy}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-fg">
            <LayoutDashboard className="h-5 w-5 text-primary" aria-hidden="true" />
            Dashboard
          </h2>
          <p className="text-xs text-fg-muted">
            Every number and chart below is computed from your data as read, on the rows that pass the filters.
            {summary.date_from && summary.date_to ? ` Dates ${summary.date_from} to ${summary.date_to}.` : ''}
          </p>
        </div>
      </div>

      <FilterBar catalog={view.catalog} rowsUsed={summary.rows_used} rowsTotal={summary.rows_total} busy={busy} />

      {state.phase === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger-muted/20 px-4 py-2 text-xs text-fg">
          {state.message}
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="cursor-pointer font-semibold text-primary hover:underline">Try again</button>
          <span className="text-fg-muted">The numbers below are from the last choice that worked.</span>
        </div>
      )}

      <div className={`space-y-4 transition-opacity ${busy ? 'opacity-60' : ''}`}>
        <KpiTiles tiles={view.kpis} currency={currency} filtered={view.applied.active} />
        {view.empty ? (
          <Card className="p-6" data-testid="studio-empty">
            <EmptyState title="Nothing to show" description={view.empty} />
          </Card>
        ) : (
          <>
            <Callouts callouts={view.callouts} currency={currency} />
            <Charts view={view} currency={currency} />
          </>
        )}
      </div>
    </div>
  );
};
