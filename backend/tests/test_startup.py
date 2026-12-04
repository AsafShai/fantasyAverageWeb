from datetime import date
from unittest.mock import AsyncMock, patch

import pytest

from app import main


@pytest.mark.asyncio
async def test_derive_season_start_prefers_pro_team_schedules():
    with patch.object(
        main.schedule_service, "get_season_start_date", AsyncMock(return_value=date(2026, 10, 20))
    ), patch.object(main.NBAStatsService, "get_regular_season_start_date", AsyncMock()) as binary_search:
        assert await main.derive_season_start() == date(2026, 10, 20)

    binary_search.assert_not_awaited()


@pytest.mark.asyncio
async def test_derive_season_start_falls_back_to_the_scoreboard_search():
    with patch.object(
        main.schedule_service, "get_season_start_date", AsyncMock(return_value=None)
    ), patch.object(
        main.NBAStatsService,
        "get_regular_season_start_date",
        AsyncMock(return_value=date(2026, 10, 21)),
    ):
        assert await main.derive_season_start() == date(2026, 10, 21)


@pytest.mark.asyncio
async def test_derive_season_start_returns_none_when_both_sources_fail():
    with patch.object(
        main.schedule_service, "get_season_start_date", AsyncMock(return_value=None)
    ), patch.object(
        main.NBAStatsService, "get_regular_season_start_date", AsyncMock(return_value=None)
    ):
        assert await main.derive_season_start() is None


@pytest.mark.asyncio
async def test_lifespan_keeps_schedulers_referenced_and_cancels_them_on_shutdown():
    """Schedulers are spawned through background_tasks (strong refs, crash
    logging) and are cancelled on shutdown instead of being left dangling."""
    import asyncio
    from app.utils import background_tasks

    started = []

    def fake_scheduler(name):
        async def run():
            started.append(name)
            await asyncio.Event().wait()
        return run

    with patch.object(main, "derive_season_start", AsyncMock(return_value=None)), \
         patch.object(main.schedule_service, "get_season_end_date", AsyncMock(return_value=None)), \
         patch.object(main.injury_service, "initialize", AsyncMock()), \
         patch.object(main.injury_service, "start_scheduler", fake_scheduler("injury")), \
         patch.object(main.estimator_scheduler, "start_scheduler", fake_scheduler("estimator")), \
         patch.object(main.model_nightly_scheduler, "start_scheduler", fake_scheduler("nightly")), \
         patch.object(main.nba_players_scheduler, "start_scheduler", fake_scheduler("players")), \
         patch.object(main.adp_snapshot_scheduler, "start_scheduler", fake_scheduler("adp")), \
         patch.object(main.LiveProjectionService, "warm", lambda self: fake_scheduler("model-warm")()), \
         patch.object(main.RosterStintsService, "rebuild_if_empty", lambda self: fake_scheduler("roster-stints")()), \
         patch.object(main.settings, "injury_scheduler_enabled", True), \
         patch.object(main.settings, "model_nightly_enabled", True), \
         patch.object(main.settings, "nba_players_refresh_enabled", True), \
         patch.object(main.settings, "adp_scheduler_enabled", True), \
         patch.object(main.DataProvider, "close", AsyncMock()), \
         patch.object(main.NBAStatsService, "close", AsyncMock()):
        async with main.lifespan(main.app):
            await asyncio.sleep(0)
            names = {t.get_name() for t in background_tasks._tasks}
            assert {"injury-scheduler", "estimator-scheduler",
                    "model-nightly-scheduler", "nba-players-scheduler",
                    "adp-snapshot-scheduler", "projection-model-warm", "roster-stints-initial"} <= names
            tasks = list(background_tasks._tasks)

    assert sorted(started) == ["adp", "estimator", "injury", "model-warm", "nightly", "players", "roster-stints"]
    assert all(t.cancelled() for t in tasks)
    assert not background_tasks._tasks


