from __future__ import annotations

from typing import Iterable, Optional

from app.common.enums import PhysicalType, SemanticType
from app.common.keyword_match import any_keyword_matches
from app.common.powerbi_names import dax_column, powerbi_table_name
from app.core.config import get_settings
from app.intelligence.kpi.additivity import Additivity
from app.intelligence.kpi.reasons import Reason, reason, render
from app.intelligence.kpi.trace import Consideration, RoleDecision
from app.models.column_profile import ColumnProfile
from app.models.dataset_profile import DatasetProfile
from app.models.detected_entity import DetectedEntity

_NUMERIC = {PhysicalType.INTEGER, PhysicalType.FLOAT, PhysicalType.DECIMAL}
_ID_TOKENS = ("id", "key", "code", "number", "no", "nbr", "nr")

# A column with at most this many distinct values, and under this share of the rows, is a lookup code (an admission type, a status code), not an entity.
_LOOKUP_MAX_DISTINCT = 100
_LOOKUP_MAX_SHARE = 0.02
_TEXTUAL = {PhysicalType.CATEGORICAL, PhysicalType.TEXT}
_DATES = {PhysicalType.DATE, PhysicalType.DATETIME}

# Numeric columns that are labels, not quantities: summing or charting them means nothing.
LABEL_TOKENS = ("id", "key", "code", "zip", "postal", "pin", "phone", "index")

# Set on a profile when it describes a table that already exists in an open Power BI model.
POWERBI_TABLE_KEY = "powerbi_table"


def table_for(profile: DatasetProfile) -> str:
    """The Power BI table KPI formulas must name.

    A table read from a live model keeps its real name, which may contain spaces that
    ``powerbi_table_name`` would rewrite, so the formulas would no longer resolve there.
    Everything else (an uploaded file) gets the sanitised file-name stem.
    """
    return profile.metadata.get(POWERBI_TABLE_KEY) or powerbi_table_name(profile.dataset_name)


