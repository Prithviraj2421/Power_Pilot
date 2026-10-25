import React from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { ApplyResponse, ApplyStatus } from '../../../types';
import { SuccessCelebration } from './SuccessCelebration';
import { VerifiedNumber, type NumberStatus } from '../../../components/ui/VerifiedNumber';

const LABEL: Record<ApplyStatus, { text: string; variant: 'success' | 'warning' | 'danger' | 'info' }> = {
  written: { text: 'Added', variant: 'success' },
  verified: { text: 'Matches Power BI', variant: 'success' },
  refused: { text: 'Not added', variant: 'danger' },
  skipped_exists: { text: 'Skipped', variant: 'warning' },
  failed: { text: 'Failed', variant: 'danger' },
};

// Power BI's engine agreeing with PowerPilot is what 'written' and 'verified' mean; a refusal or failure means they did not.
const STATUS_OF: Record<ApplyStatus, NumberStatus> = { written: 'verified', verified: 'verified', refused: 'failed', failed: 'failed', skipped_exists: 'derived' };

export const ApplyOutcome: React.FC<{ outcome: ApplyResponse }> = ({ outcome }) => {
  const written = outcome.results.filter((r) => r.status === 'written');

  return (
    <div className="space-y-4" data-testid="apply-outcome">
      {!outcome.dry_run && written.length > 0 && <SuccessCelebration written={written} reminder={outcome.reminder} />}

      <Card className="p-6">
        <h3 className="mb-1 text-base font-bold text-fg">
          {outcome.dry_run ? 'Check against Power BI' : 'What happened'}
        </h3>
        {outcome.dry_run && (
          <p className="mb-3 text-xs text-fg-muted">Nothing was added. Power BI's own engine ran each measure.</p>
        )}
        <ul className="space-y-2">
          {outcome.results.map((r) => (
            <li key={`${r.kpi_id}`} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-fg">{r.name || r.kpi_id}</span>
                <Badge variant={LABEL[r.status].variant} showDot={false}>
                  {LABEL[r.status].text}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-fg-2">{r.reason}</p>
              {(r.engine_value !== null || r.computed_value !== null) && (
                <p className="mt-1 flex flex-wrap items-baseline gap-x-2 font-mono text-[11px] text-fg-subtle">
                  <span>Power BI:</span>{' '}
                  <VerifiedNumber value={r.engine_value} decimals={6} trim size="sm" animate={false} status={STATUS_OF[r.status]} label="Power BI's value" />{' '}
                  <span>· PowerPilot:</span>{' '}
                  <VerifiedNumber value={r.computed_value} decimals={6} trim size="sm" animate={false} status={STATUS_OF[r.status]} label="PowerPilot's value" />
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};
