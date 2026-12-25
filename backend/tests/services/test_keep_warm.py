"""The keep-warm job's rounds (app/services/keep_warm.py)."""
import asyncio
from datetime import date, datetime
from unittest.mock import AsyncMock, patch

import polars as pl
import pytest

from app import main
from app.config import settings
from app.models import StatTimePeriod
from app.services import keep_warm, player_box_store, player_service
from app.utils import background_tasks, data_generation
from app.utils.single_flight import BackingOff, keeping
from tests.services.test_stale_espn_data import mock_data_provider_globally_off, provider  # noqa: F401
from tests.services.test_stale_espn_data import drain

DB = "postgresql://nobody@127.0.0.1:1/none"


@pytest.mark.asyncio
async def test_a_failed_step_does_not_stop_the_others():
    ran = []

    def step(name, error=None):
        async def run():
            ran.append(name)
            if error:
                raise error
        return name, run

    steps = [step("a", RuntimeError("500")), step("b", BackingOff("b")), step("c")]
    with patch.object(keep_warm, "_steps", lambda: steps), \
         patch.object(keep_warm.DataProvider, "has_espn_standings", lambda self: True, create=True):
        await keep_warm.run_round(keep_warm.new_keeper())
    assert ran == ["a", "b", "c"]


@pytest.mark.asyncio
async def test_nothing_runs_before_the_standings_are_in_memory(provider):  # noqa: F811
    """A failed first standings fetch would read the database instead."""
    with patch.object(keep_warm, "_steps", side_effect=AssertionError("no steps")):
        await keep_warm.run_round(keep_warm.new_keeper())
    provider._client.get.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("tip_hours_ago, runs", [
    (-0.1, True),    # tips off in six minutes
    (0.1, False),
    (3.9, False),
    (4.1, True),
    (None, True),    # no schedule in memory yet: the round is what loads it
])
async def test_it_pauses_while_games_are_on(monkeypatch, tip_hours_ago, runs):
    now = 1_800_000_000_000
    tips = None if tip_hours_ago is None else [now - int(tip_hours_ago * 3_600_000)]
    monkeypatch.setattr(keep_warm.freshness, "_now_ms", lambda: now)
    monkeypatch.setattr(keep_warm.freshness, "_tip_times", lambda: tips)
    monkeypatch.setattr(keep_warm.DataProvider, "has_espn_standings", lambda self: True)
    step = AsyncMock()
    monkeypatch.setattr(keep_warm, "_steps", lambda: [("a", step)])
    await keep_warm.run_round(keep_warm.new_keeper())
    assert step.await_count == int(runs)


@pytest.mark.asyncio
async def test_a_new_period_seen_by_the_job_is_written_with_the_next_page(provider):  # noqa: F811
    with keeping(keep_warm.new_keeper()):
        await provider.get_totals_df()
    await drain()
    provider._sync_db_if_needed.assert_not_awaited()
    await provider.get_totals_df()
    await drain()
    provider._sync_db_if_needed.assert_awaited_once()
    await provider.get_totals_df()
    await drain()
    provider._sync_db_if_needed.assert_awaited_once()


@pytest.fixture
def lists_in_memory(monkeypatch):
    """What a page view of the last-7 list leaves behind, with a database configured."""
    monkeypatch.setattr(settings, "database_url", DB)
    monkeypatch.setattr(settings, "db_enabled", True)
    assert settings.active_database_url
    season = player_service.espn_season_string(settings.season_id)
    anchor = date(2026, 12, 23)
    stamp = data_generation.current(data_generation.BOX_SCORES)
    window = StatTimePeriod.resolve_window(
        StatTimePeriod.LAST_7, None, None, settings.season_start, today=anchor)
    player_service.clear_night_caches()
    player_service._season_anchor_cache.update(
        {"season": season, "date": anchor, "ts": datetime.now(), "gen": stamp})
    player_service._preset_agg_cache[StatTimePeriod.LAST_7] = {
        "key": (season, *window), "value": (pl.DataFrame({"gp": [1]}), *window), "ts": datetime.now(), "gen": stamp}
    monkeypatch.setattr(player_box_store, "in_memory", lambda season: True)
    yield
    player_service.clear_night_caches()


def test_a_list_is_built_only_from_rows_in_memory(lists_in_memory, monkeypatch):
    assert player_service.preset_rows_in_memory(StatTimePeriod.LAST_7)
    assert not player_service.preset_rows_in_memory(StatTimePeriod.LAST_30)
    monkeypatch.setattr(player_box_store, "in_memory", lambda season: False)
    assert not player_service.preset_rows_in_memory(StatTimePeriod.LAST_7)


def test_a_box_score_write_stops_the_job_until_the_rows_are_read_again(lists_in_memory):
    data_generation.bump(data_generation.BOX_SCORES)
    assert not player_service.preset_rows_in_memory(StatTimePeriod.LAST_7)


def test_without_a_database_nothing_is_skipped(monkeypatch):
    monkeypatch.setattr(settings, "db_enabled", False)
    assert player_service.preset_rows_in_memory(StatTimePeriod.LAST_7)


def test_steps_needing_unread_rows_are_left_out(monkeypatch):
    monkeypatch.setattr(keep_warm, "preset_rows_in_memory", lambda period: False)
    matchup = keep_warm.get_shared_matchup_service()
    monkeypatch.setattr(matchup, "defense_in_memory", lambda: False, raising=False)
    names = [name for name, _ in keep_warm._steps()]
    assert "players 0" in names and "matchups" not in names
    assert not [n for n in names if n.endswith(" list")]


@pytest.mark.asyncio
@pytest.mark.parametrize("jobs, flag, runs", [(True, True, True), (True, False, False), (False, True, False)])
async def test_the_flags(jobs, flag, runs):
    with patch.object(main.settings, "jobs_enabled", jobs), \
         patch.object(main.settings, "keep_warm_enabled", flag), \
         patch.object(main.settings, "injury_scheduler_enabled", False), \
         patch.object(main.settings, "model_nightly_enabled", False), \
         patch.object(main.settings, "nba_players_refresh_enabled", False), \
         patch.object(main.settings, "adp_scheduler_enabled", False), \
         patch.object(main.settings, "league_activity_warm", False), \
         patch.object(main.estimator_scheduler, "start_scheduler", AsyncMock()):
        if main.settings.jobs_enabled:
            main.start_background_jobs()
        names = {t.get_name() for t in background_tasks._tasks}
        await asyncio.sleep(0)
        await background_tasks.cancel_all()
    assert ("keep-warm" in names) is runs


@pytest.mark.asyncio
async def test_shutdown_in_the_middle_of_a_round(monkeypatch):
    started = asyncio.Event()

    async def hang():
        started.set()
        await asyncio.sleep(3600)

    monkeypatch.setattr(keep_warm.freshness, "PLAYERS", keep_warm.freshness.Limits(0, 3600, 300))
    monkeypatch.setattr(keep_warm.DataProvider, "has_espn_standings", lambda self: True, raising=False)
    monkeypatch.setattr(keep_warm, "_steps", lambda: [("hang", hang)])
    background_tasks.spawn(keep_warm.start(), name="keep-warm")
    await asyncio.wait_for(started.wait(), 1)
    await asyncio.wait_for(background_tasks.cancel_all(), 1)
    assert not background_tasks._tasks
