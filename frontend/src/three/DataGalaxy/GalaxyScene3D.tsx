import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { Galaxy } from '../../features/relationships/galaxyData';
import { familyColors, galaxyTokens } from './galaxyColors';

export interface GalaxySceneProps {
  graph: Galaxy;
  selected: string | null;
  onSelect: (id: string | null) => void;
  height: number;
}

interface FlyingGraph {
  cameraPosition: (position: { x: number; y: number; z: number }, lookAt?: { x: number; y: number; z: number }, ms?: number) => void;
  renderer: () => { setPixelRatio: (ratio: number) => void; dispose: () => void };
  zoomToFit: (ms?: number, padding?: number) => void;
  pauseAnimation: () => void;
  resumeAnimation: () => void;
}

/**
 * The columns as a 3D force graph. Size is importance, colour is the role family, an edge is a relationship or a correlation that survived the correction
 * (thickness is its strength). Hover lights a node and its neighbours; click flies the camera to it. Lazy-loaded; the 2D graph and the list are the fallbacks.
 */
export default function GalaxyScene3D({ graph, selected, onSelect, height }: GalaxySceneProps) {
  const theme = usePreferencesStore((s) => s.theme);
  const colors = useMemo(() => familyColors(theme), [theme]);
  const tokens = useMemo(() => galaxyTokens(theme), [theme]);
  const box = useRef<HTMLDivElement>(null);
  const fg = useRef<FlyingGraph | null>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<string | null>(null);

  const data = useMemo(() => ({ nodes: graph.nodes.map((n) => ({ ...n })), links: graph.edges.map((e) => ({ ...e })) }), [graph]);
  const near = useMemo(() => {
    const set = new Set<string>();
    if (hover) {
      set.add(hover);
      for (const e of graph.edges) {
        if (e.source === hover) set.add(e.target);
        if (e.target === hover) set.add(e.source);
      }
    }
    return set;
  }, [hover, graph.edges]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observe = new ResizeObserver(() => setWidth(element.clientWidth || 600));
    observe.observe(element);
    setWidth(element.clientWidth || 600);
    // pause drawing while off screen or in a background tab; cap the pixel ratio
    const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((entries) => (entries.some((e) => e.isIntersecting) ? fg.current?.resumeAnimation() : fg.current?.pauseAnimation())) : null;
    io?.observe(element);
    const onVisibility = () => (document.hidden ? fg.current?.pauseAnimation() : fg.current?.resumeAnimation());
    document.addEventListener('visibilitychange', onVisibility);
    const graphRef = fg.current;
    graphRef?.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    return () => {
      observe.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      graphRef?.renderer().dispose();
    };
  }, []);

  const flyTo = (node: { x?: number; y?: number; z?: number }) => {
    if (node.x === undefined || node.y === undefined || node.z === undefined) return;
    const distance = 90;
    const ratio = 1 + distance / Math.max(Math.hypot(node.x, node.y, node.z), 1);
    fg.current?.cameraPosition({ x: node.x * ratio, y: node.y * ratio, z: node.z * ratio }, { x: node.x, y: node.y, z: node.z }, 900);
  };

  // a column chosen from the list flies the camera there too
  useEffect(() => {
    if (!selected) return;
    const node = data.nodes.find((n) => n.id === selected) as { x?: number; y?: number; z?: number } | undefined;
    if (node) flyTo(node);
  }, [selected, data.nodes]);

  return (
    <div ref={box} className="w-full overflow-hidden rounded-2xl border border-border bg-surface/40" style={{ height }} data-testid="galaxy-3d" aria-hidden="true">
      <ForceGraph3D
        ref={fg as never}
        width={width}
        height={height}
        graphData={data}
        backgroundColor="rgba(0,0,0,0)"
        showNavInfo={false}
        rendererConfig={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
        nodeLabel={(n: { id?: string | number; role?: string }) => `${n.id} (${n.role === 'unknown' ? 'no meaning found' : n.role})`}
        nodeVal={(n: { importance?: number }) => 1 + 10 * (n.importance ?? 0)}
        nodeOpacity={0.95}
        nodeColor={(n: { id?: string | number; family?: keyof typeof colors }) => {
          if (n.id === selected) return tokens.selected;
          if (hover && !near.has(String(n.id))) return tokens.dim;
          return colors[n.family ?? 'other'];
        }}
        linkWidth={(l: { weight?: number }) => 0.4 + 2.6 * (l.weight ?? 0)}
        linkOpacity={0.7}
        linkColor={(l: { source?: unknown; target?: unknown; kind?: string }) => {
          const ends = [l.source, l.target].map((end) => String((end as { id?: string })?.id ?? end));
          if (hover && !ends.every((id) => near.has(id))) return tokens.dim;
          return l.kind === 'correlation' ? tokens.correlation : tokens.edge;
        }}
        enableNodeDrag={false}
        cooldownTicks={140}
        onEngineStop={() => fg.current?.zoomToFit(600, 40)}
        onNodeHover={(n: { id?: string | number } | null) => setHover(n ? String(n.id) : null)}
        onNodeClick={(n: { id?: string | number; x?: number; y?: number; z?: number }) => {
          onSelect(String(n.id));
          flyTo(n);
        }}
        onBackgroundClick={() => onSelect(null)}
      />
    </div>
  );
}
