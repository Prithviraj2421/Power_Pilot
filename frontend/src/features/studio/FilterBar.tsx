import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FilterX, X } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { datePresets, describeRange } from './studioFormat';
import { useStudioStore } from './useStudioStore';
import type { Catalog, Slicer } from './types';

const SlicerMenu: React.FC<{ slicer: Slicer; selected: string[]; onChange: (values: string[]) => void }> = ({ slicer, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => root.current && !root.current.contains(event.target as Node) && setOpen(false);
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const toggle = (value: string) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${selected.length ? 'border-primary/50 bg-primary-muted text-primary' : 'border-border bg-surface text-fg-2 hover:text-fg'}`}
      >
        {slicer.column}
        {selected.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-on-primary">{selected.length}</span>}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-60 rounded-xl border border-border bg-card p-2 shadow-glass" role="group" aria-label={`Filter by ${slicer.column}`}>
          <ul className="max-h-64 space-y-0.5 overflow-y-auto">
            {slicer.values.map((v) => (
              <li key={v.value}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-fg/5">
                  <input type="checkbox" checked={selected.includes(v.value)} onChange={() => toggle(v.value)} className="accent-[var(--pp-primary)]" />
                  <span className="min-w-0 flex-1 truncate text-fg">{v.value}</span>
                  <span className="tabular-nums text-fg-muted">{v.rows.toLocaleString()}</span>
                </label>
              </li>
            ))}
          </ul>
          {slicer.distinct > slicer.values.length && <p className="px-2 pt-1 text-[10px] text-fg-subtle">The {slicer.values.length} most common of {slicer.distinct} values.</p>}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-xs font-semibold text-primary hover:bg-fg/5">
              Clear {slicer.column}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const selectClass = 'cursor-pointer rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-fg focus:outline-none focus:ring-2 focus:ring-primary/50';

/**
 * The page's controls: a date range with quick ranges, a menu for each column worth slicing by, the number to chart and what to split it by.
 * What is chosen is kept in the studio store; the dashboard recomputes from it. Chips under the bar show (and remove) each active filter.
 */
export const FilterBar: React.FC<{ catalog: Catalog; rowsUsed: number; rowsTotal: number; busy: boolean }> = ({ catalog, rowsUsed, rowsTotal, busy }) => {
  const { from, to, categories, measure, dimension, setDateRange, setValues, clearColumn, clearFilters, setMeasure, setDimension } = useStudioStore();
  const presets = useMemo(() => (catalog.date ? datePresets(catalog.date.min, catalog.date.max) : []), [catalog.date]);
  const active = Boolean(from || to || Object.keys(categories).length);
  const measureValue = measure ?? catalog.measures.find((m) => m.default)?.column ?? '';
  const dimensionValue = dimension ?? catalog.dimensions.find((d) => d.default)?.column ?? '';

  const changeFrom = (value: string) => setDateRange(value || null, value && to && value > to ? value : to);
  const changeTo = (value: string) => setDateRange(value && from && value < from ? value : from, value || null);

  return (
    <Card className="space-y-3 p-4" data-testid="studio-filters">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {catalog.date && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Date range by ${catalog.date.column}`}>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">{catalog.date.column}</span>
            <input type="date" aria-label="From date" value={from ?? ''} min={catalog.date.min} max={to ?? catalog.date.max} onChange={(e) => changeFrom(e.target.value)} className={selectClass} />
            <span className="text-xs text-fg-muted">to</span>
            <input type="date" aria-label="To date" value={to ?? ''} min={from ?? catalog.date.min} max={catalog.date.max} onChange={(e) => changeTo(e.target.value)} className={selectClass} />
            <div className="flex flex-wrap gap-1">
              {presets.map((preset) => {
                const current = preset.from === from && preset.to === to;
                return (
                  <button key={preset.id} type="button" onClick={() => setDateRange(preset.from, preset.to)} aria-pressed={current} className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold ${current ? 'bg-primary text-on-primary' : 'bg-surface text-fg-muted hover:text-fg'}`}>
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {catalog.slicers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by">
            {catalog.slicers.map((slicer) => (
              <SlicerMenu key={slicer.column} slicer={slicer} selected={categories[slicer.column] ?? []} onChange={(values) => setValues(slicer.column, values)} />
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {catalog.measures.length > 0 && (
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
              Measure
              <select aria-label="Measure" value={measureValue} onChange={(e) => setMeasure(e.target.value)} className={selectClass}>
                {catalog.measures.map((m) => (
                  <option key={m.column} value={m.column}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {catalog.dimensions.length > 0 && (
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
              Break down by
              <select aria-label="Break down by" value={dimensionValue} onChange={(e) => setDimension(e.target.value)} className={selectClass}>
                {catalog.dimensions.map((d) => (
                  <option key={d.column} value={d.column}>
                    {d.column}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
        <span className="text-fg-muted" data-testid="studio-rows">
          {busy ? 'Updating… ' : ''}
          {rowsUsed.toLocaleString()} of {rowsTotal.toLocaleString()} rows
        </span>
        {(from || to) && (
          <button type="button" onClick={() => setDateRange(null, null)} aria-label="Remove the date filter" className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 font-medium text-fg-2 hover:text-fg">
            {describeRange(from, to)}
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
        {Object.entries(categories).map(([column, values]) => (
          <button key={column} type="button" onClick={() => clearColumn(column)} aria-label={`Remove the ${column} filter`} className="inline-flex max-w-xs cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 font-medium text-fg-2 hover:text-fg">
            <span className="truncate">{column}: {values.join(', ')}</span>
            <X className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>
        ))}
        {active && (
          <button type="button" onClick={clearFilters} className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline">
            <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
            Clear all filters
          </button>
        )}
      </div>
    </Card>
  );
};
