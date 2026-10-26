import React, { Suspense, lazy, useEffect, useState } from 'react';
import { SITE_STATS } from '../../data/siteStats';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { hasWebGL, type QualityTier } from '../../three/qualityTier';

// Everything three.js and GSAP lives behind these two imports: the page's text and upload work before they arrive, and the static tier never loads them.
const ProofEngineCanvas = lazy(() => import('../../three/ProofEngine/ProofEngineCanvas'));
const ScrollDriver = lazy(() => import('../../three/ProofEngine/ScrollDriver'));

/** How long the page may sit untouched before the 3D scene is loaded anyway. */
const SCENE_DELAY_MS = 6000;

const Legend: React.FC = () => (
  <div className="pointer-events-none fixed bottom-3 right-3 z-20 max-w-[18rem] rounded-xl border border-border bg-card/90 p-2 sm:p-3 text-xs text-fg-2" data-testid="engine-legend">
    <p className="font-semibold text-fg">Illustration, not your data</p>
    <p className="mt-1 leading-snug hidden sm:block">
      Each dot is a candidate measure. Grey arrives, cyan is kept, red is refused at the gate. Without the gate,{' '}
      <VerifiedNumber value={SITE_STATS.redShare * 100} unit="percent" decimals={1} trim size="sm" status="derived" animate={false} label="Share of nonsense measures without the gate" /> of the
      measures a naive tool emits are nonsense ({SITE_STATS.datasets} public datasets).
    </p>
  </div>
);

/**
 * The 3D scene behind the whole landing page. It mounts after first paint (idle), only on the 3D tiers, and renders nothing otherwise.
 * `data-scene` sections drive it through ScrollDriver.
 */
export const EngineBackdrop: React.FC<{ tier: QualityTier | 'pending'; /** The device turned out not to run WebGL: show the 2D version. */ onUnsupported?: () => void }> = ({ tier, onUnsupported }) => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (tier === 'static' || tier === 'pending') return;
    // The scene is decoration, and loading three.js is a long task: it waits until the person does something (move, scroll, touch, press a key) or, failing that,
    // until the page has been idle for a while. The headline, the upload and the numbers work long before.
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    const events = ['pointermove', 'pointerdown', 'scroll', 'keydown', 'touchstart'] as const;
    let handle = 0;
    let wait = 0;
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      cleanup();
      if (!hasWebGL()) {
        onUnsupported?.();
        return;
      }
      setReady(true);
    };
    const cleanup = () => {
      events.forEach((name) => window.removeEventListener(name, start));
      window.clearTimeout(wait);
      if (w.requestIdleCallback) w.cancelIdleCallback?.(handle);
      else window.clearTimeout(handle);
    };
    const arm = () => {
      if (cancelled) return;
      events.forEach((name) => window.addEventListener(name, start, { once: true, passive: true }));
      // untouched for SCENE_DELAY_MS, then at the next idle moment
      wait = window.setTimeout(() => {
        handle = w.requestIdleCallback ? w.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 0);
      }, SCENE_DELAY_MS);
    };
    // ?scene=now loads the scene at once (to look at it, or to measure it)
    const now = new URLSearchParams(window.location.search).get('scene') === 'now';
    if (now) start();
    else if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', arm);
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier]);

  if (tier === 'static' || tier === 'pending' || !ready) return null;
  return (
    <Suspense fallback={null}>
      <ProofEngineCanvas tier={tier} />
      <ScrollDriver />
      <Legend />
    </Suspense>
  );
};
