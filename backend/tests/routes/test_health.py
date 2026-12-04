from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.main import limiter
from app.services import health_service, shot_source_probe
from app.utils import timing_middleware


@pytest.fixture(autouse=True)
def _reset_limiter():
    limiter.reset()
    timing_middleware.reset_slow_requests()
    yield
    limiter.reset()


def test_health_default_response_unchanged(test_client):
    response = test_client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    assert body["service"] == "Fantasy League Dashboard API"
    assert "timestamp" in body
    assert "db" not in body
    assert "slow_requests_1h" not in body


def test_health_verbose_has_all_sections(test_client):
    with patch.object(health_service.DBService, "_get_pool", AsyncMock(return_value=None)), \
         patch.object(health_service.DBService, "get_latest_model_nightly_run", AsyncMock(return_value=None)):
        response = test_client.get("/health?verbose=1")
    assert response.status_code == 200
    body = response.json()
    for key in ("uptime_s", "db", "espn", "injury", "nightly", "estimator", "schedulers", "slow_requests_1h", "live", "roster_stints"):
        assert key in body
    assert body["injury"]["ok"] is True
    assert body["schedulers"]["injury_next"]
    assert body["nightly"]["last_date"] is None


def test_health_verbose_survives_db_down(test_client):
    with patch.object(health_service.DBService, "_get_pool", AsyncMock(side_effect=OSError("boom"))), \
         patch.object(health_service.DBService, "get_latest_model_nightly_run", AsyncMock(return_value=None)):
        response = test_client.get("/health?verbose=1")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "healthy"
    assert body["db"]["ok"] is False
    assert body["db"]["error"] == "OSError"


def test_health_verbose_reports_no_pool_as_not_ok(test_client):
    with patch.object(health_service.DBService, "_get_pool", AsyncMock(return_value=None)), \
         patch.object(health_service.DBService, "get_latest_model_nightly_run", AsyncMock(return_value=None)):
        body = test_client.get("/health?verbose=1").json()
    assert body["db"] == {"ok": False, "error": "no_pool"}


def test_health_verbose_leaks_no_connection_details(test_client):
    with patch.object(health_service.DBService, "_get_pool", AsyncMock(side_effect=OSError("postgres://user:pw@ep-x.neon.tech/db"))), \
         patch.object(health_service.DBService, "get_latest_model_nightly_run", AsyncMock(return_value=None)):
        raw = test_client.get("/health?verbose=1").text
    assert "neon.tech" not in raw
    assert "postgres://" not in raw


def test_health_response_carries_process_time_header(test_client):
    response = test_client.get("/health")
    assert float(response.headers["X-Process-Time"]) >= 0


def test_health_verbose_reports_the_live_shadow_run(test_client):
    status = {"ok": True, "enabled": False, "period": 24, "last_reconcile": {"status": "ok"}}
    with patch.object(health_service.DBService, "_get_pool", AsyncMock(return_value=None)), \
         patch.object(health_service.DBService, "get_latest_model_nightly_run", AsyncMock(return_value=None)), \
         patch.object(health_service, "DataProvider") as provider:
        provider.return_value.live_health.return_value = status
        body = test_client.get("/health?verbose=1").json()
    assert body["live"] == status


def test_health_default_response_has_no_live_section(test_client):
    assert "live" not in test_client.get("/health").json()



def test_health_verbose_reports_the_nightly_schedulers_next_attempt(test_client):
    """The nightly scheduler plans from the night's tip-offs, so before its
    first plan there is no next attempt to report; after it, its time."""
    from datetime import datetime, timezone
    from unittest.mock import patch
    from app.services import model_nightly_scheduler

    with patch.object(model_nightly_scheduler, "_next_trigger", None):
        body = test_client.get("/health?verbose=1").json()
    assert body["schedulers"]["nightly_next"] is None
    assert body["schedulers"]["estimator_next"]

    when = datetime(2026, 11, 20, 6, 15, tzinfo=timezone.utc)
    with patch.object(model_nightly_scheduler, "_next_trigger", when):
        body = test_client.get("/health?verbose=1").json()
    assert body["schedulers"]["nightly_next"] == when.isoformat()


# --- Temporary shot-quality source probe (plans/shot_quality_regression_plan.md) ---


def _probe_response(url: str) -> httpx.Response:
    request = httpx.Request("GET", url)
    if "pbpstats" in url:
        return httpx.Response(200, json={"multi_row_table_data": [{"Name": "N. Alexander-Walker", "ShotQualityAvg": 0.561}]},
                              headers={"server": "nginx"}, request=request)
    if "shotqualityleaders" in url:
        return httpx.Response(200, json={"shots": [{"PLAYER_ID": 1629638, "AVGSHOTQUALITY": 0.55}]}, request=request)
    return httpx.Response(403, text="Access Denied", headers={"server": "AkamaiGHost"}, request=request)


@pytest.fixture
def _fresh_probe_cache():
    shot_source_probe._cache.update(at=0.0, result=None)
    yield
    shot_source_probe._cache.update(at=0.0, result=None)


def test_nba_season_string():
    assert shot_source_probe.nba_season_string(2027) == "2026-27"
    assert shot_source_probe.nba_season_string(2030) == "2029-30"


def test_shot_sources_probe_reports_each_source(test_client, _fresh_probe_cache):
    get = AsyncMock(side_effect=lambda url, **kw: _probe_response(url))
    with patch.object(shot_source_probe.httpx.AsyncClient, "get", get):
        body = test_client.get("/health?probe=shot_sources").json()
    assert body["cached"] is False
    assert set(body["sources"]) == {"pbpstats", "nba_ptshots", "nba_shotquality"}
    pbp = body["sources"]["pbpstats"]
    assert pbp["ok"] is True and pbp["rows"] == 1 and pbp["has_shot_quality"] is True
    assert body["sources"]["nba_shotquality"]["has_xfg"] is True
    blocked = body["sources"]["nba_ptshots"]
    assert blocked["ok"] is False and blocked["status_code"] == 403 and blocked["server"] == "AkamaiGHost"
    assert get.await_count == 3


def test_shot_sources_probe_reports_timeouts_without_raising(test_client, _fresh_probe_cache):
    get = AsyncMock(side_effect=httpx.ReadTimeout("timed out"))
    with patch.object(shot_source_probe.httpx.AsyncClient, "get", get):
        response = test_client.get("/health?probe=shot_sources")
    assert response.status_code == 200
    for source in response.json()["sources"].values():
        assert source["ok"] is False
        assert source["error"].startswith("ReadTimeout")


def test_shot_sources_probe_is_cached(test_client, _fresh_probe_cache):
    get = AsyncMock(side_effect=lambda url, **kw: _probe_response(url))
    with patch.object(shot_source_probe.httpx.AsyncClient, "get", get):
        test_client.get("/health?probe=shot_sources")
        second = test_client.get("/health?probe=shot_sources").json()
    assert second["cached"] is True
    assert get.await_count == 3


def test_unknown_probe_falls_back_to_plain_health(test_client):
    body = test_client.get("/health?probe=nope").json()
    assert body["status"] == "healthy"
    assert "sources" not in body
