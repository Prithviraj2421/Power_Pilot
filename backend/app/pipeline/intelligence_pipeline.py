from dataclasses import dataclass, replace
from typing import Any, Literal, Optional

import pandas as pd

from app.common.logger import get_logger, log_execution_time
from app.core.config import get_settings
from app.intelligence.ambiguity import build_questions
from app.intelligence.overrides import apply_column_overrides, apply_domain_override
from app.data_quality.dqpe_facade import DataQualityPreparationEngine
from app.intelligence.business_profiler import BusinessProfiler
from app.intelligence.dashboard_engine import DashboardEngine
from app.intelligence.data_intelligence_engine import DataIntelligenceEngine
from app.intelligence.decision_engine import DecisionEngine
from app.intelligence.domain_classifier import DomainClassifier
from app.intelligence.entity_detector import EntityDetector
from app.intelligence.explain.format import detect_currency
from app.intelligence.insight_engine import InsightEngine
from app.intelligence.kpi.column_resolver import POWERBI_TABLE_KEY
from app.intelligence.kpi_engine import KPIEngine
from app.intelligence.relationship_engine import RelationshipEngine
from app.intelligence.schema.schema_analyzer import SchemaAnalyzer
from app.models.data_quality_models import PreparationConfig
from app.models.master_intelligence_result import MasterIntelligenceResult
from app.pipeline import stage_events as ev

logger = get_logger("PowerPilotPipeline")


@dataclass(slots=True, frozen=True)
class PipelineExecution:
    """One pipeline run: the analysis plus the cleaned frame it was derived from.

    ``MasterIntelligenceResult`` is the serializable analysis that goes to clients.
    The cleaned DataFrame deliberately lives outside it -- it is not JSON data --
    but callers exporting a "cleaned dataset" need the real post-Stage-1 frame
    rather than the raw upload, so it is returned alongside.
    """

    result: MasterIntelligenceResult
    cleaned_dataframe: pd.DataFrame
    # The data as read: parsed, with nothing filled in and no row dropped. KPIs, decision evidence, chart series and the Power BI export are computed on it.
    analysed_dataframe: Optional[pd.DataFrame] = None


