"""Maximum ages of saved ESPN data: what counts as a game being on."""
from datetime import datetime, timezone

import pytest

from app.services import freshness
from app.services.cache_manager import CacheManager

TIP = datetime(2026, 12, 23, 0, 30, tzinfo=timezone.utc).timestamp()   # 7:30 pm ET
NEXT_TIP = TIP + 24 * 3600
HOUR = 3600


@pytest.fixture
def at(monkeypatch):
    def games(*tips):
        return {"settings": {"proTeams": [{"proGamesByScoringPeriod": {
            str(i): [{"id": i, "date": int(t * 1000)}] for i, t in enumerate(tips, 1)}}]}}

    monkeypatch.setattr(CacheManager(), "pro_team_schedules_cache",
                        {"etag": None, "data": games(TIP, NEXT_TIP), "fetched_at": 0.0})
    return lambda moment: monkeypatch.setattr(freshness, "_now_ms", lambda: moment * 1000)


def test_games_are_on_from_the_tip_until_four_hours_after(at):
    at(TIP - 60)
    assert not freshness.games_on_since(HOUR)
    at(TIP)
    assert freshness.games_on_since(1)
    at(TIP + 3.9 * HOUR)
    assert freshness.games_on_since(1)
    at(TIP + 4.5 * HOUR)
    assert not freshness.games_on_since(60)


def test_a_copy_taken_mid_game_never_counts_as_quiet(at):
    at(TIP + 6 * HOUR)
    assert freshness.games_on_since(3 * HOUR)       # saved three hours after the tip
    assert freshness.STANDINGS.max_age_s(3 * HOUR) == freshness.STANDINGS.games_s
    assert not freshness.games_on_since(1 * HOUR)


def test_without_a_schedule_games_are_assumed_on(monkeypatch):
    monkeypatch.setattr(CacheManager(), "pro_team_schedules_cache", {"etag": None, "data": None, "fetched_at": 0.0})
    assert freshness.games_on_since(1)
    assert freshness.PLAYERS.max_age_s(1) == freshness.PLAYERS.games_s


def test_standings_are_settled_only_after_espns_overnight_run(at):
    at(TIP + 10 * HOUR)
    assert freshness.standings_limits(int((TIP - HOUR) * 1000)) is freshness.STANDINGS_PENDING
    assert freshness.standings_limits(None) is freshness.STANDINGS_PENDING
    assert freshness.standings_limits(int((TIP + 7 * HOUR) * 1000)) is freshness.STANDINGS


def test_injury_status_is_never_served_stale_while_games_are_on(monkeypatch):
    monkeypatch.setattr(freshness, "games_on_since", lambda age_s: True)
    for limits in (freshness.PLAYERS, freshness.PLAYERS_LIST, freshness.MATCHUPS):
        assert limits.max_age_s(1) == limits.fresh_s == 5 * 60
