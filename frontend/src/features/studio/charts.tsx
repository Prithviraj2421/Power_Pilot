import React from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCompact } from '../../utils/formatNumber';
import { formatKind } from './studioFormat';
import { summarise, useChartColors } from './chartSupport';
import type { BarChart as BarChartData, HistogramChart, LineChart, Point, ScatterChart as ScatterChartData, StackedChart, TableChart } from './types';

interface Common {
  currency: string | null;
  /** Values currently filtered on for the chart's own breakdown, so the chosen bars stand out and the rest recede. */
  selected?: string[];
  onSelect?: (label: string) => void;
}

const axis = (color: string) => ({ stroke: color, fontSize: 11, tickLine: false }) as const;
const clickedLabel = (entry: unknown): string | undefined => (entry as { payload?: { label?: string }; name?: string })?.payload?.label ?? (entry as { name?: string })?.name;

function tooltipStyle(colors: ReturnType<typeof useChartColors>) {
  return { contentStyle: { backgroundColor: colors.tooltipBackground, borderColor: colors.tooltipBorder, color: colors.tooltipText, borderRadius: 8, fontSize: 12 }, labelStyle: { color: colors.tooltipText } };
}

export const TrendChart: React.FC<{ chart: LineChart } & Pick<Common, 'currency'>> = ({ chart, currency }) => {
  const colors = useChartColors();
  const last = chart.points.length - 1;
  // The month the data does not cover fully is joined to the line with a dashed stretch and a hollow dot: a drop into it is "not finished", not "collapsed".
  const data = chart.points.map((p, i) => ({
    label: p.label,
    value: p.value,
    solid: chart.partial_last && i === last ? null : p.value,
    dashed: chart.partial_last && i >= last - 1 ? p.value : null,
  }));
  return (
    <div role="img" aria-label={summarise(chart.title, chart.points, chart.value_kind, currency)} className="h-64 w-full" data-testid="chart-trend">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colors.primary} stopOpacity={0.28} />
              <stop offset="100%" stopColor={colors.primary} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis dataKey="label" {...axis(colors.axis)} minTickGap={24} />
          <YAxis {...axis(colors.axis)} width={52} tickFormatter={(v: number) => formatCompact(v, currency)} />
          <Tooltip {...tooltipStyle(colors)} formatter={(value: unknown) => [formatKind(Number(value), chart.value_kind, currency), chart.provenance.text]} />
          {chart.reference !== null && <ReferenceLine y={chart.reference} stroke={colors.axis} strokeDasharray="4 4" />}
          <Area type="monotone" dataKey="value" stroke="none" fill="url(#trend-fill)" isAnimationActive={false} />
          <Line type="monotone" dataKey="solid" stroke={colors.primary} strokeWidth={2} dot={{ r: 2.5, fill: colors.primary, stroke: colors.primary }} activeDot={false} isAnimationActive={false} connectNulls={false} legendType="none" tooltipType="none" />
          {chart.partial_last && (
            <Line
              type="monotone"
              dataKey="dashed"
              stroke={colors.primary}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={(props: { cx?: number; cy?: number; index?: number }) =>
                props.index === last ? <circle key="partial" cx={props.cx} cy={props.cy} r={5} fill={colors.tooltipBackground} stroke={colors.primary} strokeWidth={2} /> : <g key={props.index} />
              }
              activeDot={false}
              isAnimationActive={false}
              connectNulls={false}
              legendType="none"
              tooltipType="none"
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
};

export const BarsChart: React.FC<{ chart: BarChartData } & Common> = ({ chart, currency, selected = [], onSelect }) => {
  const colors = useChartColors();
  const height = Math.max(160, chart.points.length * 34 + 24);
  const fade = selected.length > 0;
  return (
    <div role="img" aria-label={summarise(chart.title, chart.points, chart.value_kind, currency)} style={{ height }} className="w-full" data-testid={`chart-${chart.id}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chart.points} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 4 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={112} {...axis(colors.axis)} tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)} />
          <Tooltip
            {...tooltipStyle(colors)}
            cursor={{ fill: colors.grid, opacity: 0.4 }}
            formatter={(value: unknown, _name: unknown, item: { payload?: Point }) => [
              `${formatKind(Number(value), chart.value_kind, currency)}${item.payload?.share != null ? ` (${item.payload.share.toFixed(1)}%)` : ''}`,
              chart.provenance.text,
            ]}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} isAnimationActive={false} cursor={onSelect ? 'pointer' : undefined} onClick={(entry) => { const label = clickedLabel(entry); if (label && onSelect) onSelect(label); }}>
            {chart.points.map((p) => (
              <Cell key={p.label} fill={!fade || selected.includes(p.label) ? colors.primary : colors.grid} />
            ))}
            <LabelList dataKey="value" position="right" fill={colors.axis} fontSize={11} formatter={(v: unknown) => formatCompact(Number(v), currency)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const WeekdayChart: React.FC<{ chart: BarChartData } & Pick<Common, 'currency'>> = ({ chart, currency }) => {
  const colors = useChartColors();
  const best = chart.points.reduce((a, b) => ((b.value ?? -Infinity) > (a.value ?? -Infinity) ? b : a), chart.points[0]);
  return (
    <div role="img" aria-label={summarise(chart.title, chart.points, chart.value_kind, currency, 7)} className="h-56 w-full" data-testid="chart-weekday">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chart.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis dataKey="label" {...axis(colors.axis)} tickFormatter={(v: string) => v.slice(0, 3)} />
          <YAxis {...axis(colors.axis)} width={48} tickFormatter={(v: number) => formatCompact(v, currency)} />
          <Tooltip {...tooltipStyle(colors)} formatter={(value: unknown) => [formatKind(Number(value), chart.value_kind, currency), chart.provenance.text]} />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {chart.points.map((p) => (
              <Cell key={p.label} fill={p.label === best.label ? colors.primary : colors.series[1]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const DonutChart: React.FC<{ chart: BarChartData } & Common> = ({ chart, currency, selected = [], onSelect }) => {
  const colors = useChartColors();
  const fade = selected.length > 0;
  return (
    <div className="flex flex-col items-center gap-3" data-testid="chart-share">
      <div role="img" aria-label={summarise(chart.title, chart.points, chart.value_kind, currency)} className="h-48 w-48 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip {...tooltipStyle(colors)} formatter={(value: unknown) => [formatKind(Number(value), chart.value_kind, currency), chart.provenance.text]} />
            <Pie data={chart.points} dataKey="value" nameKey="label" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none" isAnimationActive={false} cursor={onSelect ? 'pointer' : undefined} onClick={(entry) => { const label = clickedLabel(entry); if (label && onSelect) onSelect(label); }}>
              {chart.points.map((p, i) => (
                <Cell key={p.label} fill={!fade || selected.includes(p.label) ? colors.series[i % colors.series.length] : colors.grid} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full min-w-0 space-y-1 text-xs">
        {chart.points.map((p, i) => (
          <li key={p.label}>
            <button type="button" onClick={() => onSelect?.(p.label)} aria-pressed={selected.includes(p.label)} className="flex w-full cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-fg/5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors.series[i % colors.series.length] }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-fg-2">{p.label}</span>
              <span className="font-semibold text-fg">{p.share != null ? `${p.share.toFixed(1)}%` : formatKind(p.value, chart.value_kind, currency)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const StackedBars: React.FC<{ chart: StackedChart } & Pick<Common, 'currency'>> = ({ chart, currency }) => {
  const colors = useChartColors();
  const rows = chart.months.map((month, i) => Object.fromEntries([['month', month], ...chart.series.map((s) => [s.name, s.values[i] ?? 0])]));
  const totals = chart.months.map((month, i) => ({ label: month, value: chart.series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0) }));
  return (
    <div data-testid="chart-stacked">
      <div role="img" aria-label={summarise(chart.title, totals, chart.value_kind, currency, 4)} className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="month" {...axis(colors.axis)} minTickGap={18} />
            <YAxis {...axis(colors.axis)} width={52} tickFormatter={(v: number) => formatCompact(v, currency)} />
            <Tooltip {...tooltipStyle(colors)} formatter={(value: unknown, name: unknown) => [formatKind(Number(value), chart.value_kind, currency), String(name)]} />
            {chart.series.map((s, i) => (
              <Bar key={s.name} dataKey={s.name} stackId="a" fill={colors.series[i % colors.series.length]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-muted">
        {chart.series.map((s, i) => (
          <li key={s.name} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colors.series[i % colors.series.length] }} aria-hidden="true" />
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const Histogram: React.FC<{ chart: HistogramChart } & Pick<Common, 'currency'>> = ({ chart, currency }) => {
  const colors = useChartColors();
  const data = chart.bins.map((b) => ({ label: `${formatCompact(b.from ?? 0, currency)}–${formatCompact(b.to ?? 0, currency)}`, count: b.count }));
  return (
    <div data-testid="chart-distribution">
      <div role="img" aria-label={`${chart.title}: ${data.length} ranges of values, the most rows in ${data.reduce((a, b) => (b.count > a.count ? b : a), data[0]).label}`} className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
            <CartesianGrid stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" {...axis(colors.axis)} interval="preserveStartEnd" minTickGap={30} />
            <YAxis {...axis(colors.axis)} width={40} allowDecimals={false} />
            <Tooltip {...tooltipStyle(colors)} formatter={(value: unknown) => [`${Number(value).toLocaleString()} rows`, 'In this range']} />
            <Bar dataKey="count" fill={colors.series[1]} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {chart.outside > 0 && <p className="mt-1 text-[11px] text-fg-muted">{chart.outside.toLocaleString()} more rows lie outside this range (the most extreme values on either side).</p>}
    </div>
  );
};

export const ScatterPlot: React.FC<{ chart: ScatterChartData }> = ({ chart }) => {
  const colors = useChartColors();
  return (
    <div data-testid="chart-scatter">
      <div role="img" aria-label={`${chart.title}: ${chart.points.length} of ${chart.points_total} rows${chart.r !== null ? `, r = ${chart.r.toFixed(2)}` : ''}`} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={colors.grid} />
            <XAxis type="number" dataKey="x" name={chart.x} {...axis(colors.axis)} tickFormatter={(v: number) => formatCompact(v)} />
            <YAxis type="number" dataKey="y" name={chart.y} {...axis(colors.axis)} width={48} tickFormatter={(v: number) => formatCompact(v)} />
            <Tooltip {...tooltipStyle(colors)} cursor={{ strokeDasharray: '3 3' }} />
            <Scatter data={chart.points} fill={colors.primary} fillOpacity={0.55} isAnimationActive={false} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-[11px] text-fg-muted">
        x: {chart.x}, y: {chart.y}. {chart.r !== null ? `r = ${chart.r.toFixed(2)} on these rows. ` : ''}Each dot is one row.
      </p>
    </div>
  );
};

export const TopTable: React.FC<{ chart: TableChart } & Common> = ({ chart, currency, selected = [], onSelect }) => {
  const max = Math.max(...chart.rows.map((r) => Math.abs(r.value ?? 0)), 1);
  return (
    <table className="w-full text-xs" data-testid="chart-table">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-wider text-fg-muted">
          <th className="pb-2 font-semibold">{chart.dimension}</th>
          <th className="pb-2 font-semibold">{chart.provenance.measure}</th>
          <th className="pb-2 text-right font-semibold">Share</th>
          <th className="pb-2 text-right font-semibold">Rows</th>
        </tr>
      </thead>
      <tbody>
        {chart.rows.map((row) => (
          <tr key={row.label} className={`border-t border-border ${selected.includes(row.label) ? 'bg-primary-muted/40' : ''}`}>
            <td className="max-w-[9rem] truncate py-1.5 pr-2 text-fg">
              {onSelect ? (
                <button type="button" onClick={() => onSelect(row.label)} aria-pressed={selected.includes(row.label)} className="cursor-pointer truncate text-left hover:text-primary">
                  {row.label}
                </button>
              ) : (
                row.label
              )}
            </td>
            <td className="py-1.5 pr-2">
              <div className="flex items-center gap-2">
                <span className="h-1.5 rounded-full bg-primary/70" style={{ width: `${Math.max(2, (Math.abs(row.value ?? 0) / max) * 56)}px` }} aria-hidden="true" />
                <span className="font-semibold tabular-nums text-fg">{formatKind(row.value, chart.value_kind, currency)}</span>
              </div>
            </td>
            <td className="py-1.5 text-right tabular-nums text-fg-2">{row.share != null ? `${row.share.toFixed(1)}%` : '–'}</td>
            <td className="py-1.5 text-right tabular-nums text-fg-2">{row.rows.toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/** The exact numbers behind a chart as a table: the accessible view, and a way to read a value off precisely. */
export const PointsTable: React.FC<{ points: Point[]; kind: string; currency: string | null; heading: string }> = ({ points, kind, currency, heading }) => (
  <table className="w-full text-xs">
    <thead>
      <tr className="text-left text-[11px] uppercase tracking-wider text-fg-muted">
        <th className="pb-2 font-semibold">{heading}</th>
        <th className="pb-2 text-right font-semibold">Value</th>
        <th className="pb-2 text-right font-semibold">Rows</th>
      </tr>
    </thead>
    <tbody>
      {points.map((p) => (
        <tr key={p.label} className="border-t border-border">
          <td className="py-1.5 text-fg">{p.label}</td>
          <td className="py-1.5 text-right font-semibold tabular-nums text-fg">{formatKind(p.value, kind, currency)}</td>
          <td className="py-1.5 text-right tabular-nums text-fg-2">{p.rows?.toLocaleString() ?? '–'}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