class ColumnResolver:
    """
    Maps a business role ("revenue", "employee id") onto a column the dataset
    actually has, so a KPI formula never references a column that isn't there.

    A KPI whose roles cannot all be resolved should be dropped, not emitted with
    an invented column name -- Power BI rejects the measure either way, and a
    missing KPI is honest where a broken one is not.
    """

    def __init__(self, profile: DatasetProfile, entities: Optional[list[DetectedEntity]] = None) -> None:
        self.table = table_for(profile)
        self._columns = list(profile.columns)
        self._rows = profile.total_rows
        # The detector's verdicts, which win over whatever is stamped on the column profile.
        self._entity_of = {e.column_name: e.entity_type for e in entities or []}
        # Every pick, with the columns weighed and why each lost: the raw material of a KPI's decision trace.
        self.decisions: list[RoleDecision] = []

    def roles_for(self, *columns: Optional[str]) -> tuple[RoleDecision, ...]:
        """The recorded decisions that chose any of ``columns`` (what a KPI built on those columns should carry)."""
        wanted = {c for c in columns if c}
        seen: set[str] = set()
        out: list[RoleDecision] = []
        for decision in self.decisions:
            if decision.chosen in wanted and decision.role not in seen:
                seen.add(decision.role)
                out.append(decision)
        return tuple(out)

    def record_listed(self, role: str, chosen: str) -> None:
        """Record a choice made by listing rather than by matching (the generic plugin: one KPI per measure column)."""
        pool = [c.name for c in self._columns if c.physical_type in _NUMERIC]
        considered = [Consideration(chosen, (1.0, 0.0), (reason("pick.listed", column=chosen),))]
        considered += [
            Consideration(name, (0.0, 0.0), (), reason("skip.listed_elsewhere", column=name)) for name in pool if name != chosen
        ]
        self.decisions.append(RoleDecision(role, chosen, tuple(considered)))

    def ref(self, column: str) -> str:
        return dax_column(self.table, column)

    def measure(
        self,
        semantic: Optional[SemanticType] = None,
        keywords: Iterable[str] = (),
        *,
        role: Optional[str] = None,
        summable: bool = True,
    ) -> Optional[str]:
        """A numeric, non-identifier column: by name first, then by detected entity type.

        ``summable`` (the default) says the KPI will add the column up, so a column that PowerPilot is sure must not
        be added (a per-item price, a rate, a phone number) is not a candidate; the exclusion is logged with its reason.
        Pass ``summable=False`` for roles that are averaged or counted.
        """
        keywords = tuple(keywords)
        pool = [c for c in self._columns if c.physical_type in _NUMERIC]
        eligible: list[ColumnProfile] = []
        excluded: dict[str, Reason] = {}
        for column in pool:
            if column.identifier:
                excluded[column.name] = reason("skip.not_summable", column=column.name, why=render("class.identifier", {}))
            elif summable and (why := self._refuses_sum(column)):
                excluded[column.name] = why
            else:
                eligible.append(column)
        return self._decide(role, semantic, keywords, pool, eligible, excluded)

    def identifier(
        self, semantic: Optional[SemanticType] = None, keywords: Iterable[str] = (), *, role: Optional[str] = None
    ) -> Optional[str]:
        """A column that names an entity (order, customer, patient...), for DISTINCTCOUNT."""
        keywords = tuple(keywords)
        candidates = [c for c in self._columns if c.identifier or any_keyword_matches(c.name, _ID_TOKENS)]
        # An entity count is over a column with a value per entity. A lookup code ("admission_type_id": 8 values over 20,000 rows) shares a word with the
        # entity but counts nothing worth counting, so the codes only stand in when no real entity column matches.
        entities = [c for c in candidates if not self._is_lookup_code(c)]
        if self._pick(entities, semantic, keywords) is not None:
            return self._decide(role, semantic, keywords, entities, entities)
        if self._pick(candidates, semantic, keywords) is not None:
            return self._decide(role, semantic, keywords, candidates, candidates)
        # No explicit ID column: fall back to any column of that entity type (e.g. a customer name).
        pool = self._columns if semantic else candidates
        return self._decide(role, semantic, keywords, pool, pool)

    def _is_lookup_code(self, column: ColumnProfile) -> bool:
        return bool(self._rows) and column.unique_count <= _LOOKUP_MAX_DISTINCT and column.unique_count / self._rows < _LOOKUP_MAX_SHARE

    def _refuses_sum(self, column: ColumnProfile) -> Optional[Reason]:
        info = column.additivity
        if info is None or info.klass not in (Additivity.NON_ADDITIVE, Additivity.IDENTIFIER):
            return None
        if info.confidence < get_settings().additivity_min_confidence:
            return None
        return reason("skip.not_summable", column=column.name, why=render(f"class.{info.klass.value}", {}))

    def _decide(
        self,
        role: Optional[str],
        semantic: Optional[SemanticType],
        keywords: tuple[str, ...],
        pool: list[ColumnProfile],
        eligible: list[ColumnProfile],
        excluded: Optional[dict[str, Reason]] = None,
    ) -> Optional[str]:
        """Pick like ``_pick`` and record every column weighed. The winner is exactly what ``_pick`` returns."""
        role = role or (semantic.value if semantic else (keywords[0] if keywords else "column"))
        excluded = excluded or {}
        scores = {c.name: self._score(c, semantic, keywords) for c in pool}
        chosen = self._pick(eligible, semantic, keywords)
        chosen_score = scores.get(chosen, (0, 0)) if chosen else (0, 0)
        considered: list[Consideration] = []
        for column in pool:
            kw_rank, entity_hit = scores[column.name]
            evidence: list[Reason] = []
            if kw_rank:
                evidence.append(reason("pick.keyword", column=column.name, keyword=keywords[len(keywords) - kw_rank]))
            if entity_hit:
                evidence.append(reason("pick.entity", column=column.name, entity=str(semantic)))
            rejected: Optional[Reason] = None
            if column.name != chosen:
                rejected = excluded.get(column.name) or self._why_lost(
                    column, scores[column.name], chosen, chosen_score, keywords, semantic
                )
            considered.append(Consideration(column.name, (float(kw_rank), float(entity_hit)), tuple(evidence), rejected))
        # best first, so the trace reads from the winner down
        considered.sort(key=lambda c: (c.column != chosen, -c.score[0], -c.score[1]))
        self.decisions.append(RoleDecision(role, chosen, tuple(considered)))
        return chosen

    def _score(self, column: ColumnProfile, semantic: Optional[SemanticType], keywords: tuple[str, ...]) -> tuple[int, int]:
        """(how early the first matching keyword is, whether the entity type fits). Keywords outrank the entity type."""
        kw_rank = 0
        for index, keyword in enumerate(keywords):
            if any_keyword_matches(column.name, (keyword,)):
                kw_rank = len(keywords) - index
                break
        entity_hit = int(semantic is not None and self._entity_of.get(column.name, column.semantic_type) == semantic)
        return kw_rank, entity_hit

    def _why_lost(self, column, score, chosen, chosen_score, keywords, semantic) -> Reason:
        if chosen is None or score == (0, 0):
            return reason("skip.no_match", column=column.name)
        if score[0] and score[0] < chosen_score[0]:
            return reason(
                "skip.weaker_keyword",
                column=column.name,
                keyword=keywords[len(keywords) - score[0]],
                chosen_keyword=keywords[len(keywords) - chosen_score[0]],
            )
        if score[0] == 0 and chosen_score[0]:
            return reason("skip.weaker_entity", column=column.name, entity=str(semantic), chosen=chosen)
        return reason("skip.earlier_column", chosen=chosen)

    def measures(self) -> list[str]:
        """Every numeric column that is a quantity rather than a label, in column order."""
        return [
            c.name
            for c in self._columns
            if c.physical_type in _NUMERIC and not c.identifier and not any_keyword_matches(c.name, LABEL_TOKENS)
        ]

    def dimension(
        self, semantic: Optional[SemanticType] = None, keywords: Iterable[str] = ()
    ) -> Optional[str]:
        """A column to group by. Descriptive text columns win over identifiers (names beat IDs)."""
        textual = [c for c in self._columns if c.physical_type in _TEXTUAL]
        descriptive = [c for c in textual if not c.identifier]
        return self._pick(descriptive, semantic, keywords) or self._pick(textual, semantic, keywords)

    def dimensions(self) -> list[str]:
        """Every descriptive text/category column, in column order."""
        return [c.name for c in self._columns if c.physical_type in _TEXTUAL and not c.identifier]

    def date(self, keywords: Iterable[str] = ()) -> Optional[str]:
        """A date column: a typed one, preferring a name match, else one the entity detector tagged."""
        dated = [c for c in self._columns if c.physical_type in _DATES]
        return self._pick(dated, SemanticType.DATE, keywords) or (dated[0].name if dated else None)

    def _pick(
        self, candidates: list[ColumnProfile], semantic: Optional[SemanticType], keywords: Iterable[str]
    ) -> Optional[str]:
        # Earlier keywords are the more specific ones, so they win over column order.
        for keyword in keywords:
            for column in candidates:
                if any_keyword_matches(column.name, (keyword,)):
                    return column.name
        if semantic is not None:
            for column in candidates:
                if self._entity_of.get(column.name, column.semantic_type) == semantic:
                    return column.name
        return None
