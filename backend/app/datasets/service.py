"""Dataset service: the single entry point for registering and retrieving analyses.

Before this existed, every endpoint that needed an analysis re-accepted the CSV
upload and re-ran all 12 pipeline stages -- eleven endpoints, eleven redundant
full runs, and nothing survived a browser refresh.

The model here is a two-layer one:

* **Durability** -- the uploaded CSV on disk plus a SQLite metadata row. This is
  the source of truth and it survives restarts.
* **Performance** -- an in-memory LRU/TTL cache of computed analyses. On a miss
  the analysis is transparently recomputed from the stored CSV, so the cache can
  be evicted, expired or lost at any time without costing a dataset.

That split is what makes ``dataset_id`` durable while keeping repeat requests
cheap, and it avoids pickling the deeply nested result graph.
"""

from __future__ import annotations

import copy
import io
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any, Optional

import pandas as pd

from app.intelligence.overrides import OverrideError, validate_overrides
from app.common.logger import get_logger
from app.core.config import Settings, get_settings
from app.datasets.cache import ResultCache
from app.datasets.readers import (
    DatasetReadError,
    DatasetReadResult,
    UnsupportedFormatError,
    is_supported,
    read_dataset,
)
from app.datasets.models import DatasetRecord
from app.datasets.store import DatasetStore, sha256_of
from app.models.master_intelligence_result import MasterIntelligenceResult
from app.pipeline.intelligence_pipeline import PipelineExecution, PowerPilotIntelligencePipeline
from app.pipeline.stage_events import Callback

logger = get_logger("DatasetService")


class DatasetError(Exception):
    """Base class for dataset service failures."""


class DatasetNotFoundError(DatasetError):
    """Raised when a dataset id is unknown or its stored source has gone missing."""


class InvalidDatasetError(DatasetError):
    """Raised when an upload is not a usable CSV dataset."""


@dataclass(slots=True, frozen=True)
class DatasetAnalysis:
    """A dataset's metadata together with its computed analysis."""

    record: DatasetRecord
    result: MasterIntelligenceResult
    cleaned_dataframe: pd.DataFrame
    # The data as read (nothing filled in, no row dropped): the table KPIs, chart series and the Power BI export are computed on.
    analysed_dataframe: Optional[pd.DataFrame] = None

    @property
    def numbers_frame(self) -> pd.DataFrame:
        """The table a displayed number is computed on (the cleaned one for an analysis cached before the analysed table existed)."""
        return self.analysed_dataframe if self.analysed_dataframe is not None else self.cleaned_dataframe

    @property
    def dataset_id(self) -> str:
        return self.record.dataset_id


