"""player_injury_status last_updated across a restart, on a real Postgres.

Runs only with TEST_DATABASE_URL set to a scratch database (the table is
dropped and recreated); see test_player_box_store_pg.py.
"""

import os
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest
import pytest_asyncio

from app.config import settings
from app.models.injury_models import InjuryRecord
from app.services import injury_service as inj
from app.services.db_service import DBService

DSN = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="TEST_DATABASE_URL not set (needs a scratch Postgres)")

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "create_injury_status_table.sql"


def _rec(player, status="Out", team="LAL", injury="Knee"):
    return InjuryRecord(game="", team=team, player=player, status=status, injury=injury, last_update="")


@pytest_asyncio.fixture
async def db(monkeypatch):
    import asyncpg

    pool = await asyncpg.create_pool(DSN, min_size=1, max_size=2, server_settings={"timezone": "Asia/Jerusalem"})
    async with pool.acquire() as conn:
        await conn.execute("DROP TABLE IF EXISTS player_injury_status")
        await conn.execute(MIGRATION.read_text())
    service = DBService()
    monkeypatch.setattr(settings, "db_enabled", True)
    monkeypatch.setattr(settings, "database_url", DSN)
    monkeypatch.setattr(settings, "db_read_only", False)
    monkeypatch.setattr(service, "_get_pool", AsyncMock(return_value=pool))
    monkeypatch.setattr(inj, "get_db_service", lambda: service)
    monkeypatch.setattr(inj, "injury_store", {})
    monkeypatch.setattr(inj, "fetch_pdf_bytes", AsyncMock(return_value=b"pdf"))
    monkeypatch.setattr(inj, "broadcast_notifications", AsyncMock())
    monkeypatch.setattr(inj, "broadcast_fetch_update", AsyncMock())
    monkeypatch.setattr("app.routes.matchups.apply_injury_changes", MagicMock())
    yield service
    await pool.close()


@pytest.fixture
def at(monkeypatch):
    """at(time, records, step): run a poll or a start with that report at that time."""
    async def run(when, records, step):
        monkeypatch.setattr(inj, "get_utc_now_str", lambda: when)
        monkeypatch.setattr(inj, "parse_injury_report", lambda _: inj.InjuryReport(records))
        await step()
    return run


def _restart():
    inj.injury_store.clear()
    inj._pending_db_writes.clear()
    inj._table_rows = None
    inj._oldest_change_at = None


def _stamps():
    return {r.player: r.last_update for r in inj.injury_store.values()}


T = [f"2026-12-20T{h:02d}:15:00+00:00" for h in range(24)]


@pytest.mark.asyncio
async def test_stamps_survive_a_deferred_flush_and_a_restart(db, at):
    await at(T[1], [_rec("Stays"), _rec("Changes"), _rec("Flaps")], inj.initialize)
    await inj.flush_pending_db_writes()
    await at(T[5], [_rec("Stays"), _rec("Changes", "Questionable"), _rec("Flaps", "Questionable")], inj.update_injury_data)
    await at(T[9], [_rec("Stays"), _rec("Changes", "Questionable"), _rec("Flaps"), _rec("New")], inj.update_injury_data)
    before = _stamps()
    assert before == {"Stays": T[1], "Changes": T[5], "Flaps": T[9], "New": T[9]}

    await inj.flush_pending_db_writes()       # shutdown
    _restart()
    await at(T[20], [_rec("Stays"), _rec("Changes", "Questionable"), _rec("Flaps"), _rec("New")], inj.initialize)
    assert _stamps() == before
    assert inj._pending_db_writes == {}


@pytest.mark.asyncio
async def test_a_start_without_the_first_report_keeps_the_stored_stamps(db, at, monkeypatch):
    """The first PDF is often unavailable; the next poll then "adds" everyone."""
    await at(T[1], [_rec("A")], inj.initialize)
    await inj.flush_pending_db_writes()
    _restart()
    await at(T[10], [_rec("A")], inj.update_injury_data)
    await inj.flush_pending_db_writes()
    _restart()
    await at(T[20], [_rec("A")], inj.initialize)
    assert _stamps() == {"A": T[1]}


@pytest.mark.asyncio
async def test_a_new_process_does_not_overwrite_the_old_ones_last_flush(db, at):
    """On a deploy the new process reads the table before the old one's
    shutdown flush: its own later write only guesses the time."""
    await at(T[10], [_rec("A")], inj.initialize)                  # new: no row yet, queued as T[10]
    old = _rec("A").model_copy(update={"last_update": T[3]})
    assert await db.upsert_injury_status(old, restamp=True)       # old one's shutdown flush
    await inj.flush_pending_db_writes()
    _restart()
    await at(T[20], [_rec("A")], inj.initialize)
    assert _stamps() == {"A": T[3]}
