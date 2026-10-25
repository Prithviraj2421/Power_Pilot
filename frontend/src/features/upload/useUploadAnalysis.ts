import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUploadStore } from '../../store/useUploadStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { AnalysisService } from '../../services/analysisService';

const LAST_STAGE = 11;

/**
 * Uploading a file and analysing it, unchanged from when it lived inside LandingPage.
 *
 * `stageIndex` is a timer (one stage every 450 ms), not an event from the backend: it shows the pipeline's real stages but not its real
 * progress. Live stage events arrive with the streaming update; until then the upload view says so.
 */
export function useUploadAnalysis() {
  const navigate = useNavigate();
  const { file, setFile } = useUploadStore();
  const { setAnalysisResult, setStatus, setError } = useAnalysisStore();

  const [isProcessing, setIsProcessing] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setIsProcessing(true);
    setStageIndex(0);
    setStatus('analyzing');
    setUploadError(null);

    const stageTimer = setInterval(() => {
      setStageIndex((prev) => {
        if (prev >= LAST_STAGE) {
          clearInterval(stageTimer);
          return LAST_STAGE;
        }
        return prev + 1;
      });
    }, 450);

    try {
      // The backend registers the analysis and returns a dataset_id. Everything
      // downstream (exports, Power BI assets, copilot) uses that id, so the CSV
      // is uploaded and analyzed exactly once.
      const response = await AnalysisService.analyzeCsv(selectedFile);
      setAnalysisResult(response.dataset?.filename ?? selectedFile.name, response.result, response.dataset_id, response.dataset);

      clearInterval(stageTimer);
      setStageIndex(LAST_STAGE);
      setTimeout(() => {
        setIsProcessing(false);
        navigate('/workspace');
      }, 1200);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed. Please check the CSV and try again.';
      clearInterval(stageTimer);
      setUploadError(message);
      setError(message);
      setIsProcessing(false);
    }
  };

  return { fileName: file?.name ?? 'Dataset', isProcessing, stageIndex, uploadError, handleFileChange };
}
