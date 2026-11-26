"""Application configuration.

Every tunable value the backend needs lives here and is sourced from the
environment (optionally via a .env file) with a safe default. Nothing reads
os.environ directly elsewhere in the codebase.

Environment variables use the ``POWERPILOT_`` prefix, so the ``max_upload_mb``
setting below is set with ``POWERPILOT_MAX_UPLOAD_MB=100``.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Typed application settings loaded from the environment."""

    model_config = SettingsConfigDict(
        env_prefix="POWERPILOT_",
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- Application identity -------------------------------------------------
    app_name: str = "PowerPilot API"
    app_version: str = "1.0.0"
    debug: bool = False

    # --- CORS -----------------------------------------------------------------
    # An explicit origin list. A wildcard "*" combined with allow_credentials=True
    # is rejected by every browser, so credentialed requests need real origins.
    # NoDecode: the environment source must hand the raw string to `_split_origins`, not try to read it as JSON first (that crashed on a plain origin or a comma list).
    cors_allow_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )
    cors_allow_credentials: bool = True

    # --- Uploads --------------------------------------------------------------
    max_upload_mb: int = 50

    # --- Dataset registry -----------------------------------------------------
    # Directory holding uploaded CSV source files plus the metadata database.
    # The CSV is the durable source of truth: an analysis result is derived data
    # and can always be recomputed from it.
    data_dir: Path = BACKEND_ROOT / "data"
    registry_db_filename: str = "registry.sqlite3"
    datasets_dirname: str = "datasets"

    # In-memory analysis result cache. A cache miss re-runs the pipeline from the
    # stored CSV, so these bound memory without ever losing a dataset.
    result_cache_size: int = 32
    result_cache_ttl_seconds: int = 3600

    # Upper bound on datasets retained on disk. The oldest by last-access are
    # pruned past this. Set to 0 to disable pruning.
    max_stored_datasets: int = 200

    # --- Access (for a deployment other people can reach) ---------------------
    # A shared code every /api request must send in `X-PowerPilot-Access`. Empty (the default) means open, as on a person's own machine.
    access_code: str = ""
    # More wrong codes than this from one address within a minute and that address waits (HTTP 429).
    access_failures_per_minute: int = 10
    # When true every dataset request must carry `X-PowerPilot-Owner` (a random id the browser makes once), and a dataset is only visible to the owner
    # that uploaded it. Off by default: on one machine every dataset belongs to the same (empty) owner.
    require_owner: bool = False
    # How many datasets one owner may keep; the least recently used beyond it are removed. 0 disables the cap.
    max_datasets_per_owner: int = 20
    # Datasets not opened for this many days are removed at start-up and on upload. 0 keeps them until deleted or pruned.
    retention_days: int = 0

    # --- Domain classification ------------------------------------------------
    # Minimum confidence before a dataset is labelled with a business domain.
    # Below this it is reported as UNKNOWN, and every downstream engine uses its
    # generic fallback rather than a domain-specific template.
    #
    # Calibrated against the sample datasets: correctly classified ones score
    # 0.633-0.800, while off-domain files score 0.120-0.325. 0.50 sits clear of
    # both. Raise it for stricter labelling, lower it to see more guesses.
    min_domain_confidence: float = 0.50

    # --- KPI verification ------------------------------------------------------
    # Every KPI is always checked by computing it on the dataset with pandas. When this
    # is on AND a DAX executor is registered with the KPI engine (a local Analysis
    # Services instance or the Power BI Modeling MCP), the DAX is also executed and
    # must agree with the pandas value to a relative tolerance of 1e-6.
    dax_engine_check: bool = False

    # --- Power BI External Tool ------------------------------------------------
    # Set by the launcher when Power BI Desktop starts PowerPilot from its External Tools
    # ribbon. The model address comes from here and never from a request, so a web page cannot
    # point the tool at another endpoint. Left unset, the live endpoints report that PowerPilot
    # was not started as an external tool.
    pbi_server: str = ""  # e.g. localhost:51234, from Desktop's %server%
    pbi_database: str = ""  # the model's GUID name, from %database%
    pbi_token: str = ""  # per-launch secret the UI must send; the write endpoint edits a report
    pbi_max_rows: int = 500_000  # rows read per table; a larger table is analysed as a sample
    tom_dll_dir: str = ""  # folder holding Microsoft.PowerBI.Tabular.dll / AdomdClient.dll
    serve_frontend: str = ""  # built SPA directory to serve, so the launcher needs no dev server
    # The server stops once the model's port has refused connections this many checks in a row.
    pbi_watch_interval_seconds: float = Field(5.0, gt=0)
    pbi_watch_failures: int = Field(3, ge=1)

    # --- Asking instead of guessing ------------------------------------------------
    # A column or dataset is "ambiguous" when its best reading scores below the threshold, or the runner-up is within the
    # margin. Readings below the floor are not plausible enough to be worth a question. Only a handful of questions are shown.
    ambiguity_threshold: float = Field(0.6, gt=0, le=1)
    ambiguity_margin: float = Field(0.15, ge=0, lt=1)
    ambiguity_floor: float = Field(0.25, ge=0, lt=1)
    max_confirmation_questions: int = Field(5, ge=1, le=20)
    # A column is refused for SUM only when PowerPilot is at least this sure it must not be added up.
    additivity_min_confidence: float = Field(0.6, ge=0, le=1)
    # A domain plugin that stands behind fewer KPIs than this is topped up with generic per-column KPIs (never more than max_generic_kpis).
    min_domain_kpis: int = Field(3, ge=1, le=20)
    # A decision is raised for a KPI that moved at least this many percent month on month, or when the top 20% of a dimension bring at least this share.
    decision_min_change_pct: float = Field(10.0, ge=0, le=100)
    decision_min_concentration: float = Field(0.5, ge=0, le=1)
    max_generic_kpis: int = Field(8, ge=0, le=50)
    # A KPI whose value (as a share of its average) varies less than this across groups or months is not informative.
    usefulness_min_cv: float = Field(0.05, ge=0, le=1)

    # --- Statistical honesty of insights ----------------------------------------
    # Every correlation pair and trend tested is pooled and corrected for multiple testing (Benjamini-Hochberg).
    # A finding becomes an insight only if it survives at this false discovery rate AND |r| (or |tau|) reaches the floor.
    insight_fdr_q: float = Field(0.05, gt=0, lt=1)
    insight_min_effect_size: float = Field(0.3, ge=0, lt=1)

    # --- Report reverse-engineering ("Prove-It Migration") ----------------------
    reverse_time_budget_seconds: float = Field(90.0, gt=0)  # search time for one legacy report
    reverse_max_reports: int = Field(16, ge=1)  # finished analyses kept in memory
    reverse_report_ttl_seconds: int = Field(7200, ge=60)

    # --- LLM copilot ----------------------------------------------------------
    # The language model is given ONLY the pipeline's computed analysis, never the
    # dataset, and every answer's figures are verified against that analysis before
    # it is returned. Without a key the deterministic engine answers instead, so
    # the copilot works either way -- it just answers in templates.
    anthropic_api_key: str = ""
    llm_model: str = "claude-opus-5"
    # Deliberately modest: a BI answer is a short paragraph or a few bullets, and
    # a lower ceiling keeps an interactive chat responsive.
    llm_max_tokens: int = 4000
    llm_timeout_seconds: int = 60

    # --- Email delivery -------------------------------------------------------
    # Plain SMTP rather than a vendor SDK, so the same settings work against
    # Gmail, Amazon SES's SMTP endpoint, SendGrid's SMTP relay or a self-hosted
    # server. Email is disabled until smtp_host and smtp_from_address are both
    # set; the endpoint reports that explicitly instead of pretending to send.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from_address: str = ""
    smtp_from_name: str = "PowerPilot"
    # STARTTLS on the standard submission port. Set smtp_use_ssl for implicit
    # TLS on port 465 instead; the two are mutually exclusive.
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False
    smtp_timeout_seconds: int = 30
    max_email_recipients: int = 20

    @field_validator("cors_allow_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        """Accept a comma-separated string so the env var stays easy to write.

        A JSON array is also accepted, since that is what pydantic-settings
        conventionally expects for list fields.
        """
        if not isinstance(value, str):
            return value

        stripped = value.strip()
        if stripped.startswith("["):
            try:
                return json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"cors_allow_origins is not valid JSON: {exc}") from exc

        return [origin.strip() for origin in stripped.split(",") if origin.strip()]

    @field_validator("max_upload_mb")
    @classmethod
    def _positive_upload_limit(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("max_upload_mb must be greater than 0")
        return value

    @model_validator(mode="after")
    def _tls_modes_are_exclusive(self) -> "Settings":
        if self.smtp_use_tls and self.smtp_use_ssl:
            raise ValueError(
                "smtp_use_tls (STARTTLS) and smtp_use_ssl (implicit TLS) are mutually "
                "exclusive. Use smtp_use_ssl for port 465, smtp_use_tls for port 587."
            )
        return self

    @property
    def llm_enabled(self) -> bool:
        """Whether LLM answering is configured. Without it, rules answer instead."""
        return bool(self.anthropic_api_key.strip())

    @property
    def powerbi_live_enabled(self) -> bool:
        """Whether PowerPilot was launched against an open Power BI model."""
        return bool(self.pbi_server.strip() and self.pbi_database.strip())

    @property
    def email_enabled(self) -> bool:
        """Whether outbound email is configured well enough to attempt a send."""
        return bool(self.smtp_host.strip() and self.smtp_from_address.strip())

    @property
    def smtp_sender(self) -> str:
        """The From header value, with a display name when one is configured."""
        name = self.smtp_from_name.strip()
        address = self.smtp_from_address.strip()
        return f"{name} <{address}>" if name else address

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def registry_db_path(self) -> Path:
        return self.data_dir / self.registry_db_filename

    @property
    def datasets_path(self) -> Path:
        return self.data_dir / self.datasets_dirname


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Process-wide settings singleton.

    Cached so the .env file is read once. Tests that need different values call
    ``get_settings.cache_clear()`` after patching the environment.
    """
    return Settings()
