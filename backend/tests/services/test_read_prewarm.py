"""read_prewarm: the jobs refill the pages' read caches with the page's own
calls, so the first view after a write finds them and reads no database."""

import logging
from datetime import date
from unittest.mock import AsyncMock, patch

import polars as pl
import pytest

from app.models import StatTimePeriod
from app.services import read_prewarm

# Imported before conftest's no_read_prewarm patch replaces them.
from app.services.read_prewarm import _nightly_steps as REAL_NIGHTLY_STEPS
from app.services.read_prewarm import _standings_steps as REAL_STANDINGS_STEPS
from app.services.read_prewarm import _startup_steps as REAL_STARTUP_STEPS
from app.utils import data_generation


@pytest.fixture
def real_steps(monkeypatch):
    monkeypatch.setattr(read_prewarm, "_startup_steps", REAL_STARTUP_STEPS)
    monkeypatch.setattr(read_prewarm, "_nightly_steps", REAL_NIGHTLY_STEPS)
    monkeypatch.setattr(read_prewarm, "_standings_steps", REAL_STANDINGS_STEPS)


@pytest.mark.asyncio
async def test_a_failing_step_is_logged_and_the_rest_still_run(caplog):
    caplog.set_level(logging.INFO, logger="app.services.read_prewarm")
    ran = []

    async def ok(name):
        ran.append(name)

    async def broken():
        raise RuntimeError("db down")

    failed = await read_prewarm._run("a test", [
        ("first", lambda: ok("first")), ("broken", broken), ("last", lambda: ok("last")),
    ])
    assert failed == ["broken"]
    assert ran == ["first", "last"]
    assert "Refilling the broken read cache after a test failed: RuntimeError: db down" in caplog.text
    assert "Read caches refilled after a test" in caplog.text


@pytest.mark.asyncio
async def test_the_nightly_refill_asks_what_the_pages_ask(real_steps):
    """Each page's own read, with the page's arguments: so the cache key is the page's."""
    from app.config import settings
    from app.minigames import leaderboard
    from app.services.db_service import DBService
    from app.services import (
        nba_matchup_service,
        player_box_store,
        player_service,
        surprise_service,
        today_service,
        trend_service,
    )

    windowed = AsyncMock(return_value=(pl.DataFrame(), None, None))
    latest = date(2026, 12, 7)
    trends = trend_service.TrendService()
    trends.prewarm_game_log_inputs = AsyncMock()
    matchups = nba_matchup_service.NbaMatchupService()
    matchups.get_all_def_data = AsyncMock()
    with patch.object(player_service, "compute_windowed_agg", windowed), \
         patch.object(player_box_store, "get_store", AsyncMock()) as store, \
         patch.object(nba_matchup_service, "get_shared_matchup_service", lambda: matchups), \
         patch.object(surprise_service.SurpriseService, "dates", AsyncMock(return_value=[])) as dates, \
         patch.object(surprise_service.SurpriseService, "latest_date", AsyncMock(return_value=latest)), \
         patch.object(surprise_service.SurpriseService, "night", AsyncMock()) as night, \
         patch.object(trend_service, "get_shared_trend_service", lambda: trends), \
         patch.object(today_service.TodayService, "_latest_nightly_run", AsyncMock()) as nightly_run, \
         patch.object(today_service.TodayService, "_recap_night_run", AsyncMock()) as recap_night, \
         patch.object(leaderboard, "refresh_cache", AsyncMock()) as leaderboards, \
         patch.object(today_service.TodayService, "_get_movers", AsyncMock()) as movers, \
         patch.object(today_service.TodayService, "_stored_rank_changes", AsyncMock()) as rank_changes, \
         patch.object(DBService, "get_season_snapshots", AsyncMock()) as snapshots, \
         patch.object(DBService, "get_rankings_over_time", AsyncMock()) as over_time:
        assert await read_prewarm.after_nightly() == []

    assert [c.args[0] for c in windowed.await_args_list] == [
        StatTimePeriod.SEASON, StatTimePeriod.LAST_NIGHT, StatTimePeriod.LAST_7,
        StatTimePeriod.LAST_15, StatTimePeriod.LAST_30,
    ]
    assert all(len(c.args) == 2 and not c.kwargs for c in windowed.await_args_list)   # no custom range
    store.assert_awaited_once()
    assert store.await_args.args[0] == player_box_store.current_season()
    matchups.get_all_def_data.assert_awaited_once_with()
    dates.assert_awaited_once_with()
    night.assert_awaited_once_with(latest)
    trends.prewarm_game_log_inputs.assert_awaited_once_with()
    nightly_run.assert_awaited_once_with()
    recap_night.assert_awaited_once_with()
    leaderboards.assert_awaited_once_with()
    movers.assert_awaited_once_with()
    assert [c.args for c in rank_changes.await_args_list] == [("averages",), ("totals",)]
    snapshots.assert_awaited_once_with(settings.league_id, settings.season_id)
    over_time.assert_awaited_once_with(
        "team_rankings_averages", None, settings.league_id, settings.season_id)


