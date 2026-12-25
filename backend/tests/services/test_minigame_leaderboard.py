"""Leaderboard saving: a score is stored or the player is told it wasn't."""

import asyncio
import time
from datetime import datetime, timedelta, timezone

import pytest

from app.exceptions import DataSourceError
from app.minigames import GAME_SLUGS
from app.minigames import leaderboard as lb
from app.services import read_prewarm

# Imported before conftest's no_read_prewarm patch replaces it.
from app.services.read_prewarm import _nightly_steps as REAL_NIGHTLY_STEPS
from app.utils import data_generation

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
        class FakeDB:
            async def _get_pool(self):
                return pool

            @staticmethod
            def is_configured():
                return configured

        monkeypatch.setattr(lb, "DBService", FakeDB)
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


# The top kept in memory between submits.

GAME = "who-he-play-for"
HIGH = [50, 40, 30, 20, 10]


class CountingTable(FakeTable):
    """Counts the SELECTs. ``hold(call)`` pauses that SELECT (1 = the first)
    after it has read its rows, until ``release`` is set."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.reads = 0
        self.held_call = None

    def hold(self, call):
        self.held_call, self.reached, self.release = call, asyncio.Event(), asyncio.Event()

    async def fetch(self, sql, game):
        self.reads += 1
        call = self.reads
        rows = await super().fetch(sql, game)
        if call == self.held_call:
            self.reached.set()
            await self.release.wait()
        return rows


def streaks(rows):
    return [r["bestStreak"] for r in rows]


@pytest.mark.asyncio
@pytest.mark.parametrize("scores", [HIGH, []], ids=["full board", "empty board"])
async def test_a_board_already_read_is_served_without_a_query(use_db, scores):
    table = use_db(CountingTable(scores))
    first = await lb.get_top5(GAME)
    assert await lb.get_top5(GAME) == first
    assert await lb.check_qualifies(GAME, 9) is (not scores)
    assert await lb.check_qualifies(GAME, 60) is True
    assert streaks(first) == scores and table.reads == 1


@pytest.mark.asyncio
async def test_after_a_submit_the_board_is_read_from_the_database(use_db):
    table = use_db(CountingTable([12, 9]))
    await lb.get_top5(GAME)
    await lb.submit_score(GAME, "new", 10)
    reads = table.reads
    assert streaks(await lb.get_top5(GAME)) == [12, 10, 9]
    assert table.reads == reads + 1   # the submit's own rows were not kept


@pytest.mark.asyncio
async def test_two_overlapping_submits_leave_the_right_board(use_db):
    """The first submit read its answer before the second saved, and ends last."""
    table = use_db(CountingTable([12]))
    table.hold(2)   # the first submit's second SELECT, the rows it returns
    first = asyncio.create_task(lb.submit_score(GAME, "a", 20))
    await table.reached.wait()
    await lb.submit_score(GAME, "b", 30)
    table.release.set()
    assert streaks(await first) == [20, 12]
    assert streaks(await lb.get_top5(GAME)) == [30, 20, 12]


@pytest.mark.asyncio
async def test_a_read_that_straddles_a_submit_is_not_kept(use_db):
    table = use_db(CountingTable([12]))
    table.hold(1)
    straddling = asyncio.create_task(lb.get_top5(GAME))
    await table.reached.wait()
    await lb.submit_score(GAME, "new", 20)
    table.release.set()
    assert streaks(await straddling) == [12]
    assert streaks(await lb.get_top5(GAME)) == [20, 12]


@pytest.mark.asyncio
async def test_the_submit_check_reads_the_database_and_a_refusal_drops_the_cache(use_db):
    table = use_db(CountingTable([50, 40, 30, 20]))
    assert await lb.check_qualifies(GAME, 5) is True
    table.rows += CountingTable(HIGH).rows[-1:]   # saved by another process
    assert await lb.check_qualifies(GAME, 5) is True   # still the cached board
    with pytest.raises(ValueError, match="does not qualify"):
        await lb.submit_score(GAME, "new", 5)
    assert await lb.check_qualifies(GAME, 5) is False


@pytest.mark.asyncio
@pytest.mark.parametrize("fail_on", ["fetch", "execute"])
async def test_a_failed_submit_drops_the_cache(use_db, fail_on):
    table = use_db(CountingTable([12]))
    await lb.get_top5(GAME)
    table.fail_on = fail_on
    with pytest.raises(DataSourceError):
        await lb.submit_score(GAME, "new", 20)
    table.fail_on = None
    reads = table.reads
    await lb.get_top5(GAME)
    assert table.reads == reads + 1


@pytest.mark.asyncio
async def test_a_cancelled_submit_drops_the_cache(use_db):
    table = use_db(CountingTable([12]))
    await lb.get_top5(GAME)
    table.hold(3)   # saved, then cancelled while reading the new top
    submit = asyncio.create_task(lb.submit_score(GAME, "new", 20))
    await table.reached.wait()
    submit.cancel()
    with pytest.raises(asyncio.CancelledError):
        await submit
    assert streaks(await lb.get_top5(GAME)) == [20, 12]


@pytest.mark.asyncio
async def test_a_failed_read_is_not_kept(use_db):
    table = use_db(CountingTable([12], fail_on="fetch"))
    with pytest.raises(DataSourceError):
        await lb.get_top5(GAME)
    assert await lb.check_qualifies(GAME, 1) is True
    table.fail_on = None
    assert streaks(await lb.get_top5(GAME)) == [12]


@pytest.mark.asyncio
async def test_a_board_past_the_age_cap_is_read_again(use_db, monkeypatch):
    table = use_db(CountingTable(HIGH))
    await lb.get_top5(GAME)
    del table.rows[0]   # by hand
    now = time.monotonic()
    monkeypatch.setattr(data_generation.time, "monotonic", lambda: now + data_generation.MAX_AGE_S - 60)
    assert streaks(await lb.get_top5(GAME)) == HIGH
    monkeypatch.setattr(data_generation.time, "monotonic", lambda: now + data_generation.MAX_AGE_S + 60)
    assert streaks(await lb.get_top5(GAME)) == HIGH[1:]


@pytest.mark.asyncio
async def test_a_submit_to_one_game_keeps_the_others_cached(use_db):
    table = use_db(CountingTable([12]))
    assert streaks(await lb.get_top5(GAME)) == [12]
    assert await lb.get_top5("hangman") == []
    await lb.submit_score("hangman", "new", 4, 1)
    reads = table.reads
    assert streaks(await lb.get_top5(GAME)) == [12]
    assert table.reads == reads
    assert streaks(await lb.get_top5("hangman")) == [4]


@pytest.mark.asyncio
async def test_scores_kept_in_memory_are_never_cached(use_db):
    use_db(None, configured=False)
    assert await lb.get_top5(GAME) == []
    await lb.submit_score(GAME, "new", 4)
    assert streaks(await lb.get_top5(GAME)) == [4]
    await lb.refresh_cache()
    assert lb._top_cache == {}


@pytest.mark.asyncio
async def test_the_nightly_reads_every_board_again(use_db, monkeypatch):
    table = use_db(CountingTable(HIGH))
    for game in GAME_SLUGS:
        await lb.get_top5(game)
    del table.rows[0]   # a made-up score, deleted by hand
    assert streaks(await lb.get_top5(GAME)) == HIGH
    monkeypatch.setattr(read_prewarm, "_nightly_steps", lambda: [
        step for step in REAL_NIGHTLY_STEPS() if step[0] == "minigame leaderboards"])
    reads = table.reads
    assert await read_prewarm.after_nightly() == []
    assert table.reads == reads + len(GAME_SLUGS)
    assert streaks(await lb.get_top5(GAME)) == HIGH[1:]
    assert table.reads == reads + len(GAME_SLUGS)


@pytest.mark.asyncio
async def test_a_nightly_read_that_fails_leaves_the_board_to_the_next_view(use_db):
    table = use_db(CountingTable(HIGH))
    await lb.get_top5(GAME)
    del table.rows[0]
    table.fail_on = "fetch"
    with pytest.raises(DataSourceError):
        await lb.refresh_cache()
    table.fail_on = None
    assert streaks(await lb.get_top5(GAME)) == HIGH[1:]