@pytest.mark.asyncio
async def test_lifespan_skips_adp_scheduler_when_disabled():
    import asyncio
    from app.utils import background_tasks

    adp_start = AsyncMock()
    with patch.object(main, "derive_season_start", AsyncMock(return_value=None)), \
         patch.object(main.schedule_service, "get_season_end_date", AsyncMock(return_value=None)), \
         patch.object(main.injury_service, "initialize", AsyncMock()), \
         patch.object(main.settings, "injury_scheduler_enabled", False), \
         patch.object(main.settings, "model_nightly_enabled", False), \
         patch.object(main.settings, "nba_players_refresh_enabled", False), \
         patch.object(main.settings, "adp_scheduler_enabled", False), \
         patch.object(main.estimator_scheduler, "start_scheduler", AsyncMock()), \
         patch.object(main.adp_snapshot_scheduler, "start_scheduler", adp_start), \
         patch.object(main.LiveProjectionService, "warm", AsyncMock()), \
         patch.object(main.DataProvider, "close", AsyncMock()), \
         patch.object(main.NBAStatsService, "close", AsyncMock()):
        async with main.lifespan(main.app):
            await asyncio.sleep(0)
            names = {t.get_name() for t in background_tasks._tasks}
            assert "adp-snapshot-scheduler" not in names

    adp_start.assert_not_called()


def test_app_import_does_not_load_pdfminer():
    """The injury report is parsed with pypdfium2; pdfplumber/pdfminer cost
    ~12 MB RSS and ~0.3 CPU-s per parse on the 512 MB / 0.15 CPU host."""
    import subprocess
    import sys
    from pathlib import Path

    code = (
        "import sys, app.main; "
        "print(sorted(m for m in sys.modules if m.split('.')[0] in ('pdfplumber', 'pdfminer')))"
    )
    out = subprocess.run(
        [sys.executable, "-c", code],
        cwd=Path(__file__).parents[1], capture_output=True, text=True, check=True,
    ).stdout.strip().splitlines()[-1]
    assert out == "[]"


@pytest.mark.asyncio
async def test_jobs_disabled_starts_no_scheduled_job():
    """JOBS_ENABLED=false (staging) overrides every per-job flag."""
    import asyncio
    from app.utils import background_tasks

    started = []

    def fake_scheduler(name):
        async def run():
            started.append(name)
            await asyncio.Event().wait()
        return run

    with patch.object(main, "derive_season_start", AsyncMock(return_value=None)), \
         patch.object(main.schedule_service, "get_season_end_date", AsyncMock(return_value=None)), \
         patch.object(main.injury_service, "initialize", AsyncMock()), \
         patch.object(main.injury_service, "start_scheduler", fake_scheduler("injury")), \
         patch.object(main.estimator_scheduler, "start_scheduler", fake_scheduler("estimator")), \
         patch.object(main.model_nightly_scheduler, "start_scheduler", fake_scheduler("nightly")), \
         patch.object(main.nba_players_scheduler, "start_scheduler", fake_scheduler("players")), \
         patch.object(main.adp_snapshot_scheduler, "start_scheduler", fake_scheduler("adp")), \
         patch.object(main.LiveProjectionService, "warm", lambda self: fake_scheduler("model-warm")()), \
         patch.object(main.RosterStintsService, "rebuild_if_empty", lambda self: fake_scheduler("roster-stints")()), \
         patch.object(main.settings, "jobs_enabled", False), \
         patch.object(main.settings, "injury_scheduler_enabled", True), \
         patch.object(main.settings, "model_nightly_enabled", True), \
         patch.object(main.settings, "nba_players_refresh_enabled", True), \
         patch.object(main.settings, "adp_scheduler_enabled", True), \
         patch.object(main.settings, "league_activity_warm", True), \
         patch.object(main.DataProvider, "close", AsyncMock()), \
         patch.object(main.NBAStatsService, "close", AsyncMock()):
        async with main.lifespan(main.app):
            await asyncio.sleep(0)
            names = {t.get_name() for t in background_tasks._tasks}
            assert not names & {"injury-scheduler", "estimator-scheduler", "model-nightly-scheduler",
                                "nba-players-scheduler", "adp-snapshot-scheduler",
                                "roster-stints-initial", "league-activity-warm"}

    assert started == ["model-warm"]
