import { useEffect, useState } from 'react';
import { detectTier, type QualityTier } from './qualityTier';

/** Decides the tier once for this visit. */
export function useQualityTier(): QualityTier {
  const [tier] = useState<QualityTier>(() => detectTier());
  return tier;
}

/**
 * For the landing page: the first render does not look at the device. It says `pending`, and right after the first paint the cheap facts decide
 * (motion preference, cores, memory); WebGL itself is only probed when the 3D scene is about to load (creating a context is slow, and the headline
 * must not wait for it).
 */
export function useDeferredQualityTier(): QualityTier | 'pending' {
  const [tier, setTier] = useState<QualityTier | 'pending'>('pending');
  useEffect(() => {
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    const decide = () => setTier(detectTier(false));
    const handle = w.requestIdleCallback ? w.requestIdleCallback(decide, { timeout: 500 }) : window.setTimeout(decide, 0);
    return () => (w.requestIdleCallback ? w.cancelIdleCallback?.(handle) : window.clearTimeout(handle));
  }, []);
  return tier;
}
