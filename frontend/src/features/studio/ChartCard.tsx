import React, { useId, useState } from 'react';
import { Info, Table2 } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import type { Provenance } from './types';

interface ChartCardProps {
  title: string;
  provenance?: Provenance;
  /** The same numbers as a table: offered as a toggle, and the accessible way to read the chart. */
  table?: React.ReactNode;
  className?: string;
  testId?: string;
  children: React.ReactNode;
}

/**
 * Every chart sits in one of these: its title, a switch to the exact numbers, and a panel saying how the chart was drawn (what is aggregated, from how many
 * rows, and why this chart was chosen), so a chart is never a picture that cannot be checked.
 */
export const ChartCard: React.FC<ChartCardProps> = ({ title, provenance, table, className = '', testId, children }) => {
  const [showTable, setShowTable] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const infoId = useId();
  return (
    <Card className={`flex flex-col gap-3 p-5 ${className}`} data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-bold text-fg">{title}</h3>
        <div className="flex shrink-0 items-center gap-1">
          {table && (
            <button type="button" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable} aria-label={`${showTable ? 'Show the chart' : 'Show the numbers as a table'}: ${title}`} className={`cursor-pointer rounded-lg p-1.5 text-fg-muted hover:bg-fg/5 hover:text-fg ${showTable ? 'bg-primary-muted text-primary' : ''}`}>
              <Table2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {provenance && (
            <button type="button" onClick={() => setShowInfo((v) => !v)} aria-expanded={showInfo} aria-controls={infoId} aria-label={`How this chart was drawn: ${title}`} className={`cursor-pointer rounded-lg p-1.5 text-fg-muted hover:bg-fg/5 hover:text-fg ${showInfo ? 'bg-primary-muted text-primary' : ''}`}>
              <Info className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {provenance && showInfo && (
        <dl id={infoId} className="space-y-1 rounded-lg border border-border bg-surface/60 p-3 text-xs" data-testid="chart-provenance">
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-fg-muted">Shows</dt><dd className="text-fg">{provenance.text}</dd></div>
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-fg-muted">Rows used</dt><dd className="text-fg">{provenance.rows_used.toLocaleString()} of {provenance.rows_total.toLocaleString()}</dd></div>
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-fg-muted">Why this chart</dt><dd className="text-fg">{provenance.why}</dd></div>
        </dl>
      )}
      <div className="min-w-0">{showTable && table ? table : children}</div>
    </Card>
  );
};
