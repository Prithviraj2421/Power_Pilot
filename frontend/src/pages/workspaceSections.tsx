import React from 'react';
import type { MasterIntelligenceResult } from '../types/master';
import { LayoutGrid, LayoutDashboard, LayoutTemplate, Lightbulb, Code, Network, Target, Monitor, Sparkles, ShieldCheck, Download, FileSearch } from 'lucide-react';

export interface WorkspaceSection {
  id: string;
  label: string;
  icon: React.ReactElement;
}

/** The workspace's tabs, in order. One list, used by the tab bar and by the command palette so they cannot drift apart. */
export const WORKSPACE_SECTIONS: readonly WorkspaceSection[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid /> },
  { id: 'studio', label: 'Dashboard', icon: <LayoutDashboard /> },
  { id: 'quality', label: 'Data Quality', icon: <ShieldCheck /> },
  { id: 'dashboard', label: 'Layout Ideas', icon: <LayoutTemplate /> },
  { id: 'insights', label: 'Executive Insights', icon: <Lightbulb /> },
  { id: 'kpis', label: 'KPI & DAX Studio', icon: <Code /> },
  { id: 'relationships', label: 'Entity & Relationships', icon: <Network /> },
  { id: 'decision', label: 'Strategic Decisions', icon: <Target /> },
  { id: 'copilot', label: 'AI Copilot', icon: <Sparkles /> },
  { id: 'powerbi', label: 'Power BI Studio', icon: <Monitor /> },
  { id: 'proveit', label: 'Prove-It Migration', icon: <FileSearch /> },
  { id: 'export', label: 'Export Center', icon: <Download /> },
];

/** The count shown beside a section, from the analysis. Only the sections that have one appear. */
export function workspaceBadges(result: MasterIntelligenceResult | null): Record<string, number> {
  if (!result) return {};
  return {
    quality: result.quality_report?.total_issues_count || 0,
    insights: result.insight_report?.insights?.length || 0,
    kpis: result.kpi_report?.primary_kpis?.length || 0,
    relationships: result.relationship_report?.all_relationships?.length || 0,
    decision: result.decision_report?.primary_decisions?.length || 0,
  };
}
