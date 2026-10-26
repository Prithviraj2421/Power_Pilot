import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry, TorusGeometry, type Group, type Mesh } from 'three';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { GATE_STAGE_INDEX } from '../../data/pipelineStages';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { StageView } from '../../types';
import { Pacer } from '../Pacer';
import { useOnScreen } from '../useOnScreen';
import type { QualityTier } from '../qualityTier';
import { RADIUS, STAGE_COUNT, TUNNEL_LENGTH, ringX } from '../ProofEngine/layout';
import { useEngineColors, type EngineColors } from '../ProofEngine/useEngineColors';

const FOV = 40;
const MAX_CHIPS = 24;
const FLY_SECONDS = 1.2;
const SCHEMA_RING = 1; // stage 2: the columns are typed here
const BUCKET_Y = -2.4;

export interface TheatreSceneProps {
  stages: StageView[];
  phase: 'running' | 'done' | 'error';
  tier: Exclude<QualityTier, 'static'>;
}

interface Shared {
  stages: StageView[];
  phase: TheatreSceneProps['phase'];
}

/** A ring per stage. Pending is dim, running pulses (it is happening now), done is lit, skipped is half lit (it was kept from the first run). */
function StageRings({ shared, colors }: { shared: React.MutableRefObject<Shared>; colors: EngineColors }) {
  const geometry = useMemo(() => new TorusGeometry(RADIUS, 0.024, 8, 72), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const refs = useRef<(Mesh | null)[]>([]);
  const levels = useRef<number[]>(Array.from({ length: STAGE_COUNT }, () => 0.15));

  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime;
    shared.current.stages.forEach((stage, i) => {
      let target = 0.15;
      if (stage.status === 'running') target = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 6));
      else if (stage.status === 'done') target = 1;
      else if (stage.status === 'skipped') target = 0.55;
      levels.current[i] += (target - levels.current[i]) * Math.min(1, delta * 8);
      const mesh = refs.current[i];
      if (!mesh) return;
      const material = mesh.material as MeshBasicMaterial;
      material.color.copy(colors.ringIdle).lerp(colors.ringLit, levels.current[i]);
      material.opacity = 0.25 + 0.7 * levels.current[i];
      mesh.scale.setScalar(i === GATE_STAGE_INDEX ? 1.3 : 1);
    });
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
          <meshBasicMaterial transparent opacity={0.3} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

/**
 * The columns the entity stage gave a meaning to, as the server listed them: each leaves the schema ring and settles in the bucket of its role.
 * At most 24 are drawn; the rest are counted in the label.
 */
