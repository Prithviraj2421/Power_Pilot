import { prefersReducedMotion } from '../hooks/useReducedMotion';

/** static: a plain diagram, no WebGL. standard: the 3D scene. high: the 3D scene with bloom. */
export type QualityTier = 'static' | 'standard' | 'high';

export interface DeviceFacts {
  reducedMotion: boolean;
  webgl: boolean;
  /** navigator.hardwareConcurrency; undefined when the browser does not say. */
  cores?: number;
  /** navigator.deviceMemory in GB; undefined when the browser does not say. */
  memoryGb?: number;
}

const MIN_CORES_FOR_3D = 5;
const MIN_CORES_FOR_BLOOM = 8;
const MIN_MEMORY_FOR_BLOOM = 8;

/** Pure: the whole decision, so it can be tested. Reduced motion, no WebGL or a weak device (4 cores or fewer) gets the static diagram. */
export function decideTier({ reducedMotion, webgl, cores, memoryGb }: DeviceFacts): QualityTier {
  if (reducedMotion || !webgl) return 'static';
  if (cores !== undefined && cores < MIN_CORES_FOR_3D) return 'static';
  const strong = (cores ?? 0) >= MIN_CORES_FOR_BLOOM && (memoryGb === undefined || memoryGb >= MIN_MEMORY_FOR_BLOOM);
  return strong ? 'high' : 'standard';
}

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Reads this device. In jsdom there is no WebGL, so tests get the static tier. */
export function detectTier(): QualityTier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return decideTier({ reducedMotion: prefersReducedMotion(), webgl: hasWebGL(), cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory });
}
