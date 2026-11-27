import React from 'react';
import { Database, FlaskConical, Lightbulb, MessageCircleQuestion, Network, Target } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';
import { KpiValue } from '../kpis/components/KpiValue';
import { DynamicChartRenderer } from '../dashboard/components/DynamicChartRenderer';
import { useExplainStore } from '../../store/useExplainStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { YourDataCard } from './YourDataCard';
import type { MasterIntelligenceResult } from '../../types';
import { overviewCharts, rankKpis, relationshipGraph, topInsights } from './overviewData';

const GRADE_WORD: Record<string, string> = { A: 'excellent', B: 'good', C: 'fair', D: 'poor', F: 'failing' };

/** The data-quality score as a ring: the ring is the score, the number in it is the same score. */
export const QualityRing: React.FC<{ result: MasterIntelligenceResult }> = ({ result }) => {
  const quality = result.quality_report;
  const score = quality?.overall_score;
  if (!quality || score === undefined) return <p className="text-sm text-fg-muted">No quality report for this dataset.</p>;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(100, score)) / 100;
  return (
    <div className="flex items-center gap-5" data-testid="quality-ring">
      <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" role="img" aria-label={`Data quality score ${score.toFixed(0)} out of 100`}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--pp-border)" strokeWidth="9" />
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--pp-primary)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${circumference * filled} ${circumference}`} />
      </svg>
      <div className="min-w-0 space-y-1 text-sm">
        <p className="flex items-baseline gap-1.5">
          <VerifiedNumber value={score} unit="percent" decimals={0} size="lg" status="derived" label="Data quality score" />
          <span className="text-xs text-fg-muted">
            grade {quality.grade} ({GRADE_WORD[quality.grade] ?? 'graded'})
          </span>
        </p>
        <p className="text-xs text-fg-muted">
          <VerifiedNumber value={quality.total_issues_count} unit="count" size="sm" animate={false} status="derived" label="Issues found" /> issues found
          {result.preparation_report && (
            <>
              ,{' '}
              <VerifiedNumber value={result.preparation_report.rows_removed} unit="count" size="sm" animate={false} status="derived" label="Rows removed" /> rows removed
            </>
          )}
        </p>
      </div>
    </div>
  );
};

/** Columns in the relationships on a circle, joined by the links PowerPilot found. A map to look at, not a layout that means anything. */
export const MiniRelationshipGraph: React.FC<{ result: MasterIntelligenceResult }> = ({ result }) => {
  const { nodes, edges, hidden } = relationshipGraph(result.relationship_report);
  if (nodes.length === 0) return <p className="text-sm text-fg-muted">No links between columns were found.</p>;
  const at = (name: string) => nodes.find((n) => n.name === name)!;
  return (
    <figure data-testid="relationship-graph">
      <svg viewBox="0 0 100 100" className="mx-auto h-48 w-full max-w-xs" role="img" aria-label={`${nodes.length} columns joined by ${edges.length} links`}>
        {edges.map((edge, i) => (
          <line key={i} x1={at(edge.from).x} y1={at(edge.from).y} x2={at(edge.to).x} y2={at(edge.to).y} stroke={edge.type === 'CORRELATION_LINK' ? 'var(--pp-derived)' : 'var(--pp-primary)'} strokeWidth={0.7} strokeDasharray={edge.type === 'CORRELATION_LINK' ? '2 1.5' : undefined} />
        ))}
        {nodes.map((n) => (
          <g key={n.name}>
            <circle cx={n.x} cy={n.y} r={2.2} fill="var(--pp-card)" stroke="var(--pp-primary)" strokeWidth={0.9} />
            <text x={n.x} y={n.y + (n.y < 50 ? -4 : 6.5)} textAnchor="middle" fontSize={4} fill="var(--pp-fg-2)">
              {n.name.length > 14 ? `${n.name.slice(0, 13)}…` : n.name}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="mt-1 text-center text-[11px] text-fg-muted">
        <VerifiedNumber value={edges.length} unit="count" size="sm" animate={false} status="derived" label="Links" /> links between{' '}
        <VerifiedNumber value={nodes.length} unit="count" size="sm" animate={false} status="derived" label="Columns drawn" /> columns
        {hidden > 0 && (
          <>
            {' '}
            (<VerifiedNumber value={hidden} unit="count" size="sm" animate={false} status="derived" label="Columns not drawn" /> more not drawn)
          </>
        )}
        . Solid: structure. Dashed: columns that move together.
      </figcaption>
    </figure>
  );
};

const Tile: React.FC<{ title: string; icon: React.ReactNode; className?: string; children: React.ReactNode; testId?: string }> = ({ title, icon, className, children, testId }) => (
  <Card className={`space-y-3 p-5 ${className ?? ''}`} data-testid={testId}>
    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-fg-muted">
      <span className="text-primary" aria-hidden="true">
        {icon}
      </span>
      {title}
    </h3>
    {children}
  </Card>
);

/**
 * The first screen of the workspace: the KPIs worth reading first, how clean the data is, what was found (and how much was thrown away as noise), how
 * the columns relate, what to do about it, and two real charts. Everything is the report's own content, laid out; the other tabs hold the detail.
 */
export const OverviewView: React.FC<{ result: MasterIntelligenceResult; onOpenTab: (id: string) => void }> = ({ result, onOpenTab }) => {
  const openExplain = useExplainStore((s) => s.open);
  const datasetId = useAnalysisStore((s) => s.datasetId);
  const datasetName = useAnalysisStore((s) => s.currentDatasetName);
  const kpis = rankKpis(result.kpi_report).slice(0, 4);
  const insights = topInsights(result.insight_report?.insights, 5);
  const decisions = result.decision_report?.primary_decisions ?? [];
  const charts = overviewCharts(result.dashboard_report);
  const noise = result.insight_report?.rejected_as_noise;
  const tests = result.insight_report?.tests_run;

  return (
    <div className="space-y-4" data-testid="overview">
      <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="overview-kpis">
        {kpis.length === 0 && (
          <div className="col-span-full">
            <EmptyState title="No KPI could be verified" description="PowerPilot only shows a KPI after recomputing it on your data. None of the candidates passed." />
          </div>
        )}
        {kpis.map((kpi) => (
          <Card key={kpi.name} className="flex flex-col justify-between space-y-3 p-5" data-testid="overview-kpi">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-fg-muted">{kpi.name}</p>
              <div className="mt-1">
                <KpiValue kpi={kpi} size="xl" />
              </div>
              {kpi.question && <p className="mt-1 text-xs text-fg-muted">{kpi.question}</p>}
            </div>
            <button type="button" onClick={() => openExplain(kpi.name)} className="inline-flex cursor-pointer items-center gap-1.5 self-start text-xs font-semibold text-primary hover:underline">
              <MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden="true" />
              How was this worked out?
            </button>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
        <Tile title="Data quality" icon={<FlaskConical className="h-4 w-4" />} className="lg:col-span-2">
          <QualityRing result={result} />
          <button type="button" onClick={() => onOpenTab('quality')} className="cursor-pointer text-xs font-semibold text-primary hover:underline">
            See the quality audit
          </button>
        </Tile>

        <Tile title="What we found" icon={<Lightbulb className="h-4 w-4" />} className="lg:col-span-4" testId="overview-insights">
          {insights.length === 0 ? (
            <p className="text-sm text-fg-muted">No finding survived the checks, so none is shown.</p>
          ) : (
            <ul className="space-y-2">
              {insights.map((insight) => (
                <li key={insight.title} className="flex items-start gap-3 text-sm">
                  <Badge variant={insight.severity === 'CRITICAL' || insight.severity === 'HIGH' ? 'warning' : 'derived'} showDot={false}>
                    {insight.severity}
                  </Badge>
                  <span>
                    <span className="font-semibold text-fg">{insight.title}</span>
                    <span className="block text-xs text-fg-muted">{insight.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {noise !== undefined && (
            <p className="flex flex-wrap items-baseline gap-x-1 border-t border-border pt-2 text-xs text-fg-muted" data-testid="overview-noise">
              <VerifiedNumber value={noise} unit="count" size="sm" animate={false} status="derived" label="Findings rejected as noise" />
              <span>findings rejected as noise</span>
              {tests !== undefined && (
                <>
                  <span>(of</span>
                  <VerifiedNumber value={tests} unit="count" size="sm" animate={false} status="derived" label="Relationships tested" />
                  <span>tested).</span>
                </>
              )}
              <button type="button" onClick={() => onOpenTab('insights')} className="ml-2 cursor-pointer font-semibold text-primary hover:underline">
                All insights
              </button>
            </p>
          )}
        </Tile>

        <Tile title="How columns relate" icon={<Network className="h-4 w-4" />} className="lg:col-span-3">
          <MiniRelationshipGraph result={result} />
        </Tile>

        <Tile title="What to do" icon={<Target className="h-4 w-4" />} className="lg:col-span-3" testId="overview-decisions">
          {decisions.length === 0 ? (
            <p className="text-sm text-fg-muted">Nothing in this data moved enough, or was concentrated enough, to call for a decision.</p>
          ) : (
            <ul className="space-y-2">
              {decisions.slice(0, 3).map((decision) => (
                <li key={decision.action_title} className="text-sm">
                  <span className="font-semibold text-fg">{decision.action_title}</span>
                  <span className="ml-2 text-[11px] uppercase tracking-wider text-fg-muted">{decision.urgency.replace('_', ' ').toLowerCase()}</span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => onOpenTab('decision')} className="cursor-pointer text-xs font-semibold text-primary hover:underline">
            All decisions
          </button>
        </Tile>
      </div>

      {datasetId && (
        <Tile title="Your data" icon={<Database className="h-4 w-4" />} testId="overview-your-data">
          <YourDataCard datasetId={datasetId} datasetName={datasetName} report={result.preparation_report} />
        </Tile>
      )}

      {charts.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" data-testid="overview-charts">
          {charts.map((widget) => (
            <DynamicChartRenderer key={widget.widget_id} widget={widget} />
          ))}
        </div>
      )}
    </div>
  );
};
