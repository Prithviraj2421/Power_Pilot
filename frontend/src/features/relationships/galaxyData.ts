import type { ColumnProfile, ColumnQualityScore, MasterIntelligenceResult } from '../../types';

export type RoleFamily = 'money' | 'quantity' | 'time' | 'entity' | 'category' | 'other';

/** The semantic roles PowerPilot reads, grouped into six families so the galaxy needs six colours, not thirty. */
const FAMILY: Record<string, RoleFamily> = {
  revenue: 'money', cost: 'money', profit: 'money', price: 'money', discount: 'money', salary: 'money', budget: 'money',
  quantity: 'quantity', stock: 'quantity', inventory: 'quantity', age: 'quantity', duration: 'quantity',
  date: 'time', time: 'time', timestamp: 'time',
  customer: 'entity', product: 'entity', employee: 'entity', patient: 'entity', order: 'entity', identifier: 'entity', invoice: 'entity', supplier: 'entity',
  category: 'category', region: 'category', city: 'category', department: 'category', segment: 'category', status: 'category', gender: 'category',
};

export const FAMILY_LABEL: Record<RoleFamily, string> = {
  money: 'Money (revenue, cost, profit, price)',
  quantity: 'Quantities',
  time: 'Dates and times',
  entity: 'Customers, products and other things you count',
  category: 'Groups (region, category, status)',
  other: 'No meaning found from the name',
};

export const roleFamily = (role: string | undefined): RoleFamily => FAMILY[(role ?? '').toLowerCase()] ?? 'other';

export interface GalaxyNode {
  id: string;
  role: string;
  family: RoleFamily;
  /** 0-1: how much the analysis leans on this column (KPIs that use it, links to other columns). */
  importance: number;
  degree: number;
  kpis: string[];
}

export interface GalaxyEdge {
  source: string;
  target: string;
  kind: 'relationship' | 'correlation';
  /** 0-1: the relationship's own confidence, or the size of the correlation. */
  weight: number;
  label: string;
}

export interface Galaxy {
  nodes: GalaxyNode[];
  edges: GalaxyEdge[];
  /** Columns left out to keep the picture readable (the least important). */
  hidden: number;
}

/**
 * The columns as a graph. Nodes are columns; edges are the relationships PowerPilot found and the correlations that survived the correction for the
 * number of tests run (a correlation that did not survive is noise and is not drawn). Importance is how many KPIs use the column plus how many links it has,
 * scaled to 0-1; nothing here is decorative.
 */
export function buildGalaxy(result: Pick<MasterIntelligenceResult, 'dataset_profile' | 'relationship_report' | 'data_intelligence_report' | 'kpi_report'>, maxNodes = 60): Galaxy {
  const columns = result.dataset_profile.columns;
  const known = new Set(columns.map((c) => c.name));

  const edges: GalaxyEdge[] = [];
  for (const r of result.relationship_report?.all_relationships ?? []) {
    if (known.has(r.source_column) && known.has(r.target_column) && r.source_column !== r.target_column) {
      edges.push({ source: r.source_column, target: r.target_column, kind: 'relationship', weight: clamp(r.confidence), label: r.relationship_type.replace(/_/g, ' ').toLowerCase() });
    }
  }
  for (const c of result.data_intelligence_report?.correlations ?? []) {
    if (c.survived_fdr && known.has(c.column_a) && known.has(c.column_b)) {
      edges.push({ source: c.column_a, target: c.column_b, kind: 'correlation', weight: clamp(Math.abs(c.coefficient)), label: `moves together (r = ${c.coefficient.toFixed(2)})` });
    }
  }

  const kpisOf = new Map<string, string[]>();
  for (const kpi of result.kpi_report?.all_kpis ?? []) {
    for (const column of new Set((kpi.trace?.roles ?? []).map((r) => r.chosen).filter((c): c is string => !!c))) {
      kpisOf.set(column, [...(kpisOf.get(column) ?? []), kpi.name]);
    }
  }

  const degree = new Map<string, number>();
  for (const e of edges) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }

  const raw = columns.map((c) => ({ column: c, score: 2 * (kpisOf.get(c.name)?.length ?? 0) + (degree.get(c.name) ?? 0) }));
  const top = Math.max(1, ...raw.map((r) => r.score));
  const ranked = [...raw].sort((a, b) => b.score - a.score);
  const kept = new Set(ranked.slice(0, maxNodes).map((r) => r.column.name));

  const nodes: GalaxyNode[] = raw
    .filter((r) => kept.has(r.column.name))
    .map((r) => ({
      id: r.column.name,
      role: r.column.semantic_type ?? 'unknown',
      family: roleFamily(r.column.semantic_type),
      importance: r.score / top,
      degree: degree.get(r.column.name) ?? 0,
      kpis: kpisOf.get(r.column.name) ?? [],
    }));
  return { nodes, edges: edges.filter((e) => kept.has(e.source) && kept.has(e.target)), hidden: columns.length - nodes.length };
}

export interface ColumnProfileView {
  name: string;
  role: string;
  roleConfidence: number | null;
  ambiguous: boolean;
  physicalType: string;
  additivity: NonNullable<ColumnProfile['additivity']> | null;
  quality: ColumnQualityScore | null;
  kpis: string[];
  links: GalaxyEdge[];
}

/** Everything the profile panel shows about one column, read from the result. */
export function columnProfile(result: Pick<MasterIntelligenceResult, 'dataset_profile' | 'quality_report'>, galaxy: Galaxy, name: string): ColumnProfileView | null {
  const column = result.dataset_profile.columns.find((c) => c.name === name);
  if (!column) return null;
  return {
    name,
    role: column.semantic_type ?? 'unknown',
    roleConfidence: typeof column.confidence === 'number' ? column.confidence : null,
    ambiguous: !!column.ambiguous,
    physicalType: column.physical_type,
    additivity: column.additivity ?? null,
    quality: result.quality_report?.column_scores?.find((s) => s.column_name === name) ?? null,
    kpis: galaxy.nodes.find((n) => n.id === name)?.kpis ?? [],
    links: galaxy.edges.filter((e) => e.source === name || e.target === name),
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
