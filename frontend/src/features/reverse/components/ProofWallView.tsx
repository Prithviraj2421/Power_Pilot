import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Box, Table2 } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { Skeleton } from '../../../components/ui/Skeleton';
import { cn } from '../../../utils/cn';
import { useQualityTier } from '../../../three/useQualityTier';
import { neighbour, wallLayout } from '../../../three/ProofWall/tiles';
import type { ReverseReport } from '../../../types';
import { describeCell } from '../reverseView';
import { ReportGrid, StatusLegend } from './ReportGrid';

// three.js is only fetched when the wall is shown on a device that can run it.
const ProofWallScene = lazy(() => import('../../../three/ProofWall/ProofWallScene'));

export interface ProofWallViewProps {
  report: ReverseReport;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Which view opens first. Inside Power BI it is the table: 3D is off until asked for. */
  defaultView?: 'wall' | 'table';
}

type View = 'wall' | 'table';

/**
 * The uploaded report as a wall of tiles (3D) or as the report drawn back as a table (2D). Both show the same numbers and statuses; the table is the
 * default under reduced motion, without WebGL and on a weak device, and is what screen readers use. The wall has its own keyboard path: arrow keys
 * move between numbers, Enter opens one.
 */
export const ProofWallView: React.FC<ProofWallViewProps> = ({ report, selectedId, onSelect, defaultView }) => {
  const tier = useQualityTier();
  const [view, setView] = useState<View>(tier === 'static' ? 'table' : (defaultView ?? 'wall'));
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const { tiles } = useMemo(() => wallLayout(report), [report]);
  const byId = useMemo(() => new Map(report.cells.map((c) => [c.id, c])), [report.cells]);
  const describe = (id: string) => (byId.get(id) ? describeCell(byId.get(id)!) : '');
  const show3d = view === 'wall' && tier !== 'static' && tiles.length > 0;

  if (!show3d) {
    return (
      <div className="space-y-3">
        {tier !== 'static' && tiles.length > 0 && <ViewToggle view={view} onChange={setView} />}
        {tier === 'static' && <p className="text-xs text-fg-muted">The 3D wall is off on this device (reduced motion, no WebGL or a slower processor). The table shows the same results.</p>}
        <ReportGrid report={report} selectedId={selectedId} onSelect={onSelect} />
      </div>
    );
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      setFocusedId(neighbour(tiles, focusedId ?? selectedId, event.key as 'ArrowLeft'));
    } else if ((event.key === 'Enter' || event.key === ' ') && focusedId) {
      event.preventDefault();
      onSelect(focusedId);
    }
  };

  return (
    <Card className="space-y-3 p-5" data-testid="proof-wall">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusLegend />
        <ViewToggle view={view} onChange={setView} />
      </div>
      <div
        role="application"
        tabIndex={0}
        aria-label="Proof wall. Use the arrow keys to move between the numbers of the report and Enter to open one. The table view lists the same numbers."
        onKeyDown={onKeyDown}
        onBlur={() => setFocusedId(null)}
        className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Suspense fallback={<Skeleton className="h-[420px] w-full" aria-label="Loading the wall" />}>
          <ProofWallScene report={report} selectedId={selectedId} focusedId={focusedId} onSelect={onSelect} describe={describe} tier={tier} />
        </Suspense>
        <p className="sr-only" aria-live="polite" data-testid="wall-announcement">
          {focusedId ? describe(focusedId) : ''}
        </p>
      </div>
      <p className="text-xs text-fg-muted">Each tile is one number of your report. They flip into place when the results arrive; click one to see how it was proven.</p>
    </Card>
  );
};

const ViewToggle: React.FC<{ view: View; onChange: (view: View) => void }> = ({ view, onChange }) => (
  <div role="radiogroup" aria-label="Report view" className="flex overflow-hidden rounded-lg border border-border">
    {(
      [
        ['wall', 'Wall', Box],
        ['table', 'Table', Table2],
      ] as const
    ).map(([value, label, Icon]) => (
      <button
        key={value}
        type="button"
        role="radio"
        aria-checked={view === value}
        onClick={() => onChange(value)}
        className={cn('flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors', view === value ? 'bg-primary text-on-primary' : 'bg-surface text-fg-2 hover:bg-surface-hover')}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </button>
    ))}
  </div>
);
