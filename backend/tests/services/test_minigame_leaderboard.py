"""Leaderboard saving: a score is stored or the player is told it wasn't."""

from datetime import datetime, timedelta, timezone

import pytest

from app.exceptions import DataSourceError
from app.minigames import leaderboard as lb
from app.services.db_service import DBService

T0 = datetime(2026, 12, 1, tzinfo=timezone.utc)


class FakeTable:
    """Stands in for the pool, its connection and the transaction."""

    def __init__(self, scores=(), game="who-he-play-for", fail_on=None):
        self.rows = [
            {"id": i + 1, "game_slug": game, "display_name": f"p{i + 1}", "best_streak": s,
             "hints_used": None, "achieved_at": T0 + timedelta(days=i)}
            for i, s in enumerate(scores)
        ]
        self.fail_on = fail_on

    def acquire(self):
        return self

    transaction = acquire

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False

    async def fetch(self, _sql, game):
        if self.fail_on == "fetch":
            raise ConnectionResetError("gone")
        rows = [lb.LeaderboardEntry(**r) for r in self.rows if r["game_slug"] == game]
        return [vars(r) for r in lb.rank_rows(rows, game)[:lb.TOP_N]]

    async def execute(self, _sql, game, name, streak, hints):
        if self.fail_on == "execute":
            raise ConnectionResetError("gone")
        self.rows.append({"id": len(self.rows) + 1, "game_slug": game, "display_name": name,
                          "best_streak": streak, "hints_used": hints, "achieved_at": T0 + timedelta(days=99)})


@pytest.fixture(autouse=True)
def _empty_memory(monkeypatch):
    monkeypatch.setattr(lb, "_mem_rows", [])


@pytest.fixture
def use_db(monkeypatch):
    def use(pool, configured=True):
        async def get_pool(_self):
            return pool
        monkeypatch.setattr(DBService, "_get_pool", get_pool)
        monkeypatch.setattr(DBService, "is_configured", staticmethod(lambda: configured))
        return pool
    return use


@pytest.mark.asyncio
async def test_score_is_saved_and_returned_ranked(use_db):
    table = use_db(FakeTable([12, 9]))
    rows = await lb.submit_score("who-he-play-for", "  New   Name ", 10)
    assert [(r["rank"], r["displayName"], r["bestStreak"]) for r in rows] == [
        (1, "p1", 12), (2, "New Name", 10), (3, "p2", 9)]
    assert len(table.rows) == 3


@pytest.mark.asyncio
async def test_a_score_pushed_out_of_the_top_five_is_kept(use_db):
    table = use_db(FakeTable([50, 40, 30, 20, 10]))
    rows = await lb.submit_score("who-he-play-for", "new", 25)
    assert [r["bestStreak"] for r in rows] == [50, 40, 30, 25, 20]
    assert len(table.rows) == 6


@pytest.mark.asyncio
async def test_a_score_below_the_top_five_is_refused_and_not_stored(use_db):
    table = use_db(FakeTable([50, 40, 30, 20, 10]))
    with pytest.raises(ValueError, match="does not qualify"):
        await lb.submit_score("who-he-play-for", "new", 9)
    assert len(table.rows) == 5


@pytest.mark.asyncio
async def test_fewer_hints_win_a_tie_only_in_games_with_hints(use_db):
    table = use_db(FakeTable())
    for name, hints in (("three", 3), ("one", 1)):
        rows = await lb.submit_score("hangman", name, 4, hints)
    assert [(r["displayName"], r["hintsUsed"]) for r in rows] == [("one", 1), ("three", 3)]
    rows = await lb.submit_score("now-you-see-me", "x", 4, 3)
    assert "hintsUsed" not in rows[0] and table.rows[-1]["hints_used"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("pool", [None, FakeTable(fail_on="fetch"), FakeTable([5], fail_on="execute")],
                         ids=["no connection", "read fails", "write fails"])
async def test_database_down_says_so_instead_of_keeping_the_score_in_memory(use_db, pool):
    use_db(pool)
    with pytest.raises(DataSourceError):
        await lb.submit_score("who-he-play-for", "new", 10)
    assert lb._mem_rows == []


@pytest.mark.asyncio
async def test_database_down_still_offers_the_name_form(use_db):
    use_db(None)
    assert await lb.check_qualifies("who-he-play-for", 3) is True
    assert await lb.check_qualifies("who-he-play-for", 0) is False


@pytest.mark.asyncio
async def test_server_without_a_database_keeps_scores_in_memory(use_db):
    use_db(None, configured=False)
    for streak in (3, 8, 5, 6, 7, 4):
        rows = await lb.submit_score("who-he-play-for", f"s{streak}", streak)
    assert [r["bestStreak"] for r in rows] == [8, 7, 6, 5, 4]
    assert await lb.get_top5("who-he-play-for") == rows
    assert await lb.check_qualifies("who-he-play-for", 3) is False
