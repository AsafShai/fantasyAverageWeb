"""A failed read must not be kept as if it were the answer."""
from datetime import date, datetime, timedelta
from unittest.mock import AsyncMock

import pytest

from app.config import settings
from app.services import player_service as ps
from app.services.nba_stats_service import NBAStatsService
from app.services.roster_day_service import RosterDayService
from app.utils import data_generation

SEASON = "2025-26"


@pytest.mark.asyncio
async def test_latest_game_date_keeps_the_last_good_one_when_the_read_fails(monkeypatch):
    monkeypatch.setattr(settings, "season_start", date(2020, 1, 1))
    db = AsyncMock()
    db.get_latest_game_date = AsyncMock(side_effect=[date(2026, 1, 10), None, date(2026, 1, 11)])
    assert await ps.get_season_anchor_date(SEASON, db) == date(2026, 1, 10)
    data_generation.bump(data_generation.BOX_SCORES)
    assert await ps.get_season_anchor_date(SEASON, db) == date(2026, 1, 10)   # read failed
    ps._season_anchor_cache["ts"] -= timedelta(minutes=6)
    assert await ps.get_season_anchor_date(SEASON, db) == date(2026, 1, 11)


@pytest.mark.asyncio
async def test_missing_game_date_is_asked_again_soon_once_the_season_runs(monkeypatch):
    monkeypatch.setattr(settings, "season_start", date(2020, 1, 1))
    db = AsyncMock()
    db.get_latest_game_date = AsyncMock(side_effect=[None, date(2026, 1, 11)])
    await ps.get_season_anchor_date(SEASON, db)
    ps._season_anchor_cache["ts"] -= timedelta(minutes=6)
    assert await ps.get_season_anchor_date(SEASON, db) == date(2026, 1, 11)


@pytest.mark.asyncio
async def test_failed_game_days_keep_the_last_good_counts_and_retry_soon():
    service = NBAStatsService()
    service._fetch_nba_game_days = AsyncMock(side_effect=[(40, 130), None, (41, 129)])
    assert await service.get_nba_game_days_remaining(2027) == 130
    service._game_days_cache["ts"] = datetime.now() - timedelta(minutes=31)
    assert await service.get_nba_game_days_remaining(2027) == 130   # fetch failed
    service._game_days_cache["ts"] -= timedelta(minutes=3)
    assert await service.get_nba_game_days_remaining(2027) == 129


@pytest.mark.asyncio
async def test_saved_past_day_that_cannot_be_read_comes_from_espn():
    service = RosterDayService()
    row = (7, "A", "PG", 1, "PG", None)
    move = ("tx", "FREEAGENT", datetime(2026, 1, 5), [])
    service._db = AsyncMock()
    service._db.get_saved_roster_periods = AsyncMock(side_effect=lambda periods, *_: set(periods))
    service._db.get_roster_day_rows = AsyncMock(return_value=[])      # what a failed read returns
    service._db.get_roster_moves = AsyncMock(return_value=None)
    service._fetch_roster = AsyncMock(return_value=[row])
    service._get = AsyncMock(return_value={})
    from app.services import roster_day_service as rds
    from unittest.mock import patch
    with patch.object(rds, "parse_transactions", return_value=[move]):
        assert await service._team_roster(5, 1, live=False) == [row]
        assert {tx["scoring_period_id"] for tx in await service._moves_around(5, 20, 20)} == {4, 5, 6}
    service._db.save_roster_day.assert_not_awaited()
    service._db.save_roster_moves.assert_not_awaited()
