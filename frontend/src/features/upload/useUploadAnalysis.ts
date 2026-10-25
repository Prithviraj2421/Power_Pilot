import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUploadStore } from '../../store/useUploadStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { usePipelineStream } from '../../hooks/usePipelineStream';
import { captureDatasetChip } from '../pipeline/datasetChipFlip';

/** How long the finished pipeline view stays up: the camera flight through the rings takes about this long. Nothing to wait for when no stage ran. */
const FLIGHT_MS = 1400;
const REUSED_MS = 500;

/**
 * Uploading a file and analysing it. The analysis is streamed: `stages` is what the server reports as each pipeline stage starts and finishes,
 * not a timer. When it is done the result goes into the store and the app moves on to the workspace.
 */
export function useUploadAnalysis() {
  const navigate = useNavigate();
  const { file, setFile } = useUploadStore();
  const { setAnalysisResult, setStatus, setError } = useAnalysisStore();
  const { state, runUpload } = usePipelineStream();

  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setIsProcessing(true);
    setStatus('analyzing');
    setUploadError(null);

    // The backend registers the analysis and returns a dataset_id. Everything downstream (exports, Power BI assets, copilot) uses that id, so the
    // file is uploaded and analysed exactly once.
    const outcome = await runUpload(selectedFile);

    if (outcome.kind !== 'done') {
      setIsProcessing(false);
      if (outcome.kind === 'error') {
        setUploadError(outcome.message);
        setError(outcome.message);
      }
      return;
    }
    const { done } = outcome;
    setAnalysisResult(done.dataset?.filename ?? selectedFile.name, done.result, done.dataset.dataset_id, done.dataset);
    setTimeout(
      () => {
        void captureDatasetChip().finally(() => {
          setIsProcessing(false);
          navigate('/workspace');
        });
      },
      done.reused ? REUSED_MS : FLIGHT_MS
    );
  };

  return {
    fileName: file?.name ?? 'Dataset',
    isProcessing,
    phase: state.phase === 'idle' ? ('running' as const) : state.phase,
    stages: state.stages,
    reused: state.done?.reused ?? false,
    uploadError,
    handleFileChange,
  };
}
