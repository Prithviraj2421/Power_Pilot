import { useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { Galaxy } from '../../features/relationships/galaxyData';
import { familyColors, galaxyTokens } from './galaxyColors';
import type { GalaxySceneProps } from './GalaxyScene3D';

/** The same graph on a flat canvas for weak GPUs and reduced motion: laid out in advance (no animation), the same size, colour and thickness rules. */
export default function GalaxyScene2D({ graph, selected, onSelect, height }: GalaxySceneProps) {
  const theme = usePreferencesStore((s) => s.theme);
  const colors = useMemo(() => familyColors(theme), [theme]);
  const tokens = useMemo(() => galaxyTokens(theme), [theme]);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<string | null>(null);
  const data = useMemo(() => ({ nodes: graph.nodes.map((n) => ({ ...n })), links: graph.edges.map((e) => ({ ...e })) }), [graph]);
  const near = useMemo(() => {
    const set = new Set<string>(hover ? [hover] : []);
    if (hover) for (const e of graph.edges) (e.source === hover && set.add(e.target)) || (e.target === hover && set.add(e.source));
    return set;
  }, [hover, graph.edges]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observe = new ResizeObserver(() => setWidth(element.clientWidth || 600));
    observe.observe(element);
    setWidth(element.clientWidth || 600);
    return () => observe.disconnect();
  }, []);

  return (
    <div ref={box} className="w-full overflow-hidden rounded-2xl border border-border bg-surface/40" style={{ height }} data-testid="galaxy-2d" aria-hidden="true">
      <ForceGraph2D
        width={width}
        height={height}
        graphData={data}
        backgroundColor="rgba(0,0,0,0)"
        warmupTicks={150}
        cooldownTicks={0}
        enableNodeDrag={false}
        nodeRelSize={4}
        nodeLabel={(n: { id?: string | number; role?: string }) => `${n.id} (${n.role === 'unknown' ? 'no meaning found' : n.role})`}
        nodeVal={(n: { importance?: number }) => 1 + 6 * (n.importance ?? 0)}
        nodeColor={(n: { id?: string | number; family?: keyof typeof colors }) => (n.id === selected ? tokens.selected : hover && !near.has(String(n.id)) ? tokens.dim : colors[n.family ?? 'other'])}
        linkWidth={(l: { weight?: number }) => 0.5 + 2.5 * (l.weight ?? 0)}
        linkColor={(l: { kind?: string }) => (l.kind === 'correlation' ? tokens.correlation : tokens.edge)}
        onNodeHover={(n: { id?: string | number } | null) => setHover(n ? String(n.id) : null)}
        onNodeClick={(n: { id?: string | number }) => onSelect(String(n.id))}
        onBackgroundClick={() => onSelect(null)}
      />
    </div>
  );
}
