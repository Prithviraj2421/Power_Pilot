import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, MessageCircleQuestion } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { useExplainStore } from '../../store/useExplainStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { useChartColors } from './chartSupport';
import { formatKind } from './studioFormat';
import type { KpiTile } from './types';

/** A line with no axes: the KPI month by month, the shape and nothing else. The exact numbers are in the KPI's explanation. */
const Sparkline: React.FC<{ points: KpiTile['spark']; color: string; label: string }> = ({ points, color, label }) => {
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const step = 100 / (points.length - 1);
  const coords = points.map((p, i) => (p.value === null ? null : `${(i * step).toFixed(1)},${(26 - ((p.value - low) / span) * 24).toFixed(1)}`)).filter(Boolean) as string[];
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="h-8 w-full" role="img" aria-label={label}>
      <polyline points={coords.join(' ')} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

const Delta: React.FC<{ compare: NonNullable<KpiTile['compare']> }> = ({ compare }) => {
  const change = compare.change_pct;
  if (change === null) return <p className="text-[11px] text-fg-muted">{compare.label}: no change to show (the earlier value is zero)</p>;
  const flat = Math.abs(change) < 0.05;
  const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <p className="flex items-center gap-1 text-[11px] text-fg-muted" data-testid="kpi-delta">
      <Icon className="h-3.5 w-3.5 text-fg-2" aria-hidden="true" />
      <span className="font-semibold text-fg-2">{`${change > 0 ? '+' : ''}${change.toFixed(1)}%`}</span>
      <span className="line-clamp-2 leading-4">{compare.label}</span>
    </p>
  );
};

/** The verified KPIs, each recomputed on the rows that pass the filters, with the change against the period before and its monthly shape. */
export const KpiTiles: React.FC<{ tiles: KpiTile[]; currency: string | null; filtered: boolean }> = ({ tiles, currency, filtered }) => {
  const colors = useChartColors();
  const openExplain = useExplainStore((s) => s.open);
  const datasetId = useAnalysisStore((s) => s.datasetId);
  if (tiles.length === 0) return null;
  return (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="studio-kpis">
      {tiles.map((tile) => (
        <Card key={tile.name} className="flex flex-col justify-between gap-2 p-4" data-testid="studio-kpi">
          <div>
            <p className="line-clamp-2 min-h-[2rem] text-[11px] font-semibold uppercase leading-4 tracking-wider text-fg-muted" title={tile.name}>{tile.name}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-fg" data-testid="kpi-value">
              {tile.value === null ? <span className="text-base font-semibold text-fg-muted">not computed</span> : formatKind(tile.value, tile.value_kind, currency)}
            </p>
          </div>
          {tile.compare && <Delta compare={tile.compare} />}
          <Sparkline points={tile.spark} color={colors.primary} label={`${tile.name} by month`} />
          <button type="button" onClick={() => openExplain(tile.name, datasetId ? { datasetId } : undefined)} className="inline-flex cursor-pointer items-center gap-1 self-start text-[11px] font-semibold text-primary hover:underline">
            <MessageCircleQuestion className="h-3 w-3" aria-hidden="true" />
            How was this worked out?
          </button>
          {filtered && <p className="text-[10px] text-fg-subtle">The explanation describes all rows; this tile is filtered.</p>}
        </Card>
      ))}
    </section>
  );
};
