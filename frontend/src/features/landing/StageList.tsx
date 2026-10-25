import React from 'react';
import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../../data/pipelineStages';
import { cn } from '../../utils/cn';

/** The pipeline's real stages, in order, with what each does. The gate is marked. Always shown, with or without the 3D scene. */
export const StageList: React.FC = () => (
  <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm" data-testid="stage-list">
    {PIPELINE_STAGES.map((stage, i) => {
      const isGate = i === GATE_STAGE_INDEX;
      return (
        <li key={stage.id} className={cn('flex gap-3 rounded-xl border p-3', isGate ? 'border-primary/50 bg-primary-muted' : 'border-border bg-card')}>
          <span className={cn('font-mono text-xs w-6 shrink-0 pt-0.5', isGate ? 'text-primary' : 'text-fg-subtle')}>{String(stage.id).padStart(2, '0')}</span>
          <span>
            <span className="font-semibold text-fg block">
              {stage.label}
              {isGate && <span className="ml-2 text-[10px] uppercase tracking-wider text-primary">the gate</span>}
            </span>
            <span className="text-fg-muted text-xs">{stage.does}</span>
          </span>
        </li>
      );
    })}
  </ol>
);
