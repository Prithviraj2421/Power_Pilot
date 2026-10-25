import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry } from 'three';
import { END_X, GATE_X, START_X, hash } from './layout';
import { engineState } from './engineState';
import type { EngineColors } from './useEngineColors';

const GATE_FALL_OFF = 1.6; // how far past the gate a refused particle travels before it is gone

export interface ParticlesProps {
  colors: EngineColors;
  count: number;
  /** Measured share of measures that are nonsense without the gate (0-1), from siteStats.json: the share refused at the gate. */
  redShare: number;
}

/**
 * Each particle is a candidate measure. Raw ones arrive scattered and grey. At the gate (the KPI Engine ring) the measures that are nonsense,
 * `redShare` of them, are refused: they turn red and fall away. The rest line up, turn cyan and end in the output.
 */
export function Particles({ colors, count, redShare }: ParticlesProps) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new SphereGeometry(0.035, 6, 6), []);
  const material = useMemo(() => new MeshBasicMaterial({ transparent: true, opacity: 0.9, toneMapped: false }), []);
  const dummy = useMemo(() => new Object3D(), []);
  const scratch = useMemo(() => new Color(), []);
  const redBlend = useRef(0);

  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        phase: hash(i, 1),
        angle: hash(i, 2) * Math.PI * 2,
        radius: Math.sqrt(hash(i, 3)),
        speed: 0.6 + hash(i, 4) * 0.8,
        wobble: hash(i, 5) * Math.PI * 2,
        refused: hash(i, 6) < redShare,
        side: hash(i, 7) < 0.5 ? -1 : 1,
      })),
    [count, redShare]
  );

  useLayoutEffect(() => {
    if (mesh.current) mesh.current.count = count;
  }, [count]);

  // geometry and material are ours (passed as constructor args), so r3f does not free them
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame(({ clock }, delta) => {
    const m = mesh.current;
    if (!m) return;
    const t = clock.elapsedTime;
    redBlend.current += ((engineState.scene === 1 ? 1 : 0) - redBlend.current) * Math.min(1, delta * 3);
    const length = END_X - START_X;

    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      const u = (s.phase + t * 0.045 * s.speed) % 1;
      const x = START_X + u * length;
      const beforeGate = x < GATE_X;
      const past = x - GATE_X;

      // scattered before the gate, narrowing as it nears it; tight lanes after
      const spread = beforeGate ? 1.5 - 1.1 * Math.max(0, (x - START_X) / (GATE_X - START_X)) : 0.32;
      let y = Math.sin(s.angle + t * 0.3 + s.wobble) * s.radius * spread;
      let z = Math.cos(s.angle + t * 0.3 + s.wobble) * s.radius * spread;
      let scale = 1;

      if (beforeGate) {
        scratch.copy(colors.raw);
        if (s.refused && redBlend.current > 0.01) scratch.lerp(colors.refused, redBlend.current);
      } else if (s.refused) {
        const d = Math.min(past / GATE_FALL_OFF, 1);
        y += s.side * d * d * 2.2;
        z += s.side * d * 0.6;
        scale = Math.max(0.0001, 1 - d);
        scratch.copy(colors.refused);
      } else {
        const toEnd = Math.max(0, (x - (END_X - 2.2)) / 2.2);
        y *= 1 - toEnd;
        z *= 1 - toEnd;
        scale = 1 - 0.5 * toEnd;
        scratch.copy(colors.kept).lerp(colors.output, toEnd);
      }

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, scratch);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} />;
}
