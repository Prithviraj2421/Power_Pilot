import { SITE_STATS } from './siteStats';

export interface PipelineStageInfo {
  id: number;
  /** The pipeline's own name for the stage (read from backend/app/pipeline/intelligence_pipeline.py). */
  label: string;
  /** One plain sentence on what it does; no numbers. */
  does: string;
}

const DOES: Record<number, string> = {
  1: 'Finds and fixes quality problems, and says what it changed.',
  2: 'Works out what each column physically is: number, date, text.',
  3: 'Reads what columns mean (revenue, customer, date) from their names, not their values.',
  4: 'Names the kind of business, or says unknown when unsure.',
  5: 'Builds each KPI as a formula, recomputes it on your data, and drops what it cannot prove.',
  6: 'Sorts columns into measures and dimensions.',
  7: 'Finds trends, links and outliers, and keeps only what survives a false-discovery check.',
  8: 'Ranks the findings and writes the summary from them.',
  9: 'Finds keys, hierarchies and links between columns.',
  10: 'Chooses tabs and charts from the verified KPIs.',
  11: 'Proposes actions only from numbers computed on your data.',
  12: 'Assembles the model, the insights and the exports.',
};

export const PIPELINE_STAGES: readonly PipelineStageInfo[] = SITE_STATS.stages.map((s) => ({ ...s, does: DOES[s.id] ?? '' }));

/** The stage where KPIs are verified: particles the gate refuses drop out here. */
export const GATE_STAGE_INDEX = Math.max(
  0,
  PIPELINE_STAGES.findIndex((s) => s.label === 'KPI Engine')
);
