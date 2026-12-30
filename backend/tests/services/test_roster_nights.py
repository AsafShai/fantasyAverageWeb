"""The numbers under the dates on the team page's date strip, and the usage on
its past nights."""
from datetime import date
from unittest.mock import AsyncMock, MagicMock, patch

import polars as pl
import pytest

from app.config import settings
from app.exceptions import DataSourceError, ResourceNotFoundError
from app.services import roster_day_service, roster_nights_service as svc
from tests.services.test_player_box_store import _store

SEASON_START = date(2026, 10, 20)
LAL, BOS, MIA = 13, 2, 14


def _schedule(games: dict[int, list[int]]) -> dict:
    return {"settings": {"proTeams": [
        {"id": team, "proGamesByScoringPeriod": {**{str(p): [{"id": p}] for p in periods}, "99": []}}
        for team, periods in games.items()
    ]}}


def test_game_periods_skips_days_without_a_game():
    assert svc.game_periods(_schedule({LAL: [1, 3], BOS: []})) == {LAL: {1, 3}, BOS: set()}


def test_night_counts_players_with_a_game_and_either_side_of_a_back_to_back():
    periods = {LAL: {4, 5}, BOS: {5, 7}, MIA: {6}}
    assert svc.night_counts([LAL, LAL, BOS, MIA, None], 5, periods) == (3, 2)
    assert svc.night_counts([LAL], 4, periods) == (1, 1)
    assert svc.night_counts([MIA], 5, periods) == (0, 0)


def test_nba_team_follows_a_trade():
    rows = [(date(2026, 11, 1), LAL), (date(2026, 11, 5), LAL), (date(2026, 12, 2), BOS)]
    assert svc.nba_team_on(date(2026, 10, 25), rows, MIA) == LAL      # before his first box score
    assert svc.nba_team_on(date(2026, 11, 20), rows, MIA) == LAL
    assert svc.nba_team_on(date(2026, 12, 2), rows, MIA) == BOS
    assert svc.nba_team_on(date(2026, 12, 2), [], MIA) == MIA          # never in a box score: his team now
    assert svc.nba_team_on(date(2026, 12, 2), [], None) is None


def test_box_store_lists_a_players_nba_teams_oldest_first():
    store = _store()
    player = int(store.players["player_id"][0])
    rows = store.nba_teams(player)
    assert rows and [d for d, _ in rows] == sorted(d for d, _ in rows)
    assert store.nba_teams(-1) == []


@pytest.mark.asyncio
async def test_only_past_nights_in_memory_are_listed(monkeypatch):
    provider = MagicMock()
    provider.get_team_names = AsyncMock(return_value=[{"team_id": 1, "team_name": "A"}])
    provider.get_pro_team_schedules = AsyncMock(return_value=_schedule({LAL: [1, 2], BOS: [2, 4]}))
    provider.get_players_df = AsyncMock(return_value=pl.DataFrame({
        "player_id": [10, 11, 12], "Pro Team": ["LAL", "BOS", "FA"]}))
    mine, other = {"team_id": 1, "slot": "PG"}, {"team_id": 2, "slot": "PG"}
    held = {date(2026, 10, 20): {10: mine, 11: other}, date(2026, 10, 21): {10: mine, 11: mine, 12: mine},
            date(2026, 10, 23): {11: mine}}
    monkeypatch.setattr(settings, "season_end", None)
    with patch.object(svc, "get_data_provider", return_value=provider), \
         patch.object(svc.schedule_service, "get_season_start_date", AsyncMock(return_value=SEASON_START)), \
         patch.object(svc.player_box_store, "get_store", AsyncMock(return_value=None)), \
         patch.object(svc, "eastern_today", return_value=date(2026, 10, 23)), \
         patch.object(svc, "cached_roster", side_effect=held.get), \
         patch.object(svc, "read_missing_nights", return_value=True) as read:
        result = await svc.get_roster_nights(1)
        with pytest.raises(ResourceNotFoundError):
            await svc.get_roster_nights(9)
    # Oct 22 is not in memory; Oct 23 is today.
    assert [(n.date, n.play, n.b2b) for n in result.nights] == [
        (date(2026, 10, 20), 1, 1), (date(2026, 10, 21), 2, 1)]
    # The missing one is being read, and the page is told to ask again.
    assert result.loading is True
    read.assert_called_once_with(SEASON_START)


@pytest.mark.asyncio
@pytest.mark.parametrize("held, asks", [({}, True), ({date(2026, 10, 20): {}}, True),
                                        ({date(2026, 10, 20): {10: {"team_id": 1, "slot": "PG"}}}, False)])
async def test_missing_nights_are_read_only_when_there_are_any(monkeypatch, held, asks):
    provider = MagicMock()
    provider.get_team_names = AsyncMock(return_value=[{"team_id": 1, "team_name": "A"}])
    provider.get_pro_team_schedules = AsyncMock(return_value=_schedule({LAL: [1]}))
    provider.get_players_df = AsyncMock(return_value=pl.DataFrame({"player_id": [10], "Pro Team": ["LAL"]}))
    monkeypatch.setattr(settings, "season_end", None)
    with patch.object(svc, "get_data_provider", return_value=provider), \
         patch.object(svc.schedule_service, "get_season_start_date", AsyncMock(return_value=SEASON_START)), \
         patch.object(svc.player_box_store, "get_store", AsyncMock(return_value=None)), \
         patch.object(svc, "eastern_today", return_value=date(2026, 10, 21)), \
         patch.object(svc, "cached_roster", side_effect=held.get), \
         patch.object(svc, "read_missing_nights", return_value=True) as read:
        result = await svc.get_roster_nights(1)
    assert result.loading is asks
    assert read.called is asks


@pytest.mark.asyncio
async def test_usage_of_a_night_comes_from_the_box_scores():
    service = roster_day_service.RosterDayService()
    games = pl.DataFrame({"player_id": [10, 11], "p_min": [30.0, 20.0], "p_fga": [15.0, 5.0], "p_fta": [5.0, 0.0],
                          "p_tov": [2.0, 1.0], "t_fga": [90.0, 90.0], "t_fta": [20.0, 20.0], "t_tov": [12.0, 12.0],
                          "t_min": [240.0, 240.0]})
    store = roster_day_service.player_box_store
    with patch.object(store, "usage_components", AsyncMock(return_value=games)) as read:
        assert await service._usage(date(2026, 11, 4)) == {10: 27.7, 11: 13.0}
        assert read.call_args.args[1:3] == (date(2026, 11, 4), date(2026, 11, 4))
    with patch.object(store, "usage_components", AsyncMock(return_value=pl.DataFrame())):
        assert await service._usage(date(2026, 11, 4)) == {}
    with patch.object(store, "usage_components", AsyncMock(side_effect=DataSourceError("down"))):
        assert await service._usage(date(2026, 11, 4)) == {}
