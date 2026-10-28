import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { initialPipelineState, pipelineReducer, usePipelineStream } from './usePipelineStream';
import { AnalysisStream } from '../services/analysisStream';
import type { StageEventPayload, StreamFrame } from '../types';

const stage = (n: number, status: StageEventPayload['status'], extra: Partial<StageEventPayload> = {}): StreamFrame => ({
  event: 'stage',
  data: { stage: n, label: `L${n}`, status, summary: `s${n}`, facts: [], extra: {}, duration_ms: status === 'done' ? 12 : null, ...extra },
});
const done: StreamFrame = { event: 'done', data: { status: 'success', dataset: { dataset_id: 'abc' } as never, result: {} as never, reused: false } };

async function* frames(list: StreamFrame[], gate?: Promise<void>): AsyncGenerator<StreamFrame> {
  for (const frame of list) {
    if (gate) await gate;
    yield frame;
  }
}

describe('pipelineReducer', () => {
  it('starts with every stage pending, named after the pipeline', () => {
    const state = initialPipelineState();
    expect(state.stages).toHaveLength(12);
    expect(state.stages.every((s) => s.status === 'pending')).toBe(true);
    expect(state.stages[4].label).toBe('KPI Engine');
  });

  it('applies a stage event to that stage only, keeping its facts and extra', () => {
    let state = pipelineReducer(initialPipelineState(), { type: 'start' });
    state = pipelineReducer(state, { type: 'frame', frame: stage(3, 'running') });
    state = pipelineReducer(state, {
      type: 'frame',
      frame: stage(3, 'done', { facts: [{ label: 'Columns with a meaning', value: 7, unit: 'count' }], extra: { columns: [{ name: 'amount', role: 'revenue' }] } }),
    });
    expect(state.stages[2]).toMatchObject({ status: 'done', summary: 's3', durationMs: 12 });
    expect(state.stages[2].facts[0].value).toBe(7);
    expect(state.stages[2].extra.columns).toEqual([{ name: 'amount', role: 'revenue' }]);
    expect(state.stages[1].status).toBe('pending');
  });

  it('marks a kept stage as skipped', () => {
    const state = pipelineReducer(initialPipelineState(), { type: 'frame', frame: stage(1, 'skipped') });
    expect(state.stages[0].status).toBe('skipped');
  });

  it('ends on done or on error', () => {
    expect(pipelineReducer(initialPipelineState(), { type: 'frame', frame: done }).phase).toBe('done');
    const failed = pipelineReducer(initialPipelineState(), { type: 'frame', frame: { event: 'error', data: { message: 'bad file' } } });
    expect(failed).toMatchObject({ phase: 'error', error: 'bad file' });
  });
});

describe('usePipelineStream', () => {
  afterEach(() => vi.restoreAllMocks());

  it('follows the stream and resolves with the result', async () => {
    vi.spyOn(AnalysisStream, 'upload').mockImplementation(() => frames([stage(1, 'running'), stage(1, 'done'), done]));
    const { result } = renderHook(() => usePipelineStream());

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.runUpload(new File(['a'], 'a.csv'));
    });

    expect(outcome).toMatchObject({ kind: 'done', done: { dataset: { dataset_id: 'abc' } } });
    expect(result.current.state.phase).toBe('done');
    expect(result.current.state.stages[0].status).toBe('done');
  });

  it('shows a stage as running before the next event arrives', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(AnalysisStream, 'upload').mockImplementation(() => frames([stage(1, 'running')], gate));
    const { result } = renderHook(() => usePipelineStream());

    act(() => void result.current.runUpload(new File(['a'], 'a.csv')));
    expect(result.current.state.phase).toBe('running');
    release();
    await waitFor(() => expect(result.current.state.stages[0].status).toBe('running'));
  });

  it('reports an error frame and resolves with null', async () => {
    vi.spyOn(AnalysisStream, 'upload').mockImplementation(() => frames([stage(1, 'running'), { event: 'error', data: { message: 'The file is empty' } }]));
    const { result } = renderHook(() => usePipelineStream());

    let outcome: unknown = 'unset';
    await act(async () => {
      outcome = await result.current.runUpload(new File(['a'], 'a.csv'));
    });

    expect(outcome).toEqual({ kind: 'error', message: 'The file is empty' });
    expect(result.current.state).toMatchObject({ phase: 'error', error: 'The file is empty' });
  });

  it('reports a refusal thrown before the stream starts', async () => {
    vi.spyOn(AnalysisStream, 'upload').mockImplementation(() => ({
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('Unsupported file type')) }),
    }) as unknown as ReturnType<typeof AnalysisStream.upload>);
    const { result } = renderHook(() => usePipelineStream());
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.runUpload(new File(['a'], 'a.pdf'));
    });
    expect(outcome).toEqual({ kind: 'error', message: 'Unsupported file type' });
    expect(result.current.state).toMatchObject({ phase: 'error', error: 'Unsupported file type' });
  });

  it('aborts the request when it unmounts', async () => {
    let signal: AbortSignal | undefined;
    vi.spyOn(AnalysisStream, 'upload').mockImplementation((_file, s) => {
      signal = s;
      return frames([stage(1, 'running')], new Promise<void>(() => {}));
    });
    const { result, unmount } = renderHook(() => usePipelineStream());
    act(() => void result.current.runUpload(new File(['a'], 'a.csv')));
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('starting a re-run replaces the previous progress', async () => {
    vi.spyOn(AnalysisStream, 'confirm').mockImplementation(() => frames([stage(1, 'skipped'), stage(2, 'done'), done]));
    const { result } = renderHook(() => usePipelineStream());
    await act(async () => {
      await result.current.runConfirm('abc', { column_overrides: { earnings: 'cost' } });
    });
    expect(result.current.state.stages[0].status).toBe('skipped');
    expect(result.current.state.stages[1].status).toBe('done');
    expect(AnalysisStream.confirm).toHaveBeenCalledWith('abc', { column_overrides: { earnings: 'cost' } }, expect.anything());
  });
});
