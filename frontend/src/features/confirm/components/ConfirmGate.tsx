import React, { useState } from 'react';
import { AnalysisService } from '../../../services/analysisService';
import { useAnalysisStore } from '../../../store/useAnalysisStore';
import type { ConfirmAnswers } from '../../../types';
import { ConfirmPanel } from './ConfirmPanel';

/**
 * Shows the "Confirm N things" step when the analysis has open questions, and the workspace (children) otherwise.
 * Confirming re-runs the analysis on the server and replaces the one in the store; skipping hides the step for this dataset
 * until the page is reloaded (the questions come back, since nothing was answered).
 */
export const ConfirmGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { intelligenceResult, datasetId, setAnalysisResult } = useAnalysisStore();
  const [skipped, setSkipped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const questions = intelligenceResult?.confirmation_questions ?? [];
  if (!intelligenceResult || !datasetId || questions.length === 0 || skipped === datasetId) return <>{children}</>;

  const confirm = async (answers: ConfirmAnswers) => {
    setBusy(true);
    setError(null);
    try {
      const { dataset, result } = await AnalysisService.confirm(datasetId, answers);
      setAnalysisResult(dataset.filename, result, dataset.dataset_id, dataset);
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : 'Could not apply your answers.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="py-8">
      <ConfirmPanel
        questions={questions}
        ambiguousTotal={intelligenceResult.ambiguous_total}
        busy={busy}
        error={error}
        onConfirm={(answers) => void confirm(answers)}
        onSkip={() => setSkipped(datasetId)}
      />
    </div>
  );
};
