import { Suspense, lazy, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { SITE_STATS } from '../../data/siteStats';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { QualityTier } from '../qualityTier';
import { Particles } from './Particles';
import { Rings } from './Rings';
import { END_X, TUNNEL_LENGTH } from './layout';
import { engineState } from './engineState';
import { useEngineColors } from './useEngineColors';

// Bloom is the heaviest part and only the high tier gets it.
const Effects = lazy(() => import('./Effects'));

const PARTICLES = { standard: 900, high: 1600 } as const;
const FOV = 40;

/** Draws a frame only while the scenes are on screen and the tab is visible; the canvas runs in demand mode and this asks for each frame. */
function Pacer() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      if (engineState.active && !document.hidden) invalidate();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [invalidate]);
  return null;
}

/** Fits the tunnel to the width of the screen, shifts it right on wide screens so it sits beside the headline, and leans it a little with the pointer. */
function Rig({ children }: { children: React.ReactNode }) {
  const group = useRef<Group>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const aspect = size.width / size.height;
    const needed = TUNNEL_LENGTH * 1.08;
    const z = needed / (2 * Math.tan((FOV * Math.PI) / 360) * aspect);
    camera.position.set(0, 0, Math.max(11, z));
    camera.lookAt(0, 0, 0);
  }, [size, camera]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const wide = size.width >= 1024;
    const hero = engineState.scene === 0;
    const ease = Math.min(1, delta * 2);
    const targetY = -0.45 + engineState.pointerX * 0.18 + engineState.progress * 0.5;
    const targetX = 0.18 + engineState.pointerY * 0.08;
    g.rotation.y += (targetY - g.rotation.y) * ease;
    g.rotation.x += (targetX - g.rotation.x) * ease;

    // Wide screens: behind the hero the tunnel spans the page; beside the text panels it shrinks into the right half so nothing covers it.
    const worldWidth = TUNNEL_LENGTH * 1.08;
    const scale = wide && !hero ? 0.42 : 1;
    const targetPosX = wide ? (hero ? END_X * 0.06 : worldWidth * 0.27) : 0;
    const targetPosY = wide ? (hero ? -1.15 : 0) : 1.2;
    g.scale.setScalar(g.scale.x + (scale - g.scale.x) * ease);
    g.position.x += (targetPosX - g.position.x) * ease;
    g.position.y += (targetPosY - g.position.y) * ease;
  });

  return <group ref={group}>{children}</group>;
}

export interface ProofEngineCanvasProps {
  tier: Exclude<QualityTier, 'static'>;
}

/** The 3D scene: one ring per pipeline stage, particles for candidate measures, and the gate where the refused ones fall away. */
export default function ProofEngineCanvas({ tier }: ProofEngineCanvasProps) {
  const theme = usePreferencesStore((s) => s.theme);
  const colors = useEngineColors(theme);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      engineState.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      engineState.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true" data-testid="proof-engine-canvas" data-tier={tier}>
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, near: 0.1, far: 60, position: [0, 0, 14] }}
        gl={{ alpha: true, antialias: tier === 'high', powerPreference: 'high-performance' }}
      >
        <Pacer />
        <Rig>
          <Rings colors={colors} />
          <Particles colors={colors} count={PARTICLES[tier]} redShare={SITE_STATS.redShare} />
        </Rig>
        {tier === 'high' && theme === 'dark' && (
          <Suspense fallback={null}>
            <Effects />
          </Suspense>
        )}
      </Canvas>
    </div>
  );
}