function ColumnChips({ shared, colors }: { shared: React.MutableRefObject<Shared>; colors: EngineColors }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new SphereGeometry(0.075, 8, 8), []);
  const material = useMemo(() => new MeshBasicMaterial({ toneMapped: false }), []);
  const dummy = useMemo(() => new Object3D(), []);
  const startedAt = useRef<number | null>(null);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  const entity = shared.current.stages[2];
  const columns = entity.extra.columns ?? [];
  const shown = columns.slice(0, MAX_CHIPS);
  const roles = useMemo(() => Array.from(new Set(shown.map((c) => c.role))), [shown.map((c) => c.role).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const slot = (role: string) => ringX(2) + roles.indexOf(role) * 1.25 - ((roles.length - 1) * 1.25) / 2 + 0.6;
  const perRole = useMemo(() => {
    const seen: Record<string, number> = {};
    return shown.map((c) => (seen[c.role] = (seen[c.role] ?? -1) + 1));
  }, [shown.map((c) => c.role).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m || shown.length === 0) return;
    if (shared.current.stages[2].status !== 'done') return;
    if (startedAt.current === null) startedAt.current = clock.elapsedTime;
    const elapsed = clock.elapsedTime - startedAt.current;
    shown.forEach((column, i) => {
      const angle = (i / shown.length) * Math.PI * 2;
      const from = [ringX(SCHEMA_RING), Math.cos(angle) * RADIUS, Math.sin(angle) * RADIUS];
      const to = [slot(column.role) + (perRole[i] % 3) * 0.17 - 0.17, BUCKET_Y - Math.floor(perRole[i] / 3) * 0.2, 0];
      const p = ease((elapsed - i * 0.05) / 1.1);
      dummy.position.set(from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p, from[2] * (1 - p));
      dummy.scale.setScalar(p > 0 ? 1 : 0.0001);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, colors.kept);
    });
    m.count = shown.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  if (shown.length === 0 || entity.status !== 'done') return null;
  const counts = shown.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.role]: (acc[c.role] ?? 0) + 1 }), {});
  return (
    <group>
      <instancedMesh ref={mesh} args={[geometry, material, MAX_CHIPS]} frustumCulled={false} />
      {roles.map((role) => (
        <Html key={role} position={[slot(role), BUCKET_Y - 0.75, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <span className="whitespace-nowrap rounded-full border border-border bg-card/90 px-2 py-0.5 text-[10px] text-fg-2">
            {role.replace(/_/g, ' ')} <VerifiedNumber value={counts[role]} unit="count" size="sm" animate={false} status="derived" label={`Columns that are ${role}`} />
          </span>
        </Html>
      ))}
      {columns.length > shown.length && (
        <Html position={[ringX(SCHEMA_RING), RADIUS + 0.55, 0]} center style={{ pointerEvents: 'none' }}>
          <span className="whitespace-nowrap text-[10px] text-fg-muted">
            +<VerifiedNumber value={columns.length - shown.length} unit="count" size="sm" animate={false} status="derived" label="More columns not drawn" /> more
          </span>
        </Html>
      )}
    </group>
  );
}

/** What the latest finished stage found, as a card on its own ring. */
function ResultCard({ stages, phase }: { stages: StageView[]; phase: TheatreSceneProps['phase'] }) {
  const latest = [...stages].reverse().find((s) => s.status === 'done');
  if (!latest || phase === 'done') return null;
  return (
    <Html position={[ringX(latest.stage - 1), RADIUS + 0.35, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="w-56 rounded-xl border border-primary/40 bg-card/95 p-2 text-left text-[11px] leading-snug text-fg-2" data-testid="theatre-card">
        <p className="font-semibold text-fg">{latest.label}</p>
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {latest.facts.map((fact) => (
            <span key={fact.label} className="whitespace-nowrap">
              {fact.text && <b className="mr-1 text-fg">{fact.text}</b>}
              <VerifiedNumber
                value={fact.value}
                unit={fact.unit === 'fraction' ? 'fraction' : fact.unit === 'percent' ? 'percent' : 'count'}
                decimals={fact.unit === 'fraction' ? 0 : undefined}
                trim
                size="sm"
                animate={false}
                status="derived"
                label={fact.label}
              />{' '}
              <span className="text-fg-muted">{fact.label.toLowerCase()}</span>
            </span>
          ))}
        </p>
      </div>
    </Html>
  );
}

/** Frames the tunnel, leans it slightly, and when the analysis is done flies the camera down the barrel and through the rings. */
function Rig({ shared, children }: { shared: React.MutableRefObject<Shared>; children: React.ReactNode }) {
  const group = useRef<Group>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const flyStart = useRef<number | null>(null);

  useEffect(() => {
    const aspect = size.width / size.height;
    const z = (TUNNEL_LENGTH * 1.22) / (2 * Math.tan((FOV * Math.PI) / 360) * aspect);
    camera.position.set(0, 0.2, Math.max(10, z));
    camera.lookAt(0, -0.4, 0);
  }, [size, camera]);

  useFrame(({ clock }, delta) => {
    const g = group.current;
    if (!g) return;
    const easeStep = Math.min(1, delta * 3);
    if (shared.current.phase === 'done') {
      if (flyStart.current === null) flyStart.current = clock.elapsedTime;
      const p = ease((clock.elapsedTime - flyStart.current) / FLY_SECONDS);
      g.rotation.y = -0.35 + (Math.PI / 2 + 0.35) * p; // turn until the tunnel points away from the camera
      g.rotation.x = 0.12 * (1 - p);
      g.position.z = p * (TUNNEL_LENGTH * 0.9); // then it comes through the camera
      g.position.y = 0;
      return;
    }
    g.rotation.y += (-0.35 - g.rotation.y) * easeStep;
    g.rotation.x += (0.12 - g.rotation.x) * easeStep;
  });

  return <group ref={group}>{children}</group>;
}

/** The pipeline as it runs: lit by the server's own stage events. Lazy-loaded; the 2D stepper is the fallback and shows the same facts. */
export default function TheatreScene({ stages, phase, tier }: TheatreSceneProps) {
  const theme = usePreferencesStore((s) => s.theme);
  const colors = useEngineColors(theme);
  const shared = useRef<Shared>({ stages, phase });
  shared.current = { stages, phase };
  const onScreen = useOnScreen<HTMLDivElement>();

  return (
    <div ref={onScreen.ref} className="relative h-[340px] w-full overflow-hidden rounded-3xl border border-border bg-card/60" aria-hidden="true" data-testid="theatre-canvas" data-tier={tier}>
      <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, near: 0.1, far: 80, position: [0, 0, 14] }} gl={{ alpha: true, antialias: tier === 'high' }}>
        <Pacer isActive={onScreen.isActive} />
        <Rig shared={shared}>
          <StageRings shared={shared} colors={colors} />
          <ColumnChips shared={shared} colors={colors} />
          <ResultCard stages={stages} phase={phase} />
        </Rig>
      </Canvas>
    </div>
  );
}
