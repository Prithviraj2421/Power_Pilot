import React, { useState } from 'react';
import { usePipelineStream } from '../../../hooks/usePipelineStream';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ConfirmAnswers } from '../../../types';
import { PipelineTheatre } from '../../pipeline/PipelineTheatre';
import { ConfirmPanel } from './ConfirmPanel';

/**
 * Shows the "confirm N things" step when the analysis has open questions, and the workspace (children) otherwise.
 * Confirming re-runs the analysis on the server and replaces the one in the store; while it runs, the pipeline view shows which stages re-run (the
 * first one is kept from the first run). Skipping hides the step for this dataset until the page is reloaded (the questions come back, since
 * nothing was answered).
 */
export const ConfirmGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { intelligenceResult, datasetId, currentDatasetName, setAnalysisResult } = useAnalysisStore();
  const [skipped, setSkipped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { state, runConfirm } = usePipelineStream();

  const questions = intelligenceResult?.confirmation_questions ?? [];
  const rerunning = state.phase === 'running';
  if (!intelligenceResult || !datasetId || questions.length === 0 || skipped === datasetId) return <>{children}</>;

  const confirm = async (answers: ConfirmAnswers) => {
    setError(null);
    const outcome = await runConfirm(datasetId, answers);
    if (outcome.kind === 'done') setAnalysisResult(outcome.done.dataset.filename, outcome.done.result, outcome.done.dataset.dataset_id, outcome.done.dataset);
    else if (outcome.kind === 'error') setError(outcome.message);
  };

  // The panel stays mounted underneath, so a refused answer comes back to the same card with the same answers selected.
  return (
    <>
      <ConfirmPanel
        questions={questions}
        ambiguousTotal={intelligenceResult.ambiguous_total}
        busy={rerunning}
        error={error}
        onConfirm={(answers) => void confirm(answers)}
        onSkip={() => setSkipped(datasetId)}
      />
      {rerunning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background/95 p-4">
          <PipelineTheatre stages={state.stages} phase="running" datasetName={currentDatasetName ?? 'Dataset'} title="Applying your answers" />
        </div>
      )}
    </>
  );
};
