import React from 'react';
import { SITE_STATS, statById } from '../../data/siteStats';
import { PIPELINE_STAGES, GATE_STAGE_INDEX } from '../../data/pipelineStages';
import { SiteStatNumber } from './SiteStatNumber';
import { StageList } from './StageList';
import { PowerBIPanel } from './PowerBIPanel';
import { VerifiedNumber } from '../../components/ui/VerifiedNumber';

/** A text panel over the scene. `data-scene` tells the 3D scene which scene this is; nothing else depends on it. */
const Scene: React.FC<{ scene: number; id?: string; kicker: string; title: string; children: React.ReactNode }> = ({ scene, id, kicker, title, children }) => (
  <section id={id} data-scene={scene} className="group/scene min-h-[80vh] flex items-center py-16 scroll-mt-20">
    <div className="w-full max-w-7xl mx-auto px-6">
      <div className="rounded-3xl border border-border bg-card/95 p-6 sm:p-8 lg:max-w-[min(44rem,50%)] transition-colors group-data-[active]/scene:border-primary/50">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">{kicker}</p>
        <h2 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-fg">{title}</h2>
        <div className="mt-5 space-y-5 text-fg-2 leading-relaxed">{children}</div>
      </div>
    </div>
  </section>
);

export const ProofScenes: React.FC = () => {
  const nonsense = statById('nonsense-measures');
  return (
    <>
      <Scene scene={1} kicker="The problem" title="A spreadsheet arrives. Most tools add up everything.">
        <p className="text-lg">
          Add up a price, a rate or an ID and you get a number that looks like a result and means nothing. Measured on {SITE_STATS.datasets} public datasets, a tool that
          adds up whatever is numeric produces nonsense in
        </p>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <VerifiedNumber value={nonsense.compare} unit="percent" trim size="xl" status="derived" label="Share of nonsense measures without the gate" provenance={{ question: 'How many measures are nonsense without the gate?', notes: [nonsense.scope] }} />
          <span className="text-sm text-fg-muted">of its measures.</span>
        </div>
        <p className="text-xs text-fg-muted">{nonsense.scope}</p>
      </Scene>

      <Scene scene={2} id="pipeline" kicker="The pipeline" title={`${PIPELINE_STAGES.length} stages, in this order.`}>
        <p>These are the pipeline&apos;s own stages. Each one only sees what the one before it kept.</p>
        <StageList />
      </Scene>

      <Scene scene={3} kicker="The proof" title="Every KPI is recomputed before you see it.">
        <p>
          A formula is only believed after PowerPilot recomputes it on your data and an independent evaluator agrees. What cannot be proven is left out, and the reason is
          shown. The gate is stage {GATE_STAGE_INDEX + 1}, {PIPELINE_STAGES[GATE_STAGE_INDEX].label}.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" data-testid="stats-strip">
          {SITE_STATS.stats.map((stat) => (
            <div key={stat.id} className="rounded-2xl border border-border bg-surface p-4">
              <SiteStatNumber stat={stat} />
              <p className="mt-1 text-sm text-fg">{stat.label}</p>
              <p className="mt-1 text-xs text-fg-muted">{stat.scope}</p>
            </div>
          ))}
        </div>
      </Scene>

      <Scene scene={4} id="power-bi" kicker="Straight into Power BI" title="Add the proven measures to your own model.">
        <p>PowerPilot runs inside Power BI Desktop as an External Tool. It adds measures; it never edits or removes anything you have.</p>
        <PowerBIPanel />
      </Scene>

      <div data-scenes-end />
    </>
  );
};

/** The weak numbers, shown as plainly as the strong ones. */
export const KnownLimits: React.FC = () => (
  <section className="max-w-5xl mx-auto px-6 py-16" aria-labelledby="limits-title" data-testid="known-limits">
    <div className="rounded-3xl border border-border bg-card p-6 sm:p-10">
      <h2 id="limits-title" className="text-2xl font-bold text-fg">
        Known limits
      </h2>
      <p className="mt-2 text-sm text-fg-2">The same benchmark, the numbers that are not good yet.</p>
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        {SITE_STATS.limits.map((limit) => (
          <div key={limit.id} className="rounded-2xl border border-border bg-surface p-4">
            <SiteStatNumber stat={limit} size="lg" />
            <p className="mt-1 text-sm text-fg">{limit.label}</p>
            <p className="mt-1 text-xs text-fg-muted">{limit.scope}</p>
          </div>
        ))}
      </div>
      <ul className="mt-6 list-disc pl-5 space-y-1 text-sm text-fg-2">
        {SITE_STATS.caveats.map((caveat) => (
          <li key={caveat}>{caveat}</li>
        ))}
      </ul>
    </div>
  </section>
);
