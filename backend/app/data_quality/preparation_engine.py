import pandas as pd

from app.data_quality.plugins.cleaners.category_cleaner import CategoryCleaner
from app.data_quality.plugins.cleaners.date_cleaner import DateCleaner
from app.data_quality.plugins.cleaners.duplicate_cleaner import DuplicateCleaner
from app.data_quality.plugins.cleaners.missing_cleaner import MissingValueCleaner
from app.data_quality.plugins.cleaners.numeric_cleaner import NumericCleaner
from app.models.data_quality_models import (
    AuditTrailEntry,
    DataPreparationReport,
    PreparationConfig,
)


class DataPreparationEngine:
    """
    Phase 2 Orchestrator executing data cleaning, standardization, and audit trail generation.
    """

    def prepare(
        self, df: pd.DataFrame, config: PreparationConfig = PreparationConfig(), dataset_name: str = "Dataset.csv"
    ) -> tuple[pd.DataFrame, DataPreparationReport]:
        _, cleaned_df, report = self.prepare_with_analysed(df, config, dataset_name)
        return cleaned_df, report

    def prepare_with_analysed(
        self, df: pd.DataFrame, config: PreparationConfig = PreparationConfig(), dataset_name: str = "Dataset.csv"
    ) -> tuple[pd.DataFrame, pd.DataFrame, DataPreparationReport]:
        """``(analysed, cleaned, report)``.

        ``analysed`` is the data as read: numbers, dates and categories parsed (steps 1-3), and nothing else. Nothing is filled in and no row is dropped, so a
        total over it is a computation on the person's own values. ``cleaned`` also fills blanks and removes duplicate rows (steps 4-5), which suits
        statistics but not a total.
        """
        original_rows = len(df)
        cleaned_df = df.copy()
        all_audit: list[AuditTrailEntry] = []
        summary_notes: list[str] = []

        # 1. Parse Numeric & Currency Strings
        if config.parse_numeric_strings:
            cleaned_df, audit = NumericCleaner().clean(cleaned_df)
            all_audit.extend(audit)

        # 2. Normalize Categories & Casing
        if config.normalize_categories:
            cleaned_df, audit = CategoryCleaner().clean(cleaned_df)
            all_audit.extend(audit)

        # 3. Standardize Dates
        if config.convert_dates:
            cleaned_df, audit = DateCleaner().clean(cleaned_df)
            all_audit.extend(audit)

        analysed_df = cleaned_df.copy()  # everything above is a change of format, not of what a value is

        # 4. Handle Missing Values
        cleaned_df, audit = MissingValueCleaner().clean(cleaned_df, config.imputation_strategy)
        all_audit.extend(audit)

        # 5. Remove Duplicates
        cleaned_df, audit = DuplicateCleaner().clean(cleaned_df, config.duplicate_strategy)
        all_audit.extend(audit)

        cleaned_rows = len(cleaned_df)
        rows_removed = original_rows - cleaned_rows

        summary_notes.append(f"Original dataset rows: {original_rows}")
        summary_notes.append(f"Cleaned dataset rows: {cleaned_rows} (removed {rows_removed} duplicate/invalid rows)")
        summary_notes.append(f"Total automated preparation actions executed: {len(all_audit)}")
        filled = sum(e.rows_affected for e in all_audit if e.action_type.startswith("IMPUTE_MISSING"))
        summary_notes.append(
            f"Totals, charts and the Power BI export use your data as read: {filled} blank cell(s) were not filled in and {rows_removed} duplicate row(s) "
            "were kept. The cleaned version (filled and de-duplicated) is used for statistics and is a separate download."
        )

        report = DataPreparationReport(
            dataset_name=dataset_name,
            original_rows=original_rows,
            cleaned_rows=cleaned_rows,
            rows_removed=rows_removed,
            total_actions_count=len(all_audit),
            audit_trail=tuple(all_audit),
            summary_notes=tuple(summary_notes),
        )

        return analysed_df, cleaned_df, report