@pytest.mark.asyncio
@pytest.mark.parametrize("refill", [read_prewarm.after_startup, read_prewarm.after_standings])
async def test_after_the_refill_a_date_range_reads_nothing(real_steps, refill):
    from app.config import settings
    from app.services.db_service import DBService, SeasonSnapshots
    from app.services.today_service import TodayService

    async def load(self, league_id, season_id, generation, known_period):
        season = SeasonSnapshots([], generation, known_period)
        DBService._season_snapshots[(league_id, season_id)] = season
        return season

    with patch.object(TodayService, "_get_movers", AsyncMock()), \
         patch.object(TodayService, "_stored_rank_changes", AsyncMock()), \
         patch.object(DBService, "get_rankings_over_time", AsyncMock()), \
         patch.object(DBService, "_load_season_snapshots", autospec=True, side_effect=load) as loads:
        data_generation.bump(data_generation.STANDINGS)
        assert await refill() == []
        assert loads.await_count == 1
        await DBService().get_snapshots_for_date_range(
            date(2026, 1, 1), date(2026, 1, 10), settings.league_id, settings.season_id)
        assert loads.await_count == 1


@pytest.mark.asyncio
async def test_no_surprise_night_is_read_before_any_is_scored(real_steps):
    from app.services import surprise_service
    with patch.object(surprise_service.SurpriseService, "dates", AsyncMock(return_value=[])), \
         patch.object(surprise_service.SurpriseService, "latest_date", AsyncMock(return_value=None)), \
         patch.object(surprise_service.SurpriseService, "night", AsyncMock()) as night:
        steps = dict(read_prewarm._nightly_steps())
        await steps["surprises"]()
    night.assert_not_awaited()


@pytest.mark.asyncio
async def test_after_the_standings_refill_the_today_page_reads_nothing(real_steps):
    from app.services.db_service import DBService
    from app.services.today_service import TodayService, clear_today_hub_cache

    clear_today_hub_cache()
    rows = [{"scoring_period_id": p, "team_id": 1, "team_name": "A", "rk_total": 10.0} for p in (48, 49)]
    two_periods = AsyncMock(return_value=rows)
    snapshots = AsyncMock(return_value=[])
    with patch.object(DBService, "get_latest_two_periods_rankings", two_periods), \
         patch.object(DBService, "get_team_snapshots_for_periods", snapshots):
        data_generation.bump(data_generation.STANDINGS)   # the sync wrote period 49
        assert await read_prewarm.after_standings() == []
        reads = two_periods.await_count + snapshots.await_count
        assert reads > 0
        page = TodayService()
        await page._get_movers()
        await page._stored_rank_changes("averages")
        await page._stored_rank_changes("totals")
        assert two_periods.await_count + snapshots.await_count == reads
    clear_today_hub_cache()


class _TrendDB:
    def __init__(self):
        self.calls = []

    async def get_latest_game_date(self, season):
        return date(2026, 1, 15)

    async def aggregate_shooting_by_player(self, seasons, start=None, end=None):
        self.calls.append(("shooting", tuple(seasons)))
        return pl.DataFrame()

    async def get_usage_components(self, season, start, end):
        self.calls.append(("usage", season))
        return pl.DataFrame()

    async def load_season_box_rows(self, season, since=None):
        return None

    async def get_player_game_log(self, player_id, season, start, end):
        self.calls.append(("game_log", player_id))
        return pl.DataFrame([{
            "player_name": "Klay Thompson", "game_date": date(2026, 1, 14), "matchup": "DAL vs. LAL",
            "p_min": 30.0, "fgm": 5.0, "fga": 10.0, "ftm": 2.0, "fta": 2.0, "fg3m": 3.0, "fg3a": 7.0,
            "pts": 15.0, "reb": 3.0, "ast": 2.0, "stl": 1.0, "blk": 0.0,
            "p_fga": 10.0, "p_fta": 2.0, "p_tov": 1.0, "t_fga": 88.0, "t_fta": 20.0, "t_tov": 12.0, "t_min": 240.0,
        }])


@pytest.mark.asyncio
async def test_after_the_trends_refill_a_default_game_log_reads_only_its_player():
    from app.services import trend_service
    from app.services.player_service import clear_night_caches

    clear_night_caches()
    svc = trend_service.TrendService()
    svc._db = _TrendDB()
    await svc.prewarm_game_log_inputs()
    kinds = sorted(kind for kind, _ in svc._db.calls)
    assert kinds == ["shooting", "shooting", "usage"]   # prior seasons, this season, usage
    svc._db.calls.clear()

    assert await svc.get_player_game_log(1) is not None   # the route's defaults
    assert svc._db.calls == [("game_log", 1)]
    clear_night_caches()


def test_the_routes_and_the_refill_share_one_trend_service():
    from app.routes import trends
    from app.services.trend_service import get_shared_trend_service
    assert trends._trend_service is get_shared_trend_service()


def test_without_an_event_loop_the_standings_refill_does_nothing():
    with patch.object(read_prewarm.background_tasks, "spawn") as spawn:
        read_prewarm.after_standings_in_background()
    spawn.assert_not_called()
