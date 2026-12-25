"""load_feature_vectors' packed player rows against the plain rows they replace.

The decoder tests run anywhere. The comparison with a real Postgres runs only
with TEST_DATABASE_URL set to a scratch database (its fs_*_vectors tables are
dropped and recreated), as in test_player_box_store_pg.py.
"""

import logging
import os
import random
import struct
from datetime import date
from pathlib import Path

import pytest
import pytest_asyncio

from app.config import settings
from app.services.db_service import DBService, _decode_player_vectors
from app.services.model_nightly_service import _player_vectors_df

DSN = os.environ.get("TEST_DATABASE_URL")
needs_pg = pytest.mark.skipif(not DSN, reason="TEST_DATABASE_URL not set (needs a scratch Postgres)")
MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"
FIELDS = ("player_id", "player_name", "team_id", "position", "last_game_date", "games_count", "features")


def _row(pid, keyset, keys, values):
    return {
        "player_id": pid, "player_name": f"Player {pid}", "team_id": 1, "position": "G",
        "last_game_date": date(2026, 1, 5), "games_count": 12, "keyset": keyset, "keys": keys,
        "vals": None if values is None else struct.pack(f">{len(values)}d", *values),
    }


def test_decode_keysets_nulls_and_empty_features():
    nan = float("nan")
    rows = _decode_player_vectors([
        _row(1, 2, None, [1.5, nan]),        # its key list comes on a later row
        _row(2, 1, ["c"], [-0.1]),
        _row(3, 2, ["a", "b"], [nan, 4.0]),
        _row(4, 3, None, None),              # features = {}
    ])
    assert [r["features"] for r in rows] == [{"a": 1.5, "b": None}, {"c": -0.1}, {"a": None, "b": 4.0}, {}]
    assert tuple(rows[0]) == FIELDS
    assert rows[0]["player_name"] == "Player 1" and rows[0]["last_game_date"] == date(2026, 1, 5)
    assert _decode_player_vectors([]) == []


@pytest.mark.parametrize("bad", [
    _row(1, 1, ["a", "b"], [1.0]),   # fewer values than names
    _row(1, 1, ["a"], [1.0, 2.0]),   # more
    _row(1, 1, None, [1.0]),         # values whose key list never came
    _row(1, 1, ["a"], None),
])
def test_decode_refuses_values_that_do_not_fit_the_names(bad):
    with pytest.raises(ValueError, match="player 1"):
        _decode_player_vectors([bad])


class _Conn:
    async def fetch(self, sql, *args):
        return [_row(1, 1, ["a", "b"], [1.0])] if "fs_player_vectors" in sql else [{"team_id": 1, "features": {}}]


class _Pool:
    def acquire(self):
        return self

    async def __aenter__(self):
        return _Conn()

    async def __aexit__(self, *exc):
        return False


@pytest.mark.asyncio
async def test_a_mismatch_is_logged_and_nothing_is_served(monkeypatch, caplog):
    db = DBService()

    async def pool():
        return _Pool()

    monkeypatch.setattr(db, "_get_pool", pool)
    with caplog.at_level(logging.ERROR):
        assert await db.load_feature_vectors() == ([], [], [])
    assert "8 bytes of feature values for 2 names" in caplog.text


@pytest_asyncio.fixture
async def pg_db(monkeypatch):
    import asyncpg

    conn = await asyncpg.connect(DSN)
    try:
        await conn.execute("DROP TABLE IF EXISTS fs_player_vectors, fs_team_allowed_vectors, fs_team_own_vectors")
        await conn.execute((MIGRATIONS / "create_feature_vector_tables.sql").read_text())
    finally:
        await conn.close()
    monkeypatch.setattr(settings, "db_enabled", True)
    monkeypatch.setattr(settings, "database_url", DSN)
    monkeypatch.setattr(settings, "db_read_only", False)
    db = DBService()
    await db.close()
    yield db
    await db.close()


def _value(rng):
    return rng.choice([None, 0.0, 5.0, 1e-300, -1234.5e15, 0.1 + 0.2,
                       rng.uniform(-50, 50), rng.uniform(0, 1), rng.gauss(0, 1) * 1e-7])


def _players(rng):
    current = [f"F{i}_w{i % 7}_mean" for i in range(60)] + ["naïve \"key\""]
    older = current[:50]
    rows = []
    for pid in range(40, 0, -1):   # stored out of id order
        names = older if pid % 3 == 0 else current
        features = {} if pid == 7 else {n: _value(rng) for n in names}
        if pid == 8:
            features = dict.fromkeys(names)
        if pid == 9:
            features[names[0]] = 3   # an int in the JSON
        rows.append((pid, "" if pid == 5 else f"Plâyer {pid}", pid % 30, "" if pid == 6 else "G",
                     None if pid == 4 else date(2026, 1, 1 + pid % 28), pid, pid > 10, features))
    return rows


async def _plain(db, ids=None):
    """What the function returned before: SELECT *, features as decoded JSON."""
    async with (await db._get_pool()).acquire() as conn:
        rows = await conn.fetch(
            "SELECT * FROM fs_player_vectors WHERE $1::bigint[] IS NULL OR player_id = ANY($1::bigint[]) "
            "ORDER BY player_id", ids)
    return [{f: r[f] for f in FIELDS} for r in rows]


@needs_pg
@pytest.mark.asyncio
async def test_packed_rows_equal_the_plain_rows(pg_db):
    db = pg_db
    assert await db.load_feature_vectors() == ([], [], [])
    players = _players(random.Random(11))
    allowed, own = [(1, {"OPP_ALLOWED_PTS": 1.5, "x": None})], [(1, {"TEAM_PACE": 99.0})]
    assert await db.upsert_feature_vectors(players, allowed, own)

    for ids in (None, [1, 2, 3], [40, 7, 12], [7], [3, 999999], [999999], []):
        old = await _plain(db, ids)
        new, tav, tov = await db.load_feature_vectors(player_ids=ids)
        assert new == old, ids
        assert len(new) == (40 if ids is None else len(set(ids) - {999999}))
        assert [list(r) for r in new] == [list(r) for r in old]
        assert [list(r["features"]) for r in new] == [list(r["features"]) for r in old]
        assert all(v is None or type(v) is float for r in new for v in r["features"].values())
        assert [(r["team_id"], r["features"]) for r in tav] == allowed
        assert [(r["team_id"], r["features"]) for r in tov] == own
        if new:
            a, b = _player_vectors_df(new), _player_vectors_df(old)
            assert a.schema == b.schema and a.equals(b)


@needs_pg
@pytest.mark.asyncio
async def test_a_value_that_is_not_a_number_is_logged_and_nothing_is_served(pg_db, caplog):
    db = pg_db
    assert await db.upsert_feature_vectors([(1, "A", 1, "G", None, 1, False, {"a": "text"})], [], [])
    with caplog.at_level(logging.ERROR):
        assert await db.load_feature_vectors() == ([], [], [])
    assert "Failed to load feature vectors" in caplog.text