class PowerPilotIntelligencePipeline:
    """
    Master Intelligence Pipeline orchestrator running Stage 1 (DQPE) through Stage 12.
    """

    def __init__(self) -> None:
        self.dqpe = DataQualityPreparationEngine()
        self.schema_analyzer = SchemaAnalyzer()
        self.entity_detector = EntityDetector()
        self.domain_classifier = DomainClassifier()
        self.business_profiler = BusinessProfiler()
        self.data_intelligence_engine = DataIntelligenceEngine()
        self.insight_engine = InsightEngine()
        self.relationship_engine = RelationshipEngine()
        self.kpi_engine = KPIEngine()
        self.dashboard_engine = DashboardEngine()
        self.decision_engine = DecisionEngine()

    def run_pipeline(
        self,
        df: pd.DataFrame,
        dataset_name: str = "Dataset.csv",
        prep_config: PreparationConfig = PreparationConfig(),
        *,
        powerbi_table: Optional[str] = None,
        verify_on: Literal["analysed", "cleaned", "source"] = "analysed",
        column_overrides: Optional[dict[str, str]] = None,
        domain_override: Optional[str] = None,
        kpi_fixes: Optional[dict] = None,
    ) -> MasterIntelligenceResult:
        """Run all 12 stages and return the analysis.

        Use :meth:`execute` instead when you also need the cleaned DataFrame.
        """
        return self.execute(
            df,
            dataset_name=dataset_name,
            prep_config=prep_config,
            powerbi_table=powerbi_table,
            verify_on=verify_on,
            column_overrides=column_overrides,
            domain_override=domain_override,
            kpi_fixes=kpi_fixes,
        ).result

    @log_execution_time(logger, "Master Intelligence Pipeline Run")
    def execute(
        self,
        df: pd.DataFrame,
        dataset_name: str = "Dataset.csv",
        prep_config: PreparationConfig = PreparationConfig(),
        *,
        powerbi_table: Optional[str] = None,
        verify_on: Literal["analysed", "cleaned", "source"] = "analysed",
        column_overrides: Optional[dict[str, str]] = None,
        domain_override: Optional[str] = None,
        kpi_fixes: Optional[dict] = None,
        on_stage: Optional[ev.Callback] = None,
        reuse_cleaning: Optional[tuple[Any, ...]] = None,
    ) -> PipelineExecution:
        """Run all 12 stages, returning the analysis and the cleaned DataFrame.

        ``powerbi_table`` names the table of an open Power BI model this data was read from, so KPI
        formulas address it by its real name. ``verify_on`` picks the data KPIs are verified against:
        the analysed frame (an upload: the data as read, nothing filled in or dropped; the exported model is built from it), the cleaned frame, or the frame as given
        (a live model, which holds the raw data and must be compared with itself).

        ``column_overrides`` ({column: semantic type}) and ``domain_override`` are a person's answers to what
        PowerPilot was unsure about; they replace the detected values from Stage 3 on. ``kpi_fixes`` ({kpi key: {role:
        {column, force}}}) are a person's column choices for individual KPIs, applied to the KPI engine's proposals.

        ``on_stage`` receives a ``StageEvent`` when each stage starts and finishes (nothing changes when it is None). ``reuse_cleaning`` is
        ``(quality_report, preparation_report, cleaned_df)`` from an earlier run of the same data: Stage 1 does not depend on a person's answers,
        so a re-run after a confirmation keeps it instead of cleaning the file again (and says so with a ``skipped`` event).
        """
        logger.info(f"Starting pipeline execution for dataset '{dataset_name}' ({len(df)} rows)")
        report = ev.StageReporter(on_stage)

        # Stage 1: Data Quality & Preparation Engine (DQPE)
        if reuse_cleaning is not None:
            quality_report, prep_report, cleaned_df, *rest = reuse_cleaning
            analysed_df = rest[0] if rest and rest[0] is not None else cleaned_df
            report.skipped(1, "Kept from the first run: your answers do not change how the file is cleaned.")
        else:
            report.start(1)
            quality_report = self.dqpe.assess_quality(df, dataset_name=dataset_name)
            analysed_df, cleaned_df, prep_report = self.dqpe.prepare_data_with_analysed(df, config=prep_config, dataset_name=dataset_name)
            report.done(1, *ev.quality_summary(quality_report, prep_report))

        # Stage 2: Schema Analyzer (Receives ONLY Cleaned DataFrame)
        report.start(2)
        dataset_profile = self.schema_analyzer.analyze(cleaned_df, dataset_name=dataset_name)
        if powerbi_table:
            dataset_profile.metadata[POWERBI_TABLE_KEY] = powerbi_table
        # The currency is a fact about the data, found from evidence (a currency word, GST, Indian places) or left None. The UI writes money with it.
        currency = detect_currency([(c.name, c.physical_type) for c in dataset_profile.columns], cleaned_df)
        dataset_profile.metadata["currency"] = currency.code
        dataset_profile.metadata["currency_evidence"] = list(currency.evidence)
        report.done(2, *ev.schema_summary(dataset_profile))

        # Stage 3: Entity Detector
        report.start(3)
        detected_entities = self.entity_detector.detect(dataset_profile, cleaned_df)
        apply_column_overrides(dataset_profile, detected_entities, column_overrides)
        summary, facts, extra = ev.entity_summary(dataset_profile)
        report.done(3, summary, facts, extra)

        # Stage 4: Domain Classifier
        report.start(4)
        self.domain_classifier.classify(dataset_profile)
        apply_domain_override(dataset_profile, domain_override)
        confirmation = build_questions(dataset_profile, max_questions=get_settings().max_confirmation_questions)
        report.done(4, *ev.domain_summary(dataset_profile, confirmation.ambiguous_total))

        # Stage 5: KPI Engine. It runs before the Business Profiler so that every KPI shown
        # anywhere (insights, executive summary, dashboard cards, exports) is one that was
        # compiled to DAX and verified against this cleaned data. Unverified ones are rejected.
        report.start(5)
        kpi_frame = df if verify_on == "source" else cleaned_df if verify_on == "cleaned" else analysed_df
        kpi_report = self.kpi_engine.recommend(
            dataset_profile, entities=detected_entities, df=kpi_frame, kpi_fixes=kpi_fixes, basis=verify_on
        )
        report.done(5, *ev.kpi_summary(kpi_report))

        # Stage 6: Business Profiler. Its KPI lists are replaced with the verified ones.
        report.start(6)
        business_profile = self.business_profiler.profile(dataset_profile, detected_entities)
        business_profile = replace(
            business_profile,
            primary_kpis=kpi_report.primary_kpis,
            secondary_kpis=kpi_report.secondary_kpis,
        )
        report.done(6, *ev.profile_summary(business_profile))

        # Stage 7: Data Intelligence Engine
        report.start(7)
        data_intelligence_report = self.data_intelligence_engine.analyze(cleaned_df, dataset_profile)
        report.done(7, *ev.intelligence_summary(data_intelligence_report))

        # Stage 8: Insight Engine
        report.start(8)
        insight_report = self.insight_engine.generate(
            dataset_profile=dataset_profile,
            business_profile=business_profile,
            intelligence_report=data_intelligence_report,
            df=cleaned_df,
        )
        report.done(8, *ev.insight_summary(insight_report))

        # Stage 9: Relationship Engine
        report.start(9)
        relationship_report = self.relationship_engine.analyze(dataset_profile, cleaned_df)
        report.done(9, *ev.relationship_summary(relationship_report))

        # Stage 10: Dashboard Recommendation Engine
        report.start(10)
        dashboard_report = self.dashboard_engine.recommend(
            dataset_profile=dataset_profile,
            business_profile=business_profile,
            kpi_report=kpi_report,
            insight_report=insight_report,
        )
        report.done(10, *ev.dashboard_summary(dashboard_report))

        # Stage 11: Strategic Decision Engine
        report.start(11)
        decision_report = self.decision_engine.decide(
            dataset_profile=dataset_profile,
            business_profile=business_profile,
            intelligence_report=data_intelligence_report,
            insight_report=insight_report,
            relationship_report=relationship_report,
            kpi_report=kpi_report,
            dashboard_report=dashboard_report,
            df=analysed_df if verify_on != "cleaned" else cleaned_df,
        )

        report.done(11, *ev.decision_summary(decision_report))
        report.start(12)
        logger.info(f"Successfully completed master pipeline execution for '{dataset_name}'")

        result = MasterIntelligenceResult(
            dataset_profile=dataset_profile,
            detected_entities=detected_entities,
            quality_report=quality_report,
            preparation_report=prep_report,
            business_profile=business_profile,
            data_intelligence_report=data_intelligence_report,
            insight_report=insight_report,
            relationship_report=relationship_report,
            kpi_report=kpi_report,
            dashboard_report=dashboard_report,
            decision_report=decision_report,
            confirmation_questions=[q.to_dict() for q in confirmation.questions],
            ambiguous_total=confirmation.ambiguous_total,
        )

        report.done(12, "The analysis is ready.")
        return PipelineExecution(result=result, cleaned_dataframe=cleaned_df, analysed_dataframe=analysed_df)
