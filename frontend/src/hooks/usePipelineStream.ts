import { useCallback, useEffect, useReducer, useRef } from 'react';
import { PIPELINE_STAGES } from '../data/pipelineStages';
import { AnalysisStream } from '../services/analysisStream';
import type { ConfirmAnswers, DonePayload, StageView, StreamFrame } from '../types';

/** How a run ended: with the analysis, with a message for the person, or because it was replaced or abandoned. */
export type RunOutcome = { kind: 'done'; done: DonePayload } | { kind: 'error'; message: string } | { kind: 'aborted' };

export interface PipelineState {
  phase: 'idle' | 'running' | 'done' | 'error';
  stages: StageView[];
  done: DonePayload | null;
  error: string | null;
}

export const initialStages = (): StageView[] =>
  PIPELINE_STAGES.map((s) => ({ stage: s.id, label: s.label, status: 'pending', summary: '', facts: [], extra: {}, durationMs: null }));

export const initialPipelineState = (): PipelineState => ({ phase: 'idle', stages: initialStages(), done: null, error: null });

type Action = { type: 'reset' } | { type: 'start' } | { type: 'frame'; frame: StreamFrame } | { type: 'fail'; message: string };

export function pipelineReducer(state: PipelineState, action: Action): PipelineState {
  switch (action.type) {
    case 'reset':
      return initialPipelineState();
    case 'start':
      return { ...initialPipelineState(), phase: 'running' };
    case 'fail':
      return { ...state, phase: 'error', error: action.message };
    case 'frame': {
      const { frame } = action;
      if (frame.event === 'stage') {
        const e = frame.data;
        const stages = state.stages.map((s) =>
          s.stage === e.stage ? { ...s, status: e.status, summary: e.summary || s.summary, facts: e.facts.length ? e.facts : s.facts, extra: { ...s.extra, ...e.extra }, durationMs: e.duration_ms ?? s.durationMs } : s
        );
        return { ...state, stages };
      }
      if (frame.event === 'done') {
        // Identical content that was analysed before runs no stages: they stay as they were, and the view says why.
        return { ...state, phase: 'done', done: frame.data };
      }
      return { ...state, phase: 'error', error: frame.data.message };
    }
  }
}

/**
 * Runs an analysis (an upload, or a re-run with answers) and exposes its progress as the server reports it: which stage is running, what each
 * finished stage found. Starting another run, or unmounting, aborts the one in flight.
 */
export function usePipelineStream() {
  const [state, dispatch] = useReducer(pipelineReducer, undefined, initialPipelineState);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(async (frames: (signal: AbortSignal) => AsyncGenerator<StreamFrame>): Promise<RunOutcome> => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    dispatch({ type: 'start' });
    const fail = (message: string): RunOutcome => {
      dispatch({ type: 'fail', message });
      return { kind: 'error', message };
    };
    try {
      for await (const frame of frames(mine.signal)) {
        if (mine.signal.aborted) return { kind: 'aborted' };
        dispatch({ type: 'frame', frame });
        if (frame.event === 'done') return { kind: 'done', done: frame.data };
        if (frame.event === 'error') return { kind: 'error', message: frame.data.message };
      }
      return mine.signal.aborted ? { kind: 'aborted' } : fail('The analysis ended before it finished. Please try again.');
    } catch (error) {
      if (mine.signal.aborted) return { kind: 'aborted' };
      return fail(error instanceof Error ? error.message : 'Analysis failed. Please check the file and try again.');
    }
  }, []);

  const runUpload = useCallback((file: File) => run((signal) => AnalysisStream.upload(file, signal)), [run]);
  const runConfirm = useCallback((datasetId: string, answers: ConfirmAnswers) => run((signal) => AnalysisStream.confirm(datasetId, answers, signal)), [run]);
  const reset = useCallback(() => {
    controller.current?.abort();
    dispatch({ type: 'reset' });
  }, []);

  return { state, runUpload, runConfirm, reset };
}
