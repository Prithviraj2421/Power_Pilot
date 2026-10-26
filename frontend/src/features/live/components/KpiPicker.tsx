import React from 'react';
import { MessageCircleQuestion, ShieldCheck } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { ApplyStatus, LiveKpi, LiveTableAnalysis } from '../../../types';
import { useExplainStore } from '../../../store/useExplainStore';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { unitForKind } from '../../../utils/formatNumber';
import { isWritable } from '../useLiveModel';

export interface KpiPickerProps {
  table: LiveTableAnalysis;
  selected: Set<string>;
  onToggle: (id: string) => void;
  /** What Power BI's own engine said about each KPI, once "Check against Power BI" or "Add" has run (by KPI id). */
  engine?: Record<string, ApplyStatus>;
}

function reasonDisabled(table: LiveTableAnalysis, kpi: LiveKpi): string | null {
  if (!table.can_write) return 'Only a sample of this table was read, so this cannot be checked against Power BI.';
  if (kpi.added_by_powerpilot) return 'PowerPilot already added this measure.';
  if (kpi.name_taken) return 'A measure with this name already exists in your model. It will not be touched.';
  if (!kpi.verified) return 'This KPI did not pass verification.';
  return null;
}

export const KpiPicker: React.FC<KpiPickerProps> = ({ table, selected, onToggle, engine = {} }) => {
  const openExplain = useExplainStore((s) => s.open);
  return (
  <Card className="p-4" data-testid={`analysis-${table.table}`}>
    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-bold text-fg">{table.table}</h3>
      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <Badge variant="info" showDot={false}>
          {table.domain}
        </Badge>
        <VerifiedNumber value={table.rows_read} unit="count" size="sm" animate={false} label="Rows read" /> of{' '}
        <VerifiedNumber value={table.rows_total} unit="count" size="sm" animate={false} label="Rows in the table" /> rows read
      </div>
    </div>

    {table.sampled && (
      <p className="mb-3 mt-2 text-xs text-warning" role="alert">
        Only the first {table.rows_read.toLocaleString('en-US')} of {table.rows_total.toLocaleString('en-US')} rows were
        read, so measures from this table cannot be added to your report.
      </p>
    )}

    {table.kpis.length === 0 ? (
      <p className="mt-3 text-sm text-fg-muted">No KPI could be verified for this table.</p>
    ) : (
      <ul className="mt-3 space-y-3">
        {table.kpis.map((kpi) => {
          const disabled = reasonDisabled(table, kpi);
          return (
            <li key={kpi.id} className="rounded-xl border border-border bg-surface p-3">
              <label className={`flex items-start gap-3 ${disabled ? 'opacity-70' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(kpi.id)}
                  disabled={!isWritable(table, kpi)}
                  onChange={() => onToggle(kpi.id)}
                  aria-label={`Add ${kpi.name} to my report`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-fg">{kpi.name}</span>
                    <span className="flex flex-wrap items-center gap-2">
                      {engine[kpi.id] === 'verified' || engine[kpi.id] === 'written' ? (
                        <Badge variant="success" showDot={false}>
                          <ShieldCheck className="mr-1 inline h-3 w-3" />
                          Verified by Power BI&apos;s engine
                        </Badge>
                      ) : engine[kpi.id] === 'refused' || engine[kpi.id] === 'failed' ? (
                        <Badge variant="danger" showDot={false}>
                          Power BI disagreed
                        </Badge>
                      ) : (
                        kpi.verified && (
                          <Badge variant="derived" showDot={false}>
                            <ShieldCheck className="mr-1 inline h-3 w-3" />
                            Checked by PowerPilot
                          </Badge>
                        )
                      )}
                      <VerifiedNumber
                        value={kpi.computed_value}
                        unit={unitForKind(kpi.value_kind)}
                        currency={table.currency}
                        status={kpi.verified ? 'verified' : 'failed'}
                        label={kpi.name}
                        provenance={kpi.formula ? { formula: kpi.formula, notes: kpi.note ? [kpi.note] : [] } : undefined}
                        size="md"
                        animate={false}
                      />
                    </span>
                  </span>
                  {kpi.formula && (
                    <code className="mt-1 block overflow-x-auto rounded-lg bg-background px-2 py-1 font-mono text-xs text-primary">
                      {kpi.formula}
                    </code>
                  )}
                  {kpi.baseline && <span className="mt-1 block text-xs text-fg-muted">{kpi.baseline}</span>}
                  {kpi.verified && (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        openExplain(kpi.name, { datasetId: table.dataset_id, allowFix: false });
                      }}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden="true" />
                      How was this worked out?
                    </button>
                  )}
                  {disabled && (
                    <span className="mt-1 block text-xs text-warning" data-testid="disabled-reason">
                      {disabled}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    )}

    {table.rejected.length > 0 && (
      <details className="mt-4 text-xs text-fg-muted">
        <summary className="cursor-pointer">{table.rejected.length} KPI(s) did not pass verification</summary>
        <ul className="mt-2 space-y-1">
          {table.rejected.map((r) => (
            <li key={r.name}>
              <span className="font-semibold text-fg">{r.name}</span> — {r.reason}
            </li>
          ))}
        </ul>
      </details>
    )}
  </Card>
  );
};
