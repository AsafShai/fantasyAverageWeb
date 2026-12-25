import time
from datetime import date, timedelta
from unittest.mock import AsyncMock

import pytest

from app.config import settings
from app.services import box_score_value_service as values
from app.services import roster_day_service, surprise_service
from app.services.league_activity_service import LeagueActivityService

FIRST_DAY = date(2026, 10, 20)
PLAYER, LIVE_FROM = 7, 10
# period -> {team_id: [(player_id, lineup slot id)]}
NIGHTS = {
    1: {1: [(PLAYER, 0)]},                  # PG
    2: {1: [(PLAYER, 12)]},                 # bench
    3: {1: [], 2: [(PLAYER, 13)]},          # traded: now on team 2's IR
    4: {1: [(8, 0)]},                       # not on any roster
    LIVE_FROM: {1: [(PLAYER, 11)]},
}
PAIRS = [(1, 1), (1, 2), (1, 3), (2, 3), (1, 4), (1, LIVE_FROM)]


def payload(period):
    return {"seasonId": settings.season_id, "teams": [
        {"id": team, "roster": {"entries": [{"playerId": p, "lineupSlotId": s} for p, s in rows]}}
        for team, rows in NIGHTS[period].items()
    ]}


class Rosters:
    """Today's path, over the same ESPN lineups."""

    def __init__(self, failing=()):
        self.calls, self.failing = [], set(failing)

    async def _team_roster(self, period, team_id, live):
        self.calls.append((team_id, period))
        if (team_id, period) in self.failing:
            raise RuntimeError("down")
        rows = roster_day_service.parse_roster_payload(payload(period), period, settings.season_id)
        return [r[1:] for r in rows if r[0] == team_id]


@pytest.fixture(autouse=True)
def rosters(monkeypatch):
    values.clear_box_score_value_cache()
    fake = Rosters()
    monkeypatch.setattr(roster_day_service, "get_roster_day_service", lambda: fake)
    monkeypatch.setattr(surprise_service.schedule_service, "get_season_start_date",
                        AsyncMock(return_value=FIRST_DAY))
    # The lookup must only read what is already held.
    monkeypatch.setattr(values, "_roster_on", AsyncMock(side_effect=AssertionError("read a night")))
    monkeypatch.setattr(values, "fantasy_roster_for", AsyncMock(side_effect=AssertionError("asked ESPN")))
    yield fake
    values.clear_box_score_value_cache()


def warm(expires_in=60.0):
    for period in NIGHTS:
        key = (FIRST_DAY + timedelta(days=period - 1)).isoformat()
        now = time.monotonic()
        values._roster_cache[key] = (now + expires_in, (now, surprise_service._parse_roster(payload(period))))


async def slots():
    return await LeagueActivityService()._lineup_slots(PLAYER, PAIRS, LIVE_FROM)


EXPECTED = {(1, 1): "PG", (1, 2): "BE", (1, 3): None, (2, 3): "IR", (1, 4): None, (1, LIVE_FROM): "UTIL"}


@pytest.mark.asyncio
async def test_cold_cache_reads_every_team_day(rosters):
    assert await slots() == EXPECTED
    assert sorted(rosters.calls) == sorted(PAIRS)


@pytest.mark.asyncio
async def test_warm_cache_answers_past_days_on_his_team_only(rosters):
    warm()
    assert await slots() == EXPECTED
    # Traded away (1, 3), absent (1, 4) and the live day still take today's path.
    assert sorted(rosters.calls) == [(1, 3), (1, 4), (1, LIVE_FROM)]


@pytest.mark.asyncio
async def test_expired_nights_are_read_again(rosters):
    warm(expires_in=-1.0)
    assert await slots() == EXPECTED
    assert sorted(rosters.calls) == sorted(PAIRS)


@pytest.mark.asyncio
async def test_failed_day_is_still_left_out(rosters):
    warm()
    rosters.failing = {(1, 4)}
    assert await slots() == {k: v for k, v in EXPECTED.items() if k != (1, 4)}
