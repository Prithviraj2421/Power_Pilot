from __future__ import annotations

from dataclasses import replace
from typing import Any, Mapping, Optional

import pandas as pd

from app.common.enums import DatasetDomain, Priority
from app.common.logger import get_logger
from app.core.config import get_settings
from app.intelligence.kpi.additivity import AdditivityInfo, classify_columns, is_calendar_date
from app.intelligence.kpi.base_kpi_plugin import BaseKPIPlugin
from app.intelligence.kpi.baseline import period_baseline
from app.intelligence.kpi.candidate import KPICandidate
from app.intelligence.kpi.column_resolver import ColumnResolver, table_for
from app.intelligence.kpi.dax_executor import DaxExecutor, disagreement
from app.intelligence.kpi.ir import Expr, Op, columns_of
from app.intelligence.kpi.keys import kpi_key
from app.intelligence.kpi.plugins import KPI_RECOMMENDATION_REGISTRY, FallbackKPIPlugin
from app.intelligence.kpi.reasons import Reason, reason
from app.intelligence.kpi.trace import Gate, KPITrace, account_rows
from app.intelligence.kpi.transform import measures_of, substitute_column
from app.intelligence.kpi.usefulness import assess
from app.intelligence.kpi.value_kind import value_kind
from app.intelligence.kpi.verification import basis_text as _basis_text, verify
from app.models.business_profile import BusinessProfile
from app.models.data_intelligence_models import DataIntelligenceReport
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity
from app.models.kpi_recommendation import KPIRecommendation
from app.models.kpi_report import KPIReport
from app.models.relationship_models import RelationshipReport

logger = get_logger("KPIEngine")

_NO_BASELINE = "No baseline: needs a date column spanning at least two months"
_PRIORITY_BONUS = {Priority.CRITICAL: 1.0, Priority.HIGH: 0.66, Priority.MEDIUM: 0.33, Priority.LOW: 0.0}
_PRIORITY_WEIGHT = 0.1
_PRIO_ORDER = {Priority.CRITICAL: 0, Priority.HIGH: 1, Priority.MEDIUM: 2, Priority.LOW: 3}

# {kpi key: {role: {"column": str, "force": bool, "why": str}}}: a person's choice of column for a KPI's role
KPIFixes = Mapping[str, Mapping[str, Mapping[str, Any]]]


