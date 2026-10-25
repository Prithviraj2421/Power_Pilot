import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

export interface CountUpOptions {
  enabled?: boolean;
  durationMs?: number;
}

/**
 * Counts from 0 to `target` once, the first time `ref`'s element is on screen. Always ends on exactly `target`.
 * With reduced motion, `enabled: false`, a non-finite target or no IntersectionObserver, it returns `target` at once.
 */
export function useCountUp<T extends Element>(target: number | null | undefined, { enabled = true, durationMs = 800 }: CountUpOptions = {}) {
  const ref = useRef<T | null>(null);
  const reduced = useReducedMotion();
  const animate = enabled && !reduced && typeof target === 'number' && Number.isFinite(target) && typeof IntersectionObserver !== 'undefined';
  const [current, setCurrent] = useState<number | null>(animate ? 0 : (target ?? null));
  const played = useRef(false);

  useEffect(() => {
    if (!animate || typeof target !== 'number') {
      setCurrent(target ?? null);
      return;
    }
    if (played.current) {
      setCurrent(target);
      return;
    }
    const element = ref.current;
    if (!element) return;
    let frame = 0;
    const run = () => {
      played.current = true;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min((now - start) / durationMs, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        setCurrent(t >= 1 ? target : target * eased);
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        run();
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [animate, target, durationMs]);

  return { ref, value: current };
}
