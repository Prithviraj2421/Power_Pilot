import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { BoxGeometry, CanvasTexture, Color, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { themeTokens } from '../../theme/colors';
import type { ReverseReport, ReverseStatus } from '../../types';
import { Pacer } from '../Pacer';
import type { QualityTier } from '../qualityTier';
import { useOnScreen } from '../useOnScreen';
import { flipDelay, wallLayout, type WallTile } from './tiles';

const FOV = 40;
const GAP = 1.12; // centre to centre, in tile widths
const TILE_W = 0.92;
const TILE_H = 0.62;
const FLIP_SECONDS = 0.55;

const STATUSES: ReverseStatus[] = ['REPRODUCED', 'AMBIGUOUS', 'NOT_REPRODUCIBLE', 'DERIVED'];
const GLYPH: Record<ReverseStatus, string> = { REPRODUCED: '✓', AMBIGUOUS: '?', NOT_REPRODUCIBLE: '✕', DERIVED: 'ƒ' };
const TOKEN: Record<ReverseStatus, string> = { REPRODUCED: 'success', AMBIGUOUS: 'warning', NOT_REPRODUCIBLE: 'danger', DERIVED: 'derived' };

const ease = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);

function glyphTexture(char: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = color;
    ctx.font = 'bold 96px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(char, 64, 70);
  }
  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export interface ProofWallSceneProps {
  report: Pick<ReverseReport, 'layout' | 'cells'>;
  selectedId: string | null;
  focusedId: string | null;
  onSelect: (id: string) => void;
  /** The words for a tile (its cell, place and status), shown on hover. */
  describe: (id: string) => string;
  tier: Exclude<QualityTier, 'static'>;
}

interface Shared {
  selectedId: string | null;
  focusedId: string | null;
  hoveredId: string | null;
}