class KPIEngine:
    """
    Facade orchestrating KPI generation across registered domain plugins.

    Plugins propose KPIs as expressions over real columns. Every proposal passes two gates: it is compiled to DAX and
    computed on the dataset (``verify``: calculated correctly), and it must make sense to calculate that way (no SUM of
    a price or an id, a stock taken at its last date). The rest are kept in ``KPIReport.rejected_kpis`` with the reason,
    and nothing unverified is exported. Verified KPIs are scored for usefulness and ranked by it. Every KPI carries the
    trace of what was done to produce it.
    """

    def __init__(self, dax_executor: Optional[DaxExecutor] = None) -> None:
        """Initialize domain plugins lookup map. ``dax_executor`` enables the optional engine check."""
        self._plugins: dict[DatasetDomain, BaseKPIPlugin] = {}
        self._fallback = FallbackKPIPlugin()
        self._dax_executor = dax_executor

        for plugin_cls in KPI_RECOMMENDATION_REGISTRY:
            plugin = plugin_cls()
            target_domain = getattr(plugin, "target_domain", None)
            if target_domain and isinstance(target_domain, DatasetDomain):
                self._plugins[target_domain] = plugin

    def recommend(
        self,
        dataset_profile: DatasetProfile,
        business_profile: Optional[BusinessProfile] = None,
        intelligence_report: Optional[DataIntelligenceReport] = None,
        relationship_report: Optional[RelationshipReport] = None,
        entities: Optional[list[DetectedEntity]] = None,
        df: Optional[pd.DataFrame] = None,
        *,
        kpi_fixes: Optional[KPIFixes] = None,
        basis: str = "analysed",
    ) -> KPIReport:
        """
        Generate ranked, verified, sensible KPI recommendations for a dataset.

        ``df`` must be the frame the model will be built from. Without it nothing can be verified, so every KPI is
        rejected rather than trusted. ``kpi_fixes`` are a person's column choices per KPI role, applied to the plugin's
        proposals before they are verified. ``basis`` ("analysed", "cleaned" or "source") says which frame ``df`` is.
        """
        domain = getattr(dataset_profile, "detected_domain", DatasetDomain.UNKNOWN)
        plugin = self._plugins.get(domain, self._fallback)

        additivity: dict[str, AdditivityInfo] = classify_columns(dataset_profile, df, entities) if df is not None else {}
        args = (dataset_profile, business_profile, intelligence_report, relationship_report, entities, df)

        try:
            candidates = list(plugin.recommend(*args))
        except Exception:
            logger.exception(f"{type(plugin).__name__} failed; using the generic KPI plugin")
            plugin, candidates = self._fallback, list(self._fallback.recommend(*args))

        run = _Run(self, dataset_profile, entities, df, additivity, kpi_fixes or {}, basis)
        verified, rejected = run.verify_all(candidates)
        settings = get_settings()
        if not verified and plugin is not self._fallback:
            # The domain plugin found nothing it could stand behind; say something true instead.
            more_verified, more_rejected = run.verify_all(list(self._fallback.recommend(*args)))
            verified, rejected = more_verified, rejected + more_rejected
        elif plugin is not self._fallback and len(verified) < settings.min_domain_kpis:
            # It stood behind a few. Top up with generic per-column KPIs (not repeating one already shown), listed after the domain's own.
            domain_count = len(verified)
            shown, shown_keys = {k.expression for k in verified}, {kpi_key(k.name) for k in verified}
            # filter before verifying: a duplicate must not cost a verification (or a live engine check) it will not use
            wanted = [c for c in self._fallback.recommend(*args) if c.expression not in shown and kpi_key(c.name) not in shown_keys]
            extra, extra_rejected = run.verify_all(wanted)
            note = reason("fallback.generic", domain=domain.value, found=domain_count)
            extra = [_as_generic(k, note) for k in extra]
            verified, rejected = verified + extra, rejected + extra_rejected

        verified = run.score_and_rank(verified)
        verified = _cap_generic(verified, settings.max_generic_kpis)

        return KPIReport(
            primary_kpis=tuple(verified[:3]),
            secondary_kpis=tuple(verified[3:]),
            all_kpis=tuple(verified),
            rejected_kpis=tuple(rejected),
            domain=domain,
            total_kpis_recommended=len(verified),
        )

    def _engine_check_enabled(self) -> bool:
        if not get_settings().dax_engine_check:
            return False
        if self._dax_executor is None:
            logger.warning("POWERPILOT_DAX_ENGINE_CHECK is on but no DAX executor is registered; skipping it")
            return False
        return True

    @staticmethod
    def _target(candidate: KPICandidate, df: pd.DataFrame, date_column: Optional[str]) -> str:
        """A benchmark from the data when there is one; otherwise an explicitly labelled example."""
        if date_column and date_column in df.columns:
            baseline = period_baseline(candidate.expression, df, date_column)
            if baseline:
                return baseline.text
        if candidate.example_target:
            return f"Example target (not derived from your data): {candidate.example_target}"
        return _NO_BASELINE


def _as_generic(kpi: KPIRecommendation, note: Reason) -> KPIRecommendation:
    trace = kpi.trace.with_(notes=(*kpi.trace.notes, note)) if kpi.trace else None
    return replace(kpi, generic=True, trace=trace)


def _cap_generic(ranked: list[KPIRecommendation], limit: int) -> list[KPIRecommendation]:
    """Keep every domain KPI and the first ``limit`` generic ones (already ranked, so the most useful generic ones)."""
    kept, generic = [], 0
    for kpi in ranked:
        if kpi.generic:
            generic += 1
            if generic > limit:
                continue
        kept.append(kpi)
    return kept


def _proposal_name(name: str, before: Any, after: Any) -> str:
    """A name for a rewritten KPI that says what it now is."""
    new_ops = {m.op for m in measures_of(after)}
    old_ops = {m.op for m in measures_of(before)}
    if Op.AVERAGE in new_ops - old_ops:
        return "Average " + name[6:] if name.lower().startswith("total ") else f"Average of {name}"
    if Op.DISTINCT_COUNT in new_ops - old_ops:
        return f"Number of different values behind {name}"
    return f"{name} (latest)"


