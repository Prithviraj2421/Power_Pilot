import type { DatasetRecord } from './dataset';
import type { MasterIntelligenceResult } from './master';

/** One number a stage found, computed on the server from that stage's own output. */
export interface StageFact {
  label: string;
  value: number;
  unit: 'count' | 'percent' | 'fraction';
  /** A word that goes with the number (the domain's name). */
  text?: string;
}

export type StageStatus = 'running' | 'done' | 'skipped';

/** A progress event from the pipeline (`POST /datasets/stream`, `POST /datasets/{id}/confirm/stream`). */
export interface StageEventPayload {
  /** 1-based, as in the pipeline's own comments. */
  stage: number;
  label: string;
  status: StageStatus;
  /** One plain sentence, for screen readers and views that cannot draw the facts. */
  summary: string;
  facts: StageFact[];
  /** What a view can draw: stage 3 lists the columns that were given a meaning. */
  extra: { columns?: { name: string; role: string }[] } & Record<string, unknown>;
  duration_ms: number | null;
}

export interface DonePayload {
  status: string;
  dataset: DatasetRecord;
  result: MasterIntelligenceResult;
  /** Identical content was already registered: no stages ran. */
  reused: boolean;
}

export type StreamFrame =
  | { event: 'stage'; data: StageEventPayload }
  | { event: 'done'; data: DonePayload }
  | { event: 'error'; data: { message: string; detail?: string } };

/** What the UI knows about one stage so far. */
export interface StageView {
  stage: number;
  label: string;
  status: 'pending' | StageStatus;
  summary: string;
  facts: StageFact[];
  extra: StageEventPayload['extra'];
  durationMs: number | null;
}
