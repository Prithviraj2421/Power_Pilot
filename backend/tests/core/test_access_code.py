"""An optional shared access code in front of the API: off by default, and when set it is the only way in."""
import pytest
from fastapi.testclient import TestClient

from app.core import access
from app.core.config import get_settings
from app.main import app

CODE = "let-me-in-2026"
HEADERS = {"X-PowerPilot-Access": CODE}


@pytest.fixture
def locked(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("POWERPILOT_ACCESS_CODE", CODE)
    monkeypatch.setenv("POWERPILOT_ACCESS_FAILURES_PER_MINUTE", "5")
    get_settings.cache_clear()
    access.reset_failures()
    yield TestClient(app)
    monkeypatch.undo()
    get_settings.cache_clear()
    access.reset_failures()


def test_with_no_code_configured_nothing_changes() -> None:
    client = TestClient(app)

    assert client.get("/api/v1/datasets").status_code == 200
    status = client.get("/api/v1/access/status").json()
    assert status["access_required"] is False and status["owner_required"] is False


def test_a_request_without_the_code_is_refused(locked: TestClient) -> None:
    response = locked.get("/api/v1/datasets")

    assert response.status_code == 401
    assert "access code" in response.json()["detail"].lower()


def test_a_wrong_code_is_refused_and_the_right_one_is_let_in(locked: TestClient) -> None:
    assert locked.get("/api/v1/datasets", headers={"X-PowerPilot-Access": "nope"}).status_code == 401
    assert locked.get("/api/v1/datasets", headers=HEADERS).status_code == 200


def test_health_the_status_page_and_cors_preflight_stay_open(locked: TestClient) -> None:
    assert locked.get("/health").status_code == 200
    status = locked.get("/api/v1/access/status")
    assert status.status_code == 200 and status.json()["access_required"] is True
    preflight = locked.options(
        "/api/v1/datasets",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-powerpilot-access"},
    )
    assert preflight.status_code == 200


def test_the_refusal_still_carries_cors_headers_so_the_browser_can_read_it(locked: TestClient) -> None:
    response = locked.get("/api/v1/datasets", headers={"Origin": "http://localhost:3000"})

    assert response.status_code == 401
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_the_check_endpoint_says_whether_a_code_is_right(locked: TestClient) -> None:
    assert locked.post("/api/v1/access/check", headers=HEADERS).json() == {"ok": True}
    assert locked.post("/api/v1/access/check", headers={"X-PowerPilot-Access": "nope"}).status_code == 401


def test_repeated_wrong_codes_are_slowed_down(locked: TestClient) -> None:
    codes = [locked.get("/api/v1/datasets", headers={"X-PowerPilot-Access": f"guess-{i}"}).status_code for i in range(8)]

    assert codes[:5] == [401] * 5
    assert 429 in codes[5:]
    # while blocked, even the right code waits
    assert locked.get("/api/v1/datasets", headers=HEADERS).status_code == 429
