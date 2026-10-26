import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { ReverseSummary } from '../../../types';

const PILL = 'rounded-full border px-3 py-1 text-xs font-semibold';

export interface SummaryBarProps {
  summary: ReverseSummary;
  warnings: string[];
  filename: string;
}

export const SummaryBar: React.FC<SummaryBarProps> = ({ summary, warnings, filename }) => {
  const fromData = summary.reproduced + summary.ambiguous + summary.not_reproducible;
  return (
    <Card className="space-y-3 p-5" data-testid="reverse-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-fg">
          <VerifiedNumber value={summary.percent_reproduced} unit="percent" trim size="lg" status={summary.percent_reproduced === 100 ? 'verified' : 'derived'} label="Reproduced" /> reproduced
        </h3>
        <span className="text-xs text-fg-muted">
          {filename} · <VerifiedNumber value={summary.cells} unit="count" size="sm" animate={false} label="Numbers in the report" /> numbers ·{' '}
          <VerifiedNumber value={summary.seconds} decimals={1} trim size="sm" animate={false} label="Seconds taken" /> s
        </span>
      </div>
      <p className="text-sm text-fg-2">
        {summary.reproduced} of the {fromData} numbers that come from the data were proven by recomputing them.
        {summary.suspected_errors > 0 && (
          <strong className="text-danger">
            {' '}
            {summary.suspected_errors} suspected {summary.suspected_errors === 1 ? 'mistake' : 'mistakes'} to check.
          </strong>
        )}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Results by status">
        <li className={`${PILL} border-success/50 bg-success/15 text-fg`}>
          <VerifiedNumber value={summary.reproduced} unit="count" size="sm" status="verified" label="Reproduced" /> reproduced
        </li>
        <li className={`${PILL} border-warning/50 bg-warning/15 text-fg`}>
          <VerifiedNumber value={summary.ambiguous} unit="count" size="sm" status="ambiguous" label="Several formulas fit" /> several formulas fit
        </li>
        <li className={`${PILL} border-danger/60 bg-danger/20 text-fg`}>
          <VerifiedNumber value={summary.not_reproducible} unit="count" size="sm" status="failed" label="Not reproduced" /> not reproduced
        </li>
        <li className={`${PILL} border-derived/40 bg-derived/15 text-fg`}>
          <VerifiedNumber value={summary.derived} unit="count" size="sm" status="derived" label="Calculated in the report" /> calculated in the report
        </li>
      </ul>
      {summary.budget_exhausted && (
        <p className="flex items-center gap-2 text-xs text-warning" role="note">
          <AlertTriangle className="h-4 w-4" /> The time limit ran out before every formula could be tried, so some numbers may have been missed.
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} className="text-xs text-warning" role="note">
          {warning}
        </p>
      ))}
    </Card>
  );
};
