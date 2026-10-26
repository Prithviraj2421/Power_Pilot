import React from 'react';
import { Database } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { LiveStatus } from '../../../types';

export interface TablePickerProps {
  status: LiveStatus;
  selected: Set<string>;
  analyzing: boolean;
  onToggle: (name: string) => void;
  onAnalyze: () => void;
}

export const TablePicker: React.FC<TablePickerProps> = ({ status, selected, analyzing, onToggle, onAnalyze }) => {
  if (status.tables.length === 0) {
    return (
      <Card className="p-6 text-sm text-fg-2">
        This model has no tables with data to analyze yet. Load some data in Power BI, then reload this page.
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <Database className="h-5 w-5 text-primary" />
        <h3 className="text-base font-bold text-fg">Tables in your open model</h3>
      </div>

      <ul className="space-y-2" aria-label="Tables">
        {status.tables.map((table) => (
          <li key={table.name}>
            <label className="flex cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-border bg-surface px-3 py-2.5 hover:border-primary/40">
              <span className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={selected.has(table.name)}
                  onChange={() => onToggle(table.name)}
                  aria-label={`Analyze ${table.name}`}
                />
                <span className="font-medium text-fg">{table.name}</span>
              </span>
              <span className="flex items-center gap-2 text-xs text-fg-muted">
                {table.will_be_sampled && (
                  <Badge variant="warning" showDot={false}>
                    sample only
                  </Badge>
                )}
                <VerifiedNumber value={table.rows} unit="count" size="sm" animate={false} label="Rows" /> rows ·{' '}
                <VerifiedNumber value={table.columns} unit="count" size="sm" animate={false} label="Columns" /> columns
              </span>
            </label>
          </li>
        ))}
      </ul>

      {status.tables.some((t) => selected.has(t.name) && t.will_be_sampled) && (
        <p className="mt-3 text-xs text-warning" role="note">
          A table over {status.max_rows.toLocaleString('en-US')} rows is analyzed from its first{' '}
          {status.max_rows.toLocaleString('en-US')} rows. Its KPIs cannot be checked against Power BI's engine like for
          like, so they cannot be added to your report.
        </p>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[11px] text-fg-subtle">
          PowerPilot keeps a local copy of the rows it reads, on this computer only, so it can re-check KPIs. You can
          remove it afterwards.
        </p>
        <Button onClick={onAnalyze} disabled={selected.size === 0 || analyzing} isLoading={analyzing}>
          {analyzing ? 'Reading your model…' : 'Analyze selected'}
        </Button>
      </div>
    </Card>
  );
};
