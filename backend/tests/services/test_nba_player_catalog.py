from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.services import nba_player_catalog as catalog


@pytest.fixture(autouse=True)
def _reset_catalog():
    catalog.reset_catalog_cache()
    yield
    catalog.reset_catalog_cache()


class _Conn:
    def __init__(self, fail):
        self.fail = fail

    async def fetchrow(self, *_a):
        if self.fail:
            raise ConnectionError("database unreachable")
        return {"season_label": "2026-27", "source": "t", "updated_at": datetime(2026, 12, 1, tzinfo=timezone.utc)}

    async def fetch(self, *_a):
        return [{"player_id": "espn-1", "display_name": "P One", "team": "Bulls", "team_abbr": "CHI",
                 "conference": "East", "division": "Central", "position": "Guard", "photo_url": None,
                 "height": None, "nationality": None, "age": 25, "jersey_number": "1"}]


class _Pool:
    def __init__(self, fail=False):
        self.fail = fail

    def acquire(self):
        conn = _Conn(self.fail)

        class _Ctx:
            async def __aenter__(self):
                return conn

            async def __aexit__(self, *exc):
                return False
        return _Ctx()


def _database(monkeypatch, *pools):
    """The pools successive reads get. A stand-in service rather than a patch on
    DBService: that one is a singleton other tests leave attributes on."""
    get_pool = AsyncMock(side_effect=pools)
    monkeypatch.setattr(catalog, "DBService", lambda: SimpleNamespace(_get_pool=get_pool))


@pytest.mark.parametrize("pool", [_Pool(fail=True), None])
@pytest.mark.asyncio
async def test_a_failed_reload_keeps_the_players_already_loaded(monkeypatch, pool):
    """The daily refresh reloads the catalog; a database hiccup there must not
    turn every player page into a 404 until the next day."""
    _database(monkeypatch, _Pool(), pool)
    assert await catalog.warm_cache() == 1

    assert await catalog.warm_cache() == 0
    assert catalog.get_player_bio(1).display_name == "P One"


@pytest.mark.asyncio
async def test_a_failed_startup_load_is_tried_again(monkeypatch):
    _database(monkeypatch, _Pool(fail=True), None, _Pool())
    monkeypatch.setattr(catalog.asyncio, "sleep", AsyncMock())
    assert await catalog.warm_cache() == 0
    assert catalog.get_player_bio(1) is None

    await catalog.retry_warm_cache()
    assert catalog.get_player_bio(1).display_name == "P One"
