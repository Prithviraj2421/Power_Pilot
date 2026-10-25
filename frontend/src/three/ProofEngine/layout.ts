import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../../data/pipelineStages';

export const STAGE_COUNT = PIPELINE_STAGES.length;
export const RING_SPACING = 1.5;
export const RADIUS = 1.25;
export const TUNNEL_LENGTH = (STAGE_COUNT + 1) * RING_SPACING;

/** x position of ring i; the tunnel is centred on 0. */
export function ringX(i: number): number {
  return (i - (STAGE_COUNT - 1) / 2) * RING_SPACING;
}

export const GATE_X = ringX(GATE_STAGE_INDEX);
export const START_X = -TUNNEL_LENGTH / 2;
export const END_X = TUNNEL_LENGTH / 2;

/** Cheap deterministic hash in [0, 1) so the scene is the same on every load. */
export function hash(i: number, salt = 0): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
