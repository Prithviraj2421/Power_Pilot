import React, { Suspense, lazy, useEffect, useState } from 'react';
import { SITE_STATS } from '../../data/siteStats';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { detectTier, type QualityTier } from '../../three/qualityTier';

// Everything three.js and GSAP lives behind these two imports: the page's text and upload work before they arrive, and the static tier never loads them.
const ProofEngineCanvas = lazy(() => import('../../three/ProofEngine/ProofEngineCanvas'));
const ScrollDriver = lazy(() => import('../../three/ProofEngine/ScrollDriver'));

/** Decides the tier once for this visit. */
export function useQualityTier(): QualityTier {
  const [tier] = useState<QualityTier>(() => detectTier());
  return tier;
}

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
export const EngineBackdrop: React.FC<{ tier: QualityTier }> = ({ tier }) => {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (tier === 'static') return;
    // requestIdleCallback is missing in Safari: fall back to a short timeout
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
    const handle = w.requestIdleCallback ? w.requestIdleCallback(() => setReady(true), { timeout: 1500 }) : window.setTimeout(() => setReady(true), 300);
    return () => {
      if (w.requestIdleCallback) w.cancelIdleCallback?.(handle);
      else window.clearTimeout(handle);
    };
  }, [tier]);

  if (tier === 'static' || !ready) return null;
  return (
    <Suspense fallback={null}>
      <ProofEngineCanvas tier={tier} />
      <ScrollDriver />
      <Legend />
    </Suspense>
  );
};
