"""The correction sweep's targeted Boom or Bust rescore against a full one, on
a real Postgres. Runs only with TEST_DATABASE_URL set to a scratch database
(its fs_*, model_* tables are dropped and recreated)."""

import os
from datetime import date, timedelta
from pathlib import Path

import pytest
import pytest_asyncio

from app.config import settings
from app.services import surprise_service
from app.services.db_service import DBService
from app.services.model_nightly_service import ModelNightlyService
from app.services.surprise_service import SurpriseService

DSN = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="TEST_DATABASE_URL not set (needs a scratch Postgres)")

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"
NIGHTS = [date(2026, 1, 14), date(2026, 1, 15)]
STATS = ("pts", "reb", "ast", "fg3m", "stl", "blk", "fgm", "fga", "ftm", "fta")


@pytest_asyncio.fixture
async def db(monkeypatch):
    import asyncpg

    conn = await asyncpg.connect(DSN)
    try:
        await conn.execute("DROP TABLE IF EXISTS fs_player_games, fs_team_games, model_nightly_runs, "
                           "model_eval_results, model_surprise_results CASCADE")
        for name in ("create_model_pipeline_tables", "create_model_surprise_results",
                     "add_surprise_fantasy_columns", "add_surprise_season_scope", "drop_surprise_fantasy_team"):
            await conn.execute((MIGRATIONS / f"{name}.sql").read_text())
        # Players 1-6, a dozen earlier games each, then the two nights.
        for day in [NIGHTS[0] - timedelta(days=n) for n in range(1, 13)] + NIGHTS:
            for pid in range(1, 7):
                stats = [float((pid * 3 + i * 5 + day.day * (i + pid)) % 11) for i in range(len(STATS))]
                await conn.execute(
                    f"INSERT INTO fs_player_games (player_id, game_id, season, game_date, player_name, team_id, "
                    f"matchup, min, {', '.join(STATS)}, oreb, dreb, fg3a, tov, pf, plus_minus) VALUES "
                    f"($1, $2, '2025-26', $3, $4, 10, 'BOS vs NYK', $5, "
                    f"{', '.join(f'${i + 6}' for i in range(len(STATS)))}, 0, 0, 0, 0, 0, 0)",
                    pid, f"g{day:%m%d}", day, f"P{pid}", 20.0 + pid, *stats)
    finally:
        await conn.close()
    monkeypatch.setattr(settings, "db_enabled", True)
    monkeypatch.setattr(settings, "database_url", DSN)
    monkeypatch.setattr(settings, "db_read_only", False)
    monkeypatch.setattr(settings, "surprise_min_minutes", 5.0)

    async def roster(_):
        return {2: {"team_id": 7, "slot": "BE"}}
    monkeypatch.setattr(surprise_service, "fantasy_roster_for", roster)
    db = DBService()
    await db.close()
    for night in NIGHTS:
        assert await SurpriseService(db=db).compute_and_store(night) == "processed"
    yield db
    await db.close()


def _sweeper(monkeypatch, db):
    service = ModelNightlyService()
    monkeypatch.setattr(service, "_db", db)
    return service


async def _sql(sql, *args):
    import asyncpg

    conn = await asyncpg.connect(DSN)
    try:
        return await conn.fetch(sql, *args)
    finally:
        await conn.close()


async def _table():
    rows = await _sql("SELECT * FROM model_surprise_results ORDER BY game_date, player_id")
    return [{k: v for k, v in r.items() if k not in ("created_at", "updated_at")} for r in rows]


async def _correct(night, pid, **values):
    sets = ", ".join(f"{c} = ${i + 3}" for i, c in enumerate(values))
    await _sql(f"UPDATE fs_player_games SET {sets} WHERE game_date = $1 AND player_id = $2",
               night, pid, *values.values())


@pytest.mark.asyncio
async def test_targeted_rescore_leaves_the_table_a_full_rescore_would(db, monkeypatch):
    before = await _table()
    await _correct(NIGHTS[0], 1, reb=19.0)      # changed, and in night two's history
    await _correct(NIGHTS[0], 3, min=0.0)       # dropped: not read at all
    await _correct(NIGHTS[1], 4, min=2.0)       # dropped: below the floor
    await _correct(NIGHTS[1], 5, pts=30.0)

    assert await db.get_nights_with_stale_surprises(NIGHTS[0], 5.0) == [
        (NIGHTS[0], 1), (NIGHTS[0], 3), (NIGHTS[1], 4), (NIGHTS[1], 5)]
    notes = await _sweeper(monkeypatch, db)._rescore_stale_surprises(
        NIGHTS[0], {NIGHTS[0]: [1, 3], NIGHTS[1]: [4, 5]})
    assert [n.split(": ")[-1] for n in notes] == ["processed", "processed"]
    targeted = await _table()

    for night in NIGHTS:
        assert await SurpriseService(db=db).compute_and_store(night, require_roster=True) == "processed"
    assert targeted == await _table() and targeted != before
    assert len(targeted) == len(before) - 2


@pytest.mark.asyncio
async def test_a_failed_history_read_leaves_the_table(db, monkeypatch):
    before = await _table()

    async def failed(*a, **k):
        return None
    monkeypatch.setattr(db, "get_fs_player_rows_through", failed)
    notes = await _sweeper(monkeypatch, db)._rescore_stale_surprises(NIGHTS[0], {NIGHTS[1]: [4]})
    assert [n.split(": ")[-1] for n in notes] == ["read_failed"]
    assert await _table() == before