def _proposal_question(question: str, name: str, before: Any, after: Any) -> str:
    new_ops = {m.op for m in measures_of(after)}
    old_ops = {m.op for m in measures_of(before)}
    if Op.AVERAGE in new_ops - old_ops:
        return question.replace("What is the total ", "On average, what is the ", 1) if question.startswith("What is the total ") else f"{question} (on average)"
    return f"{question} (as of the latest date)"


class _Run:
    """One recommendation run: the shared state the per-KPI steps need."""

    def __init__(
        self,
        engine: KPIEngine,
        profile: DatasetProfile,
        entities: Optional[list[DetectedEntity]],
        df: Optional[pd.DataFrame],
        additivity: dict[str, AdditivityInfo],
        fixes: KPIFixes,
        basis: str,
    ) -> None:
        self.engine = engine
        self.df = df
        self.additivity = additivity
        self.fixes = fixes
        self.basis = basis
        self.date_column = ColumnResolver(profile, entities).date()
        # the time axis a level may be taken "as of": only a column that really holds calendar dates
        self.last_value_date = (
            self.date_column if df is not None and self.date_column in df.columns and is_calendar_date(df[self.date_column]) else None
        )
        self.table = table_for(profile)
        self.profile = profile

    # -- verification -----------------------------------------------------------------------------------------------

    def verify_all(self, candidates: list[KPICandidate]) -> tuple[list[KPIRecommendation], list[KPIRecommendation]]:
        verified: list[KPIRecommendation] = []
        rejected: list[KPIRecommendation] = []
        for candidate in candidates:
            candidate, notes, forced = self._apply_fixes(candidate)
            record, proposal = self._materialize(candidate, notes, forced)
            if proposal is not None:
                # the sensible alternative is a new KPI that must pass both gates itself
                derived = replace(
                    candidate,
                    name=_proposal_name(candidate.name, candidate.expression, proposal),
                    expression=proposal,
                    question=_proposal_question(candidate.question, candidate.name, candidate.expression, proposal),
                    reason=f"{candidate.reason} (Rewritten: {record.verification_note})",
                )
                why = reason(
                    "proposal.replaced", old=candidate.name, new=derived.name,
                    why=record.verification_note,
                )
                alternative, _ = self._materialize(derived, (*notes, why), forced, allow_proposal=False, origin_key=kpi_key(candidate.name))
                (verified if alternative.verified and alternative.sensible else rejected).append(alternative)
            (verified if record.verified and record.sensible else rejected).append(record)
        return verified, rejected

    def _apply_fixes(self, candidate: KPICandidate) -> tuple[KPICandidate, tuple[Reason, ...], bool]:
        """Apply a person's column choices for this KPI's roles. Returns the candidate, the notes, and whether any was forced."""
        spec = self.fixes.get(kpi_key(candidate.name))
        if not spec or self.df is None:
            return candidate, (), False
        expression, roles, notes, forced = candidate.expression, list(candidate.roles), [], False
        for role, fix in spec.items():
            at = next((i for i, d in enumerate(roles) if d.role == role and d.chosen), None)
            column = fix.get("column")
            if at is None or column not in self.df.columns or roles[at].chosen == column:
                continue
            expression = substitute_column(expression, roles[at].chosen, column)
            roles[at] = replace(roles[at], chosen=column, set_by="you")
            notes.append(reason("fix.set_by_you", role=role, column=column))
            if fix.get("force"):
                forced = True
                notes.append(reason("fix.forced", why=fix.get("why") or ""))
        if not notes:
            return candidate, (), False
        changed = replace(candidate, expression=expression, roles=tuple(roles))
        return changed, tuple(notes), forced

    def _materialize(
        self,
        candidate: KPICandidate,
        notes: tuple[Reason, ...] = (),
        forced: bool = False,
        allow_proposal: bool = True,
        origin_key: Optional[str] = None,
    ) -> tuple[KPIRecommendation, Optional[Expr]]:
        """Verify one candidate through both gates. Returns the record and, when it is not sensible but has an alternative, that."""
        engine = self.engine

        def record(trace_gates: list[Gate], **fields: Any) -> KPIRecommendation:
            trace = self._trace(candidate, trace_gates, notes, fields, origin_key or kpi_key(candidate.name))
            return KPIRecommendation(
                name=candidate.name,
                priority=candidate.priority,
                confidence=candidate.confidence,
                reason=candidate.reason,
                business_impact=candidate.business_impact,
                expression=candidate.expression,
                question=candidate.question,
                trace=trace,
                value_kind=value_kind(candidate.expression, trace.additivity),
                warnings=tuple(w.text for w in trace.warnings),
                **{k: v for k, v in fields.items() if not k.startswith("_")},
            )

        if self.df is None:
            note = "no dataset was supplied to verify this KPI against"
            return record([Gate("correct", False, (reason("correct.fail", note=note),))], verified=False, verification_note=note), None

        basis_text = _basis_text(self.basis)
        result = verify(
            candidate.expression, self.df, self.table, basis_text,
            additivity=self.additivity, date_column=self.last_value_date,
        )
        engine_gate: Optional[Gate] = None
        if result.verified and engine._engine_check_enabled():
            problem = disagreement(result.value, result.dax, self.table, self.df, engine._dax_executor)
            engine_gate = Gate("engine", problem is None, (reason("engine.agree") if problem is None else reason("engine.disagree", note=problem),))
            if problem:
                gates = [Gate("correct", False, (reason("correct.fail", note=problem),)), engine_gate]
                return record(gates, formula=result.dax, verified=False, verification_note=problem, _engine=engine_gate), None
        if not result.verified:
            gates = [Gate("correct", False, (reason("correct.fail", note=result.note),))]
            return record(gates, formula=result.dax, verified=False, verification_note=result.note), None

        gates = [Gate("correct", True, (reason("correct.ok", note=result.note),))]
        problems, warnings = result.problems, list(result.warnings)
        if forced and problems:
            warnings = [*problems, *warnings]  # the person chose it knowingly: say so, do not refuse
            problems = ()
        if problems:
            gates.append(Gate("sensible", False, problems))
            if engine_gate:
                gates.append(engine_gate)
            texts = "; ".join(p.text for p in problems)
            return (
                record(gates, formula=result.dax, computed_value=result.value, verified=True, sensible=False, verification_note=texts, _warnings=tuple(warnings)),
                result.proposal if allow_proposal else None,
            )
        gates.append(Gate("sensible", True, (reason("sensible.ok"), *warnings)))
        if engine_gate:
            gates.append(engine_gate)
        return (
            record(
                gates,
                formula=result.dax,
                target_threshold=engine._target(candidate, self.df, self.date_column),
                computed_value=result.value,
                verified=True,
                sensible=True,
                verification_note=result.note,
                _warnings=tuple(warnings),
                _engine=engine_gate,
            ),
            None,
        )

    def _trace(
        self, candidate: KPICandidate, gates: list[Gate], notes: tuple[Reason, ...], fields: dict[str, Any], key: str
    ) -> KPITrace:
        used = [c for c in columns_of(candidate.expression) if c in self.additivity]
        rows = account_rows(candidate.expression, self.df) if self.df is not None and all(c in self.df.columns for c in columns_of(candidate.expression)) else None
        warnings: tuple[Reason, ...] = fields.get("_warnings", ())
        return KPITrace(
            question=candidate.question,
            roles=tuple(candidate.roles),
            additivity=tuple(self.additivity[c].to_dict() for c in used),
            gates=tuple(gates),
            rows=rows,
            computed_value=fields.get("computed_value"),
            engine_check=fields.get("_engine"),
            notes=notes,
            warnings=warnings,
            basis=self.basis,
            key=key,
        )

    # -- usefulness and ranking -------------------------------------------------------------------------------------

    def score_and_rank(self, verified: list[KPIRecommendation]) -> list[KPIRecommendation]:
        if not verified or self.df is None:
            verified.sort(key=lambda k: (_PRIO_ORDER.get(k.priority, 2), -k.confidence))
            return verified
        scores = assess([(k.name, k.expression) for k in verified], self.df, self.profile, self.date_column)
        scored: list[KPIRecommendation] = []
        for k in verified:
            u = scores[k.name]
            # the structured reasons ride on the trace as a gate, so the card can word them in any language
            trace = k.trace.with_(gates=(*k.trace.gates, Gate("useful", u.useful, u.reasons))) if k.trace else None
            scored.append(replace(k, usefulness_score=u.score, useful=u.useful, usefulness_reasons=tuple(r.text for r in u.reasons), trace=trace))
        scored.sort(
            key=lambda k: (
                not k.useful,
                k.generic,
                -((k.usefulness_score or 0.0) + _PRIORITY_WEIGHT * _PRIORITY_BONUS.get(k.priority, 0.33)),
                -k.confidence,
            )
        )
        return scored
