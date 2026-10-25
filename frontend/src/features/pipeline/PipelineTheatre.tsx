import React, { Suspense, lazy } from 'react';
import { AlertCircle, FileSpreadsheet } from 'lucide-react';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { useQualityTier } from '../../three/useQualityTier';
import type { StageView } from '../../types';
import { DATASET_CHIP_FLIP_ID } from './datasetChipFlip';
import { PipelineStepper } from './PipelineStepper';

// three.js is only fetched on the 3D tiers; the stepper below works without it.
const TheatreScene = lazy(() => import('../../three/PipelineTheatre/TheatreScene'));

export interface PipelineTheatreProps {
  stages: StageView[];
  phase: 'running' | 'done' | 'error';
  datasetName: string;
  /** Identical content was analysed before: no stage ran. */
  reused?: boolean;
  error?: string | null;
  title?: string;
}

/**
 * The analysis as it happens. Every light, number and chip comes from the server's own stage events: nothing here is a timer. On the 3D tiers
 * the pipeline is drawn as rings that light as their stage finishes; everywhere the stepper lists the same stages with what each found.
 */
export const PipelineTheatre: React.FC<PipelineTheatreProps> = ({ stages, phase, datasetName, reused = false, error, title }) => {
  const tier = useQualityTier();
  const finished = stages.filter((s) => s.status === 'done' || s.status === 'skipped').length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 rounded-3xl border border-border bg-card p-6" data-testid="pipeline-theatre" data-phase={phase}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-tight text-fg">{title ?? (phase === 'done' ? 'The analysis is ready' : 'Running the PowerPilot pipeline')}</h2>
          <p
            data-flip-id={DATASET_CHIP_FLIP_ID}
            className="mt-1 inline-flex max-w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-fg"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{datasetName}</span>
          </p>
        </div>
        <p className="text-xs text-fg-muted" role="status">
          <VerifiedNumber value={finished} unit="count" size="sm" animate={false} status="derived" label="Stages finished" /> of{' '}
          <VerifiedNumber value={stages.length} unit="count" size="sm" animate={false} status="derived" label="Stages in all" /> stages finished
        </p>
      </header>

      {tier !== 'static' && phase !== 'error' && !reused && (
        <Suspense fallback={<div className="h-[340px] w-full rounded-3xl border border-border bg-surface/50" aria-hidden="true" />}>
          <TheatreScene stages={stages} phase={phase} tier={tier} />
        </Suspense>
      )}

      {reused && <p className="rounded-xl border border-border bg-surface p-3 text-sm text-fg-2">This exact file was analysed before, so the saved analysis is shown and no stage had to run.</p>}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/10 p-4">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <p className="text-sm text-fg">{error}</p>
        </div>
      )}

      <PipelineStepper stages={stages} />
    </div>
  );
};
