import React from 'react';
import { CheckCircle2, Circle, Loader2, MinusCircle } from 'lucide-react';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { cn } from '../../utils/cn';
import type { StageFact, StageView } from '../../types';

const UNIT = { count: 'count', percent: 'percent', fraction: 'fraction' } as const;

/** One thing a stage found: its label and the number, as VerifiedNumber. The domain also carries a word ("retail"). */
export const FactChip: React.FC<{ fact: StageFact }> = ({ fact }) => (
  <span className="inline-flex items-baseline gap-1 whitespace-nowrap text-[11px] text-fg-muted">
    {fact.text && <b className="text-fg">{fact.text}</b>}
    <VerifiedNumber value={fact.value} unit={UNIT[fact.unit]} decimals={fact.unit === 'fraction' ? 0 : undefined} trim size="sm" animate={false} status="derived" label={fact.label} />
    <span>{fact.label.toLowerCase()}</span>
  </span>
);

const ICON = {
  pending: <Circle className="h-4 w-4 text-fg-subtle" aria-hidden="true" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />,
  done: <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />,
  skipped: <MinusCircle className="h-4 w-4 text-derived" aria-hidden="true" />,
} as const;

const WORD = { pending: 'waiting', running: 'running', done: 'done', skipped: 'kept from the first run' } as const;

/**
 * The pipeline's stages with their real status and what each found, as the server reported it. This is the whole view where the 3D scene is not
 * used (reduced motion, no WebGL, a weak device), and the accessible list everywhere else.
 */
export const PipelineStepper: React.FC<{ stages: StageView[] }> = ({ stages }) => (
  <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="pipeline-stepper" aria-label="Pipeline stages">
    {stages.map((stage) => (
      <li
        key={stage.stage}
        data-status={stage.status}
        className={cn(
          'rounded-2xl border p-3 transition-colors',
          stage.status === 'running' && 'border-primary/60 bg-primary-muted',
          stage.status === 'done' && 'border-border bg-card',
          stage.status === 'skipped' && 'border-border bg-card opacity-80',
          stage.status === 'pending' && 'border-border/60 bg-surface/50 opacity-60'
        )}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0">{ICON[stage.status]}</span>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2 text-xs font-bold text-fg">
              <span className="truncate">{stage.label}</span>
              {stage.status === 'done' && stage.durationMs !== null && (
                <span className="shrink-0 font-normal text-fg-muted">
                  <VerifiedNumber value={stage.durationMs / 1000} decimals={1} trim size="sm" animate={false} status="derived" label="Seconds this stage took" /> s
                </span>
              )}
            </p>
            <span className="sr-only">{`${WORD[stage.status]}. ${stage.summary}`}</span>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5" aria-hidden="true">
              {stage.status === 'skipped' ? <span className="text-[11px] text-fg-muted">{stage.summary}</span> : stage.facts.map((fact) => <FactChip key={fact.label} fact={fact} />)}
              {stage.status === 'running' && <span className="text-[11px] text-primary">working on it</span>}
            </div>
          </div>
        </div>
      </li>
    ))}
  </ol>
);