/** The tiles, one InstancedMesh for the wall and one per status for the glyph that says what the colour means (colour is never the only signal). */
function Wall({ report, shared, onSelect, onHover }: { report: ProofWallSceneProps['report']; shared: React.MutableRefObject<Shared>; onSelect: (id: string) => void; onHover: (id: string | null) => void }) {
  const theme = usePreferencesStore((s) => s.theme);
  const { tiles } = useMemo(() => wallLayout(report), [report]);
  const tokens = themeTokens(theme);
  const tileMesh = useRef<InstancedMesh>(null);
  const glyphMeshes = useRef<Record<string, InstancedMesh | null>>({});
  const started = useRef<number | null>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const back = useMemo(() => new Color(tokens['surface-active']), [tokens]);
  const front = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, new Color(tokens[TOKEN[s]])])) as Record<ReverseStatus, Color>, [tokens]);

  const tileGeometry = useMemo(() => new BoxGeometry(TILE_W, TILE_H, 0.12), []);
  const glyphGeometry = useMemo(() => new PlaneGeometry(TILE_H * 0.8, TILE_H * 0.8), []);
  const tileMaterial = useMemo(() => new MeshBasicMaterial({ toneMapped: false }), []);
  const glyphMaterials = useMemo(
    () => Object.fromEntries(STATUSES.map((s) => [s, new MeshBasicMaterial({ map: glyphTexture(GLYPH[s], tokens['on-primary']), transparent: true, toneMapped: false })])) as Record<ReverseStatus, MeshBasicMaterial>,
    [tokens]
  );
  useEffect(
    () => () => {
      tileGeometry.dispose();
      glyphGeometry.dispose();
      tileMaterial.dispose();
      Object.values(glyphMaterials).forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    },
    [tileGeometry, glyphGeometry, tileMaterial, glyphMaterials]
  );

  const byStatus = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, tiles.filter((t) => t.status === s)])) as Record<ReverseStatus, WallTile[]>, [tiles]);

  useFrame(({ clock }) => {
    const mesh = tileMesh.current;
    if (!mesh) return;
    if (started.current === null) started.current = clock.elapsedTime;
    const now = clock.elapsedTime - started.current;
    const placed = (tile: WallTile, lift: number) => {
      const t = ease((now - flipDelay(tile)) / FLIP_SECONDS);
      const emphasis = shared.current.selectedId === tile.id ? 1.14 : shared.current.hoveredId === tile.id || shared.current.focusedId === tile.id ? 1.07 : 1;
      dummy.position.set(tile.x * GAP, tile.y * GAP, lift + (emphasis > 1 ? 0.12 : 0));
      dummy.rotation.set(Math.PI * (1 - t), 0, 0);
      dummy.scale.setScalar(emphasis);
      dummy.updateMatrix();
      return t;
    };
    tiles.forEach((tile, i) => {
      const t = placed(tile, 0);
      mesh.setMatrixAt(i, dummy.matrix);
      // before it flips a tile shows its back (neutral); the front is its status colour
      color.copy(t > 0.5 ? front[tile.status] : back);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    for (const status of STATUSES) {
      const glyphs = glyphMeshes.current[status];
      if (!glyphs) continue;
      byStatus[status].forEach((tile, i) => {
        const t = placed(tile, 0.075);
        dummy.scale.setScalar(t > 0.5 ? dummy.scale.x : 0.0001); // the glyph appears with the front of the tile
        dummy.updateMatrix();
        glyphs.setMatrixAt(i, dummy.matrix);
      });
      glyphs.count = byStatus[status].length;
      glyphs.instanceMatrix.needsUpdate = true;
    }
  });

  const idAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId !== undefined ? tiles[e.instanceId]?.id ?? null : null);

  return (
    <group>
      <instancedMesh
        ref={tileMesh}
        args={[tileGeometry, tileMaterial, Math.max(tiles.length, 1)]}
        frustumCulled={false}
        onPointerMove={(e) => {
          e.stopPropagation();
          onHover(idAt(e));
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          e.stopPropagation();
          const id = idAt(e);
          if (id) onSelect(id);
        }}
      />
      {STATUSES.map((status) => (
        <instancedMesh
          key={status}
          ref={(m) => {
            glyphMeshes.current[status] = m;
          }}
          args={[glyphGeometry, glyphMaterials[status], Math.max(byStatus[status].length, 1)]}
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
    </group>
  );
}

/** Frames the whole wall, and eases to the selected tile (or the one focused with the keyboard). */
function Rig({ report, shared }: { report: ProofWallSceneProps['report']; shared: React.MutableRefObject<Shared> }) {
  const { tiles, width, height } = useMemo(() => wallLayout(report), [report]);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const look = useRef(new Vector3());

  const overview = useMemo(() => {
    const aspect = size.width / size.height;
    const w = Math.max(width, 1) * GAP + 1;
    const h = Math.max(height, 1) * GAP + 1;
    const tan = Math.tan((FOV * Math.PI) / 360);
    const z = Math.max(w / (2 * tan * aspect), h / (2 * tan), 5);
    return { x: ((width - 1) / 2) * GAP, y: (-(height - 1) / 2) * GAP, z };
  }, [size, width, height]);

  useFrame((_, delta) => {
    const target = tiles.find((t) => t.id === (shared.current.selectedId ?? shared.current.focusedId));
    const goal = target ? { x: target.x * GAP, y: target.y * GAP, z: Math.min(overview.z, 8) } : overview;
    const k = Math.min(1, delta * 4);
    camera.position.x += (goal.x - camera.position.x) * k;
    camera.position.y += (goal.y - camera.position.y) * k;
    camera.position.z += (goal.z - camera.position.z) * k;
    look.current.set(camera.position.x, camera.position.y, 0);
    camera.lookAt(look.current);
  });
  return null;
}

/** The legacy report as a wall of tiles. Lazy-loaded; the table view next to it shows the same numbers and statuses and is what keyboards and screen readers use. */
export default function ProofWallScene({ report, selectedId, focusedId, onSelect, describe, tier }: ProofWallSceneProps) {
  const shared = useRef<Shared>({ selectedId, focusedId, hoveredId: null });
  shared.current.selectedId = selectedId;
  shared.current.focusedId = focusedId;
  const [hovered, setHovered] = useState<string | null>(null);
  const onScreen = useOnScreen<HTMLDivElement>();
  const { tiles } = useMemo(() => wallLayout(report), [report]);
  const hoveredTile = tiles.find((t) => t.id === hovered);

  return (
    <div ref={onScreen.ref} className="relative h-[420px] w-full overflow-hidden rounded-2xl border border-border bg-surface/40" data-testid="proof-wall-canvas" data-tier={tier} aria-hidden="true">
      <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, near: 0.1, far: 200, position: [0, 0, 20] }} gl={{ alpha: true, antialias: tier === 'high' }}>
        <Pacer isActive={onScreen.isActive} />
        <Rig report={report} shared={shared} />
        <Wall
          report={report}
          shared={shared}
          onSelect={onSelect}
          onHover={(id) => {
            shared.current.hoveredId = id;
            setHovered(id);
          }}
        />
        {hoveredTile && (
          <Html position={[hoveredTile.x * GAP, hoveredTile.y * GAP + 0.55, 0.3]} center style={{ pointerEvents: 'none' }}>
            <span className="whitespace-nowrap rounded-lg border border-border bg-card px-2 py-1 text-[11px] text-fg shadow-glass">{describe(hoveredTile.id)}</span>
          </Html>
        )}
      </Canvas>
    </div>
  );
}