class DatasetService:
    """Registers datasets and serves their analyses from cache or by recomputation."""

    def __init__(
        self,
        store: DatasetStore,
        pipeline: Optional[PowerPilotIntelligencePipeline] = None,
        cache: Optional[ResultCache[PipelineExecution]] = None,
        settings: Optional[Settings] = None,
    ) -> None:
        # Explicit `is None` checks, not `or`: ResultCache defines __len__, so an
        # empty injected cache is falsy and `cache or default` would silently
        # discard it.
        self._settings = get_settings() if settings is None else settings
        self._store = store
        self._pipeline = PowerPilotIntelligencePipeline() if pipeline is None else pipeline
        # None: not tied to anyone (the process-wide service, tests, the Power BI path). A string: a view that only sees that owner's datasets.
        self._owner: Optional[str] = None
        self._cache = (
            ResultCache[PipelineExecution](
                max_entries=self._settings.result_cache_size,
                ttl_seconds=self._settings.result_cache_ttl_seconds,
            )
            if cache is None
            else cache
        )

    def for_owner(self, owner: str) -> "DatasetService":
        """A view of this service, sharing its store, cache and pipeline, that only sees (and only creates) ``owner``'s datasets.

        Another owner's dataset is reported exactly as if it did not exist, so an id never reveals that it is real.
        """
        view = copy.copy(self)
        view._owner = owner
        return view

    # -- validation ---------------------------------------------------------

    def parse_csv(self, payload: bytes, filename: str) -> pd.DataFrame:
        """Validate and parse uploaded bytes into a DataFrame."""
        return self.read_source_csv(payload, filename).dataframe

    def read_source_csv(
        self, payload: bytes, filename: str, sheet: Optional[str] = None
    ) -> DatasetReadResult:
        """Validate and parse uploaded bytes, keeping how they were read.

        Accepts every format in ``SUPPORTED_EXTENSIONS`` -- CSV/TSV/TXT, Excel
        workbooks and JSON -- because everything downstream operates on a DataFrame
        and never cared about the source format.

        Raises ``InvalidDatasetError`` with a client-safe message on any problem.
        """
        if not is_supported(filename):
            try:
                read_dataset(b"", filename)
            except UnsupportedFormatError as exc:
                raise InvalidDatasetError(str(exc)) from exc

        if not payload:
            raise InvalidDatasetError(
                "The uploaded file is empty. Please upload a non-empty CSV dataset."
            )

        limit = self._settings.max_upload_bytes
        if len(payload) > limit:
            raise InvalidDatasetError(
                f"File size exceeds maximum limit of {self._settings.max_upload_mb}MB."
            )

        # Encoding and delimiter are detected rather than assumed. Excel on Windows
        # writes cp1252, "CSV UTF-8" adds a BOM, and a European locale separates
        # with semicolons -- all of which a plain read_csv rejects outright.
        try:
            parsed = read_dataset(payload, filename, sheet=sheet)
        except (UnsupportedFormatError, DatasetReadError) as exc:
            raise InvalidDatasetError(str(exc)) from exc

        if parsed.dataframe.empty or len(parsed.dataframe.columns) == 0:
            raise InvalidDatasetError(
                "The file must contain at least one column with valid data rows."
            )

        return parsed

    # -- registration -------------------------------------------------------

    def register(
        self,
        payload: bytes,
        filename: str,
        *,
        reuse_identical: bool = True,
        on_stage: Optional[Callback] = None,
        parsed: Optional[DatasetReadResult] = None,
    ) -> DatasetAnalysis:
        """Validate, analyze and durably register an uploaded CSV.

        When ``reuse_identical`` is set and byte-identical content is already
        registered, the existing dataset is returned instead of paying for a
        duplicate pipeline run and a second copy on disk.

        ``on_stage`` receives the pipeline's progress events. ``parsed`` is the result of an earlier
        ``read_source_csv`` of the same bytes (the streaming endpoint validates before it starts streaming).
        """
        parsed = parsed if parsed is not None else self.read_source_csv(payload, filename)
        df = parsed.dataframe

        if reuse_identical:
            existing = self._store.find_by_content_hash(sha256_of(payload), owner=self._owner)
            if existing is not None:
                logger.info(
                    f"Upload '{filename}' matches existing dataset {existing.dataset_id} "
                    "by content hash; reusing it"
                )
                return self.get_analysis(existing.dataset_id)

        execution = self._pipeline.execute(df, dataset_name=filename, on_stage=on_stage)
        result = execution.result
        profile = result.dataset_profile
        quality = result.quality_report

        record = self._store.insert(
            filename=filename,
            payload=payload,
            original_rows=len(df),
            total_rows=profile.total_rows,
            total_columns=profile.total_columns,
            detected_domain=profile.detected_domain.value,
            domain_confidence=float(profile.domain_confidence),
            quality_grade=quality.grade.value if quality else "N/A",
            quality_score=float(quality.overall_score) if quality else 0.0,
            quality_issues_count=int(quality.total_issues_count) if quality else 0,
            source_encoding=parsed.encoding,
            source_delimiter=parsed.delimiter,
            source_file_format=parsed.file_format,
            source_sheet=parsed.sheet_name,
            owner=self._owner or "",
        )

        self._cache.put(record.dataset_id, execution)
        self._tidy(record.owner)

        return DatasetAnalysis(
            record=record,
            result=result,
            cleaned_dataframe=execution.cleaned_dataframe,
            analysed_dataframe=execution.analysed_dataframe,
        )

    def register_dataframe(
        self,
        df: pd.DataFrame,
        name: str,
        *,
        powerbi_table: str,
        verify_on: str = "source",
        reuse_identical: bool = True,
    ) -> DatasetAnalysis:
        """Analyze and register a DataFrame read from a table of an open Power BI model.

        The pipeline runs on ``df`` exactly as given, not on a CSV re-parse of it, so what is analysed
        is what the model holds. A CSV copy is still stored: it is what makes the registration durable
        and recomputable after a cache miss, like any upload. That copy lives in the local data
        directory; ``delete`` removes it.

        ``name`` is a display name (it gains ``.csv`` so a later recompute can parse the stored copy);
        ``powerbi_table`` is the table's real name, which KPI formulas must use.
        """
        if df.empty or len(df.columns) == 0:
            raise InvalidDatasetError("The table has no rows to analyse.")

        filename = name if is_supported(name) else f"{name}.csv"
        payload = df.to_csv(index=False).encode("utf-8")

        if reuse_identical:
            existing = self._store.find_by_content_hash(sha256_of(payload), powerbi_table, owner=self._owner)
            if existing is not None:
                logger.info(f"Table '{powerbi_table}' matches dataset {existing.dataset_id}; reusing it")
                return self.get_analysis(existing.dataset_id)

        execution = self._pipeline.execute(
            df, dataset_name=filename, powerbi_table=powerbi_table, verify_on=verify_on
        )
        profile = execution.result.dataset_profile
        quality = execution.result.quality_report

        record = self._store.insert(
            filename=filename,
            payload=payload,
            original_rows=len(df),
            total_rows=profile.total_rows,
            total_columns=profile.total_columns,
            detected_domain=profile.detected_domain.value,
            domain_confidence=float(profile.domain_confidence),
            quality_grade=quality.grade.value if quality else "N/A",
            quality_score=float(quality.overall_score) if quality else 0.0,
            quality_issues_count=int(quality.total_issues_count) if quality else 0,
            powerbi_table=powerbi_table,
            verify_on=verify_on,
            owner=self._owner or "",
        )

        self._cache.put(record.dataset_id, execution)
        self._tidy(record.owner)

        return DatasetAnalysis(
            record=record,
            result=execution.result,
            cleaned_dataframe=execution.cleaned_dataframe,
            analysed_dataframe=execution.analysed_dataframe,
        )

    # -- retrieval ----------------------------------------------------------

    def get_record(self, dataset_id: str) -> DatasetRecord:
        record = self._store.get(dataset_id)
        if record is None or (self._owner is not None and record.owner != self._owner):
            raise DatasetNotFoundError(f"No dataset registered with id '{dataset_id}'.")
        return record

    def get_analysis(self, dataset_id: str) -> DatasetAnalysis:
        """Return a dataset's analysis, recomputing it if it is not cached."""
        record = self.get_record(dataset_id)

        execution = self._cache.get(dataset_id)
        if execution is None:
            execution = self._recompute(record)
            self._cache.put(dataset_id, execution)

        self._store.touch(dataset_id)
        return DatasetAnalysis(
            record=record,
            result=execution.result,
            cleaned_dataframe=execution.cleaned_dataframe,
            analysed_dataframe=execution.analysed_dataframe,
        )

    def _recompute(
        self,
        record: DatasetRecord,
        *,
        on_stage: Optional[Callback] = None,
        reuse_cleaning: Optional[tuple[Any, ...]] = None,
    ) -> PipelineExecution:
        """Re-run the pipeline from the stored CSV after a cache miss (or a confirmation)."""
        payload = self._store.read_source(record.dataset_id)
        if payload is None:
            raise DatasetNotFoundError(
                f"Dataset '{record.dataset_id}' is registered but its stored source file "
                "is missing. Please re-upload the dataset."
            )

        logger.info(
            f"Cache miss for dataset {record.dataset_id}; recomputing analysis "
            f"from stored source '{record.filename}'"
        )
        df = self.parse_csv(payload, record.filename)
        return self._pipeline.execute(
            df,
            dataset_name=record.filename,
            powerbi_table=record.powerbi_table,
            # uploads are verified on the analysed table; "cleaned" is what older records were stamped with by default
            verify_on="source" if record.verify_on == "source" else "analysed",
            column_overrides=record.column_overrides,
            domain_override=record.domain_override,
            kpi_fixes=record.kpi_fixes,
            on_stage=on_stage,
            reuse_cleaning=reuse_cleaning,
        )

    def confirm(
        self,
        dataset_id: str,
        column_overrides: Optional[dict[str, str]] = None,
        domain_override: Optional[str] = None,
        *,
        on_stage: Optional[Callback] = None,
        keep_cleaning: bool = False,
    ) -> DatasetAnalysis:
        """Apply a person's answers about what columns (and the dataset) are, and re-run the analysis with them.

        ``keep_cleaning`` re-uses the first run's Stage 1 (data quality and cleaning), which a person's answers cannot change; ``on_stage`` reports
        progress. Both are for the streaming endpoint; the plain call re-runs everything as before.

        Answers are merged into any given earlier (a new answer for the same column replaces the old one), stored in the
        registry so they survive a restart, and the cached analysis is dropped so nothing computed without them is served.
        """
        analysis = self.get_analysis(dataset_id)
        names = [c.name for c in analysis.result.dataset_profile.columns]
        try:
            columns, domain = validate_overrides(names, column_overrides, domain_override)
        except OverrideError as exc:
            raise InvalidDatasetError(str(exc)) from exc
        if not columns and domain is None:
            raise InvalidDatasetError("Nothing to confirm: give column_overrides or domain_override.")

        record = analysis.record
        merged_columns = {**record.column_overrides, **columns}
        merged_domain = domain if domain is not None else record.domain_override
        self._store.set_overrides(dataset_id, merged_columns, merged_domain)
        self._cache.invalidate(dataset_id)
        if on_stage is None and not keep_cleaning:
            return self.get_analysis(dataset_id)

        reuse = (analysis.result.quality_report, analysis.result.preparation_report, analysis.cleaned_dataframe, analysis.analysed_dataframe) if keep_cleaning else None
        updated = self.get_record(dataset_id)
        execution = self._recompute(updated, on_stage=on_stage, reuse_cleaning=reuse)
        self._cache.put(dataset_id, execution)
        self._store.touch(dataset_id)
        return DatasetAnalysis(record=updated, result=execution.result, cleaned_dataframe=execution.cleaned_dataframe, analysed_dataframe=execution.analysed_dataframe)

    def set_feedback(self, dataset_id: str, feedback: dict) -> DatasetAnalysis:
        """Store what a person said about KPIs and re-run the analysis with it (the cached one is dropped)."""
        self.get_record(dataset_id)
        self._store.set_feedback(dataset_id, feedback)
        self._cache.invalidate(dataset_id)
        return self.get_analysis(dataset_id)

    def record_spot_check(self, dataset_id: str, kpi_key: str, entry: dict) -> None:
        """Remember an answer to a spot-check. It changes no number, so the cached analysis stays."""
        record = self.get_record(dataset_id)
        feedback = record.feedback
        feedback["spot_checks"][kpi_key] = entry
        self._store.set_feedback(dataset_id, feedback)

    def kpi_frame(self, analysis: DatasetAnalysis) -> pd.DataFrame:
        """The frame the analysis verified its KPIs against: the data as read for a live model, else the analysed table (parsed, nothing filled or dropped)."""
        if analysis.record.verify_on == "source":
            return self.get_source_dataframe(analysis.dataset_id)
        return analysis.numbers_frame

    def get_source_dataframe(self, dataset_id: str) -> pd.DataFrame:
        """The original uploaded data, exactly as submitted, before any cleaning."""
        record = self.get_record(dataset_id)
        payload = self._store.read_source(dataset_id)
        if payload is None:
            raise DatasetNotFoundError(
                f"Dataset '{dataset_id}' is registered but its stored source file is missing."
            )
        return self.parse_csv(payload, record.filename)

    # -- management ---------------------------------------------------------

    def list_datasets(self, limit: int = 50, offset: int = 0) -> list[DatasetRecord]:
        return self._store.list_recent(limit=limit, offset=offset, owner=self._owner)

    def count_datasets(self) -> int:
        return self._store.count(owner=self._owner)

    def delete(self, dataset_id: str) -> None:
        self.get_record(dataset_id)  # not found for anyone else's dataset, before anything is touched
        self._cache.invalidate(dataset_id)
        if not self._store.delete(dataset_id):
            raise DatasetNotFoundError(f"No dataset registered with id '{dataset_id}'.")

    def _tidy(self, owner: str) -> None:
        """After an upload: keep the registry within its limits (the owner's cap, the global cap, and datasets nobody opened for a long time)."""
        removed = self._store.prune_owner(owner, self._settings.max_datasets_per_owner)
        removed += self._store.prune(self._settings.max_stored_datasets)
        removed += self.purge_unused()
        for dataset_id in removed:
            self._cache.invalidate(dataset_id)

    def purge_unused(self) -> list[str]:
        """Remove datasets not opened for ``retention_days`` days. Does nothing when that is 0 (the default)."""
        days = self._settings.retention_days
        if days <= 0:
            return []
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="seconds")
        removed = self._store.delete_unused_since(cutoff)
        for dataset_id in removed:
            self._cache.invalidate(dataset_id)
        return removed

    def cache_stats(self) -> dict[str, object]:
        return self._cache.describe()

    def is_cached(self, dataset_id: str) -> bool:
        return dataset_id in self._cache


@lru_cache(maxsize=1)
def get_dataset_service() -> DatasetService:
    """Process-wide dataset service singleton, wired from application settings."""
    settings = get_settings()
    store = DatasetStore(
        db_path=settings.registry_db_path,
        datasets_dir=settings.datasets_path,
    )
    return DatasetService(store=store, settings=settings)
