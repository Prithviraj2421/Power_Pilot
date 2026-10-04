import { DatasetProfile } from './dataset';
import { DetectedEntity } from './entity';
import { BusinessProfile } from './business';
import { DataIntelligenceReport } from './intelligence';
import { InsightReport } from './insight';
import { RelationshipReport } from './relationship';
import { KPIReport } from './kpi';
import { DashboardRecommendationReport } from './dashboard';
import { DecisionReport } from './decision';
import { DatasetQualityReport, DataPreparationReport } from './quality';

export interface ConfirmOption {
  value: string;
  label: string;
  score: number | null;
}

/** A short question about something PowerPilot is unsure of ("Is `Amt` revenue or cost?"). */
export interface ConfirmQuestion {
  kind: 'column' | 'domain';
  column: string | null;
  prompt: string;
  /** What PowerPilot will use if nobody answers. */
  current: string;
  examples: string[];
  options: ConfirmOption[];
}

/** A person's answers, as sent to POST /datasets/:id/confirm. */
export interface ConfirmAnswers {
  column_overrides: Record<string, string>;
  domain_override?: string;
}

export interface MasterIntelligenceResult {
  dataset_profile: DatasetProfile;
  detected_entities: DetectedEntity[];
  quality_report?: DatasetQualityReport;
  preparation_report?: DataPreparationReport;
  business_profile?: BusinessProfile;
  data_intelligence_report?: DataIntelligenceReport;
  insight_report?: InsightReport;
  relationship_report?: RelationshipReport;
  kpi_report?: KPIReport;
  dashboard_report?: DashboardRecommendationReport;
  decision_report?: DecisionReport;
  /** What PowerPilot is unsure about, most consequential first; empty when it is sure. */
  confirmation_questions?: ConfirmQuestion[];
  /** How many things were unsure in all (more than are asked when the list is capped). */
  ambiguous_total?: number;
}
