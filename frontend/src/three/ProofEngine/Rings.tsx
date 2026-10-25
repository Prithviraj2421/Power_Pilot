import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import { GATE_STAGE_INDEX } from '../../data/pipelineStages';
import { RADIUS, STAGE_COUNT, ringX } from './layout';
import { engineState } from './engineState';
import type { EngineColors } from './useEngineColors';

/** One ring per real pipeline stage. How lit a ring is says where the page is: the pipeline scene sweeps a light through them in order, the proof scene lights the gate. */
export function Rings({ colors }: { colors: EngineColors }) {
  const geometry = useMemo(() => new TorusGeometry(RADIUS, 0.022, 8, 72), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const refs = useRef<(Mesh | null)[]>([]);
  const levels = useRef<number[]>(Array.from({ length: STAGE_COUNT }, () => 0.35));

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    const scene = engineState.scene;
    for (let i = 0; i < STAGE_COUNT; i++) {
      let target = 0.4;
      if (scene === 1) target = 0.15;
      else if (scene === 2) target = 0.25 + 0.75 * Math.max(0, Math.cos(t * 0.9 - i * 0.35));
      else if (scene === 3) target = i === GATE_STAGE_INDEX ? 1 : 0.5;
      else if (scene === 4) target = 0.7;
      levels.current[i] += (target - levels.current[i]) * Math.min(1, delta * 4);
      const mesh = refs.current[i];
      if (!mesh) continue;
      const material = mesh.material as MeshBasicMaterial;
      material.color.copy(colors.ringIdle).lerp(colors.ringLit, levels.current[i]);
      material.opacity = 0.25 + 0.65 * levels.current[i];
      const isGate = i === GATE_STAGE_INDEX;
      mesh.scale.setScalar((isGate ? 1.35 : 1) + (scene === 3 && isGate ? 0.06 * Math.sin(t * 3) : 0));
    }
  });

  return (
    <group>
      {Array.from({ length: STAGE_COUNT }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            refs.current[i] = m;
          }}
          geometry={geometry}
          position={[ringX(i), 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
        >
          <meshBasicMaterial transparent opacity={0.4} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
