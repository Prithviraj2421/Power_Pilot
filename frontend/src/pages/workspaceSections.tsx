import React from 'react';
import { LayoutGrid, LayoutDashboard, Lightbulb, Code, Network, Target, Monitor, Sparkles, ShieldCheck, Download, FileSearch } from 'lucide-react';

export interface WorkspaceSection {
  id: string;
  label: string;
  icon: React.ReactElement;
}

/** The workspace's tabs, in order. One list, used by the tab bar and by the command palette so they cannot drift apart. */
export const WORKSPACE_SECTIONS: readonly WorkspaceSection[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid /> },
  { id: 'quality', label: 'Data Quality', icon: <ShieldCheck /> },
  { id: 'dashboard', label: 'Executive Dashboard', icon: <LayoutDashboard /> },
  { id: 'insights', label: 'Executive Insights', icon: <Lightbulb /> },
  { id: 'kpis', label: 'KPI & DAX Studio', icon: <Code /> },
  { id: 'relationships', label: 'Entity & Relationships', icon: <Network /> },
  { id: 'decision', label: 'Strategic Decisions', icon: <Target /> },
  { id: 'copilot', label: 'AI Copilot', icon: <Sparkles /> },
  { id: 'powerbi', label: 'Power BI Studio', icon: <Monitor /> },
  { id: 'proveit', label: 'Prove-It Migration', icon: <FileSearch /> },
  { id: 'export', label: 'Export Center', icon: <Download /> },
];
