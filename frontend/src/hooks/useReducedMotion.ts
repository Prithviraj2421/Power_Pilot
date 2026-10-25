import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/** Whether the person asked the system for less motion. Read at call time so it also works outside React (3D quality tier, GSAP gates). */
export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia?.(QUERY).matches ?? false;
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  let query: MediaQueryList | undefined;
  try {
    query = window.matchMedia?.(QUERY);
  } catch {
    query = undefined;
  }
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
}

/** Live value of `prefers-reduced-motion: reduce`. When true: no count-up, no route transition, no parallax, no auto-rotation. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
