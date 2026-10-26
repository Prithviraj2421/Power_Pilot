import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Box, Layers } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { Skeleton } from '../../../components/ui/Skeleton';
import { VerifiedNumber } from '../../../components/ui/VerifiedNumber';
import { cn } from '../../../utils/cn';
import { useQualityTier } from '../../../three/useQualityTier';
import { usePreferencesStore } from '../../../store/usePreferencesStore';
import { familyColors } from '../../../three/DataGalaxy/galaxyColors';
import type { MasterIntelligenceResult } from '../../../types';
import { FAMILY_LABEL, buildGalaxy, columnProfile, type RoleFamily } from '../galaxyData';
import { ColumnProfilePanel } from './ColumnProfilePanel';

// the graph libraries are only fetched when the galaxy is shown
const Scene3D = lazy(() => import('../../../three/DataGalaxy/GalaxyScene3D'));
const Scene2D = lazy(() => import('../../../three/DataGalaxy/GalaxyScene2D'));

type Mode = '3d' | '2d';
const HEIGHT = 440;

/**
 * The columns of the dataset as a graph you can look around: size is how much the analysis leans on a column, colour is what kind of thing it is, edges
 * are the relationships and the correlations that survived the correction (thicker is stronger). Click a column for its profile. The list below does
 * the same without a mouse; the 2D graph is for weak GPUs and reduced motion.
 */
export const GalaxyView: React.FC<{ result: MasterIntelligenceResult }> = ({ result }) => {
  const tier = useQualityTier();
  const theme = usePreferencesStore((s) => s.theme);
  const [mode, setMode] = useState<Mode>(tier === 'static' ? '2d' : '3d');
  const [selected, setSelected] = useState<string | null>(null);
  const galaxy = useMemo(() => buildGalaxy(result), [result]);
  const profile = selected ? columnProfile(result, galaxy, selected) : null;
  const colors = familyColors(theme);

  const families = useMemo(() => {
    const counts = new Map<RoleFamily, number>();
    for (const n of galaxy.nodes) counts.set(n.family, (counts.get(n.family) ?? 0) + 1);
    return [...counts.entries()];
  }, [galaxy.nodes]);
  const ranked = useMemo(() => [...galaxy.nodes].sort((a, b) => b.importance - a.importance), [galaxy.nodes]);

  if (galaxy.nodes.length === 0) return null;
  const Scene = mode === '3d' && tier !== 'static' ? Scene3D : Scene2D;

  return (
    <Card className="space-y-4 p-5" data-testid="galaxy">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-fg">Data galaxy</h3>
          <p className="text-xs text-fg-muted">
            <VerifiedNumber value={galaxy.nodes.length} unit="count" size="sm" animate={false} status="derived" label="Columns drawn" /> columns,{' '}
            <VerifiedNumber value={galaxy.edges.length} unit="count" size="sm" animate={false} status="derived" label="Links drawn" /> links
            {galaxy.hidden > 0 && (
              <>
                {' '}
                (<VerifiedNumber value={galaxy.hidden} unit="count" size="sm" animate={false} status="derived" label="Columns not drawn" /> least important columns not drawn)
              </>
            )}
            .
          </p>
        </div>
        {tier !== 'static' && (
          <div role="radiogroup" aria-label="Galaxy view" className="flex overflow-hidden rounded-lg border border-border">
            {(
              [
                ['3d', '3D', Box],
                ['2d', '2D', Layers],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={cn('flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors', mode === value ? 'bg-primary text-on-primary' : 'bg-surface text-fg-2 hover:bg-surface-hover')}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-3">
          {galaxy.edges.length === 0 && <p className="text-sm text-fg-muted">No links between these columns were found, so they are listed without edges.</p>}
          <Suspense fallback={<Skeleton className="w-full" style={{ height: HEIGHT }} aria-label="Loading the galaxy" />}>
            <Scene graph={galaxy} selected={selected} onSelect={setSelected} height={HEIGHT} />
          </Suspense>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-2" aria-label="What the galaxy shows">
            {families.map(([family, count]) => (
              <li key={family} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[family] }} aria-hidden="true" />
                {FAMILY_LABEL[family]} (<VerifiedNumber value={count} unit="count" size="sm" animate={false} status="derived" label="Columns in this group" />)
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-fg-muted">Bigger means the analysis leans on the column more (KPIs that use it, links to other columns). A thicker line is a stronger link. Grey-blue lines are relationships; the paler ones are correlations that survived the check for chance.</p>
        </div>

        <div className="space-y-3">
          {profile ? <ColumnProfilePanel profile={profile} onClose={() => setSelected(null)} /> : <p className="rounded-xl border border-border bg-surface p-4 text-sm text-fg-muted">Choose a column, in the graph or in the list, to see what it is, how it may be added up and what uses it.</p>}
          <details className="rounded-xl border border-border" data-testid="galaxy-list">
            <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">The columns as a list</summary>
            <ul className="max-h-64 divide-y divide-border overflow-y-auto">
              {ranked.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(node.id)}
                    aria-pressed={selected === node.id}
                    className={cn('flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-surface-hover', selected === node.id && 'bg-primary-muted')}
                  >
                    <span className="truncate font-mono text-fg">{node.id}</span>
                    <span className="shrink-0 text-fg-muted">{node.role === 'unknown' ? 'no meaning found' : node.role}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </Card>
  );
};
