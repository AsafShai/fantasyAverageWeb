"""The season's roster stints kept in memory for the With / Without page."""

from contextlib import asynccontextmanager
from datetime import date
from unittest.mock import AsyncMock, patch

import pytest

from app.services.roster_stints import service as svc
from app.utils import data_generation

SEASON = "2026-27"
# conftest replaces both on the class for every test; these are the real ones.
_rebuild = svc.RosterStintsService.rebuild
_rebuild_if_empty = svc.RosterStintsService.rebuild_if_empty


def record(pid: int, team: int, name: str = "P") -> tuple:
    return (SEASON, pid, name, "F", team, date(2026, 10, 20), None, False, "feed")


class FakeDB:
    """nba_roster_stints as a list of rows, counting the reads."""

    def __init__(self, rows=()):
        self.rows, self.reads = list(rows), 0
        self.error: Exception | None = None
        self.down = False
        self.during_read = lambda: None

    async def _get_pool(self):
        return None if self.down else self

    @asynccontextmanager
    async def acquire(self):
        yield self

    async def fetch(self, sql, season):
        self.reads += 1
        if self.error:
            raise self.error
        rows = [r for r in self.rows if r[0] == season]
        self.during_read()
        return rows


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    monkeypatch.setattr(svc, "status", svc.RebuildStatus())
    monkeypatch.setattr(svc, "current_season", lambda: SEASON)


@pytest.mark.asyncio
async def test_startup_reads_the_season_once_for_every_team():
    db = FakeDB([record(1, 3), record(2, 4)])
    service = svc.RosterStintsService(db)
    await _rebuild_if_empty(service)
    service.rebuild.assert_not_awaited()
    assert [s["player_id"] for s in await service.team_stints(SEASON, 3)] == [1]
    assert await service.team_stints(SEASON, 4) == [{
        "player_id": 2, "player_name": "P", "position": "F", "start_date": date(2026, 10, 20),
        "end_date": None, "two_way": False, "source": "feed",
    }]
    assert await service.team_stints(SEASON, 5) == []
    assert db.reads == 1


@pytest.mark.asyncio
async def test_startup_rebuilds_when_the_season_has_no_stints():
    service = svc.RosterStintsService(FakeDB())
    await _rebuild_if_empty(service)
    service.rebuild.assert_awaited_once()


@pytest.mark.asyncio
async def test_an_empty_or_failed_read_is_not_kept():
    db = FakeDB()
    service = svc.RosterStintsService(db)
    assert await service.team_stints(SEASON, 3) == []
    db.down = True
    assert await service.team_stints(SEASON, 3) == []
    db.down, db.error = False, RuntimeError("boom")
    with pytest.raises(RuntimeError):
        await service.team_stints(SEASON, 3)
    db.error, db.rows = None, [record(1, 3)]
    assert len(await service.team_stints(SEASON, 3)) == 1


@pytest.mark.asyncio
async def test_past_the_age_cap_it_reads_again_and_keeps_the_old_on_failure(monkeypatch):
    db = FakeDB([record(1, 3)])
    service = svc.RosterStintsService(db)
    await service.load_season(SEASON)
    monkeypatch.setattr(data_generation, "MAX_AGE_S", 0)
    db.error = RuntimeError("boom")
    assert [s["player_id"] for s in await service.team_stints(SEASON, 3)] == [1]
    db.error, db.rows = None, [record(9, 3)]
    assert [s["player_id"] for s in await service.team_stints(SEASON, 3)] == [9]


@pytest.mark.asyncio
async def test_another_season_is_not_served_from_this_ones_stints():
    db = FakeDB([record(1, 3)])
    service = svc.RosterStintsService(db)
    await service.load_season(SEASON)
    assert await service.team_stints("2027-28", 3) == []


@pytest.mark.asyncio
async def test_a_read_that_a_rebuild_overtook_does_not_replace_its_stints():
    db = FakeDB([record(1, 3)])
    db.during_read = lambda: svc._publish(SEASON, [record(7, 3)])
    service = svc.RosterStintsService(db)
    assert [s["player_id"] for s in await service.team_stints(SEASON, 3)] == [7]


def _rebuild_inputs(service, write):
    return (
        patch.object(svc, "fetch_feed", AsyncMock(return_value=[])),
        patch.object(svc, "_fetch_espn_rosters", AsyncMock(return_value={})),
        patch.object(service, "_appearances", AsyncMock(return_value=[(7, "New", 3, date(2026, 10, 22))]), create=True),
        patch.object(service, "_season_start", AsyncMock(return_value=date(2026, 10, 20)), create=True),
        patch.object(service, "_write", write, create=True),
    )


@pytest.mark.asyncio
async def test_a_rebuild_publishes_what_it_wrote_and_a_failed_one_keeps_the_old():
    db = FakeDB([record(1, 3)])
    service = svc.RosterStintsService(db)
    await service.load_season(SEASON)

    for write, players, succeeded in (
        (AsyncMock(side_effect=RuntimeError("no database")), [1], False),
        (AsyncMock(return_value=[record(7, 3, "New")]), [7], True),
    ):
        a, b, c, d, e = _rebuild_inputs(service, write)
        with a, b, c, d, e:
            status = await _rebuild(service)
        assert (status.last_success is not None) is succeeded
        assert [s["player_id"] for s in await service.team_stints(SEASON, 3)] == players
    assert status.stints == 1
    assert db.reads == 1
