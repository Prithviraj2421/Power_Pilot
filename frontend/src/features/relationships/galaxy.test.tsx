import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildGalaxy, columnProfile, roleFamily } from './galaxyData';
import { GalaxyView } from './components/GalaxyView';
import type { MasterIntelligenceResult } from '../../types';

let tier: 'static' | 'standard' = 'static';
vi.mock('../../three/useQualityTier', () => ({ useQualityTier: () => tier }));
vi.mock('../../three/DataGalaxy/GalaxyScene3D', () => ({
  default: ({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) => (
    <div data-testid="scene-3d" data-selected={selected ?? ''}>
      <button type="button" onClick={() => onSelect('amount')}>
        node amount
      </button>
    </div>
  ),
}));
vi.mock('../../three/DataGalaxy/GalaxyScene2D', () => ({ default: () => <div data-testid="scene-2d" /> }));

const column = (name: string, semantic_type: string, extra: Record<string, unknown> = {}) => ({ name, physical_type: 'float', semantic_type, confidence: 0.9, ambiguous: false, ...extra });

const result = {
  dataset_profile: {
    dataset_name: 'x',
    columns: [
      column('amount', 'revenue', { additivity: { class: 'additive', reason: 'r', confidence: 0.8, evidence: [{ kind: 'name_additive', class: 'additive', weight: 3, text: "the name says 'amount'" }] } }),
      column('unit_price', 'unknown', { additivity: { class: 'non_additive', reason: 'r', confidence: 0.9, evidence: [] } }),
      column('order_date', 'date'),
      column('region', 'region'),
      column('lonely', 'unknown'),
    ],
  },
  quality_report: { column_scores: [{ column_name: 'amount', completeness: 98, consistency: 90, validity: 95, uniqueness: 50, overall_score: 91 }] },
  relationship_report: { all_relationships: [{ source_column: 'amount', target_column: 'region', relationship_type: 'SEMANTIC_LINK', confidence: 0.7, cardinality: 'MANY_TO_MANY', reasoning: '', evidence: [] }, { source_column: 'amount', target_column: 'ghost', relationship_type: 'FOREIGN_KEY', confidence: 1, cardinality: 'ONE_TO_ONE', reasoning: '', evidence: [] }] },
  data_intelligence_report: {
    correlations: [
      { column_a: 'amount', column_b: 'unit_price', coefficient: -0.8, survived_fdr: true },
      { column_a: 'amount', column_b: 'order_date', coefficient: 0.2, survived_fdr: false },
    ],
  },
  kpi_report: { all_kpis: [{ name: 'Total Sales', trace: { roles: [{ role: 'revenue', chosen: 'amount' }] } }, { name: 'Average Price', trace: { roles: [{ role: 'x', chosen: 'unit_price' }] } }] },
} as unknown as MasterIntelligenceResult;

describe('buildGalaxy', () => {
  it('draws relationships and only the correlations that survived the correction, and never an edge to a column that is not there', () => {
    const { edges } = buildGalaxy(result);
    expect(edges.map((e) => `${e.source}-${e.target}-${e.kind}`).sort()).toEqual(['amount-region-relationship', 'amount-unit_price-correlation']);
  });

  it('sets edge weight from the relationship confidence or the size of the correlation', () => {
    const edges = buildGalaxy(result).edges;
    expect(edges.find((e) => e.kind === 'relationship')?.weight).toBe(0.7);
    expect(edges.find((e) => e.kind === 'correlation')?.weight).toBe(0.8);
  });

  it('makes the most used column the biggest: KPIs that use it count double, links count once', () => {
    const { nodes } = buildGalaxy(result);
    const by = Object.fromEntries(nodes.map((n) => [n.id, n]));
    expect(by.amount.importance).toBe(1);
    expect(by.amount.kpis).toEqual(['Total Sales']);
    expect(by.unit_price.importance).toBeGreaterThan(by.region.importance);
    expect(by.lonely.importance).toBe(0);
  });

  it('keeps the most important columns when there are too many', () => {
    const galaxy = buildGalaxy(result, 3);
    expect(galaxy.nodes).toHaveLength(3);
    expect(galaxy.hidden).toBe(2);
    expect(galaxy.nodes.map((n) => n.id)).toContain('amount');
    expect(galaxy.edges.every((e) => galaxy.nodes.some((n) => n.id === e.source) && galaxy.nodes.some((n) => n.id === e.target))).toBe(true);
  });

  it('groups roles into families, and says other for no meaning', () => {
    expect(roleFamily('revenue')).toBe('money');
    expect(roleFamily('date')).toBe('time');
    expect(roleFamily('customer')).toBe('entity');
    expect(roleFamily('unknown')).toBe('other');
    expect(roleFamily(undefined)).toBe('other');
  });
});

describe('columnProfile', () => {
  it('collects the role, additivity with its evidence, quality, KPIs and links of a column', () => {
    const profile = columnProfile(result, buildGalaxy(result), 'amount')!;
    expect(profile).toMatchObject({ role: 'revenue', kpis: ['Total Sales'], quality: { overall_score: 91 } });
    expect(profile.additivity?.class).toBe('additive');
    expect(profile.links).toHaveLength(2);
  });

  it('is null for a column that does not exist', () => {
    expect(columnProfile(result, buildGalaxy(result), 'nope')).toBeNull();
  });
});

describe('GalaxyView', () => {
  beforeEach(() => {
    tier = 'static';
  });

  it('shows the 2D graph and no switch where 3D should not run, with the columns as a list that opens the profile', async () => {
    const user = userEvent.setup();
    render(<GalaxyView result={result} />);
    expect(await screen.findByTestId('scene-2d')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Galaxy view' })).not.toBeInTheDocument();

    await user.click(screen.getByText('The columns as a list'));
    await user.click(within(screen.getByTestId('galaxy-list')).getByRole('button', { name: /amount/ }));

    const panel = screen.getByTestId('column-profile');
    expect(panel).toHaveTextContent('amount');
    expect(panel).toHaveTextContent('revenue');
    expect(screen.getByTestId('column-additivity')).toHaveTextContent('can be added up');
    expect(screen.getByTestId('column-additivity')).toHaveTextContent("the name says 'amount'");
    expect(panel).toHaveTextContent('Total Sales');
    expect(panel).toHaveTextContent(/91\s*%/);
  });

  it('says how a per-item column may not be added up', async () => {
    const user = userEvent.setup();
    render(<GalaxyView result={result} />);
    await user.click(within(screen.getByTestId('galaxy-list')).getByRole('button', { name: /unit_price/ }));
    expect(screen.getByTestId('column-additivity')).toHaveTextContent('never added up, averaged instead');
  });

  it('shows the 3D galaxy first where it is allowed, lets a click on a node open the profile, and switches to 2D', async () => {
    tier = 'standard';
    const user = userEvent.setup();
    render(<GalaxyView result={result} />);

    await user.click(await screen.findByRole('button', { name: 'node amount' }));
    expect(screen.getByTestId('column-profile')).toHaveTextContent('amount');
    expect(screen.getByTestId('scene-3d')).toHaveAttribute('data-selected', 'amount');

    await user.click(screen.getByRole('radio', { name: '2D' }));
    expect(await screen.findByTestId('scene-2d')).toBeInTheDocument();
  });

  it('closes the profile', async () => {
    const user = userEvent.setup();
    render(<GalaxyView result={result} />);
    await user.click(within(screen.getByTestId('galaxy-list')).getByRole('button', { name: /amount/ }));
    await user.click(screen.getByRole('button', { name: 'Close the column profile' }));
    expect(screen.queryByTestId('column-profile')).not.toBeInTheDocument();
  });

  it('explains what size, colour and thickness mean', () => {
    render(<GalaxyView result={result} />);
    expect(screen.getByLabelText('What the galaxy shows')).toHaveTextContent('Money');
    expect(screen.getByText(/Bigger means the analysis leans on the column more/)).toBeInTheDocument();
  });
});
