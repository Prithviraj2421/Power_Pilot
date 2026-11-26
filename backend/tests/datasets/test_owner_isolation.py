"""One tester cannot see, open, delete or even learn about another's datasets."""
import sqlite3
from datetime import datetime, timedelta, timezone

import pytest

from app.core.config import Settings
from app.datasets.service import DatasetNotFoundError, DatasetService
from app.datasets.store import DatasetStore

A = "a" * 20
B = "b" * 20


def variant(payload: bytes, i: int) -> bytes:
    """Different bytes (so a different content hash) that still parse the same."""
    return payload + b"\n" * i


def test_an_owner_sees_only_their_own_datasets(dataset_service: DatasetService, retail_csv_bytes: bytes) -> None:
    a, b = dataset_service.for_owner(A), dataset_service.for_owner(B)

    uploaded = a.register(retail_csv_bytes, "retail.csv")

    assert [r.dataset_id for r in a.list_datasets()] == [uploaded.dataset_id]
    assert b.list_datasets() == [] and b.count_datasets() == 0
    assert a.count_datasets() == 1


def test_another_owner_gets_not_found_for_every_way_in(dataset_service: DatasetService, retail_csv_bytes: bytes) -> None:
    a, b = dataset_service.for_owner(A), dataset_service.for_owner(B)
    dataset_id = a.register(retail_csv_bytes, "retail.csv").dataset_id

    for attempt in (b.get_record, b.get_analysis, b.get_source_dataframe, b.delete):
        with pytest.raises(DatasetNotFoundError):
            attempt(dataset_id)
    with pytest.raises(DatasetNotFoundError):
        b.confirm(dataset_id, {"profit": "unknown"}, None)
    with pytest.raises(DatasetNotFoundError):
        b.set_feedback(dataset_id, {"kpi_fixes": {}, "spot_checks": {}})

    assert a.get_record(dataset_id).dataset_id == dataset_id  # the failed delete changed nothing


def test_the_same_file_from_two_owners_is_two_datasets(dataset_service: DatasetService, retail_csv_bytes: bytes) -> None:
    a, b = dataset_service.for_owner(A), dataset_service.for_owner(B)

    first = a.register(retail_csv_bytes, "retail.csv")
    second = b.register(retail_csv_bytes, "retail.csv")  # must not reuse (or reveal) A's copy
    again = a.register(retail_csv_bytes, "retail.csv")  # the same owner still gets the quick reuse

    assert second.dataset_id != first.dataset_id
    assert again.dataset_id == first.dataset_id
    assert first.record.owner == A and second.record.owner == B


def test_owners_are_capped_separately(tmp_path, retail_csv_bytes: bytes) -> None:
    service = DatasetService(DatasetStore(tmp_path / "r.sqlite3", tmp_path / "d"), settings=Settings(max_datasets_per_owner=2))
    a, b = service.for_owner(A), service.for_owner(B)
    keep_b = b.register(variant(retail_csv_bytes, 9), "b.csv").dataset_id

    for i in range(3):
        a.register(variant(retail_csv_bytes, i), f"a{i}.csv")

    assert a.count_datasets() == 2  # A's oldest went
    assert [r.dataset_id for r in b.list_datasets()] == [keep_b]  # B's is untouched


def test_datasets_nobody_opened_for_a_while_are_removed(tmp_path, retail_csv_bytes: bytes) -> None:
    store = DatasetStore(tmp_path / "r.sqlite3", tmp_path / "d")
    service = DatasetService(store, settings=Settings(retention_days=14))
    old = service.for_owner(A).register(variant(retail_csv_bytes, 1), "old.csv").dataset_id
    fresh = service.for_owner(A).register(variant(retail_csv_bytes, 2), "fresh.csv").dataset_id
    long_ago = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat(timespec="seconds")
    with sqlite3.connect(store._db_path) as connection:
        connection.execute("UPDATE datasets SET last_accessed_at = ? WHERE dataset_id = ?", (long_ago, old))

    removed = service.purge_unused()

    assert removed == [old]
    assert service.for_owner(A).get_record(fresh).dataset_id == fresh


def test_retention_is_off_by_default(dataset_service: DatasetService, retail_csv_bytes: bytes) -> None:
    dataset_service.register(retail_csv_bytes, "retail.csv")

    assert dataset_service.purge_unused() == []


def test_a_registry_from_before_owners_existed_is_migrated_and_its_rows_belong_to_nobody(tmp_path) -> None:
    db = tmp_path / "old.sqlite3"
    with sqlite3.connect(db) as connection:
        connection.execute(
            "CREATE TABLE datasets (dataset_id TEXT PRIMARY KEY, filename TEXT NOT NULL, stored_path TEXT NOT NULL, size_bytes INTEGER NOT NULL, "
            "content_sha256 TEXT NOT NULL, original_rows INTEGER NOT NULL, total_rows INTEGER NOT NULL, total_columns INTEGER NOT NULL, "
            "detected_domain TEXT NOT NULL, domain_confidence REAL NOT NULL, quality_grade TEXT NOT NULL, quality_score REAL NOT NULL, "
            "quality_issues_count INTEGER NOT NULL, created_at TEXT NOT NULL, last_accessed_at TEXT NOT NULL)"
        )
        connection.execute("INSERT INTO datasets VALUES ('old','a.csv','x',1,'h',1,1,1,'retail',0.9,'A',90,0,'2026-01-01','2026-01-01')")

    store = DatasetStore(db, tmp_path / "d")

    assert store.get("old").owner == ""
    assert store.list_recent(owner=A) == []  # a tester never sees what was uploaded before owners existed
    assert [r.dataset_id for r in store.list_recent(owner="")] == ["old"]  # a person's own machine still does
