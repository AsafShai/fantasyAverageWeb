"""scripts/backfill_espn_shots.py: which seasons the summary tables are rebuilt for."""
import importlib.util
from pathlib import Path

import pytest

_PATH = Path(__file__).resolve().parents[2] / "scripts" / "backfill_espn_shots.py"
_spec = importlib.util.spec_from_file_location("backfill_espn_shots", _PATH)
backfill = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(backfill)


def test_rebuilds_the_two_latest_stored_seasons_together():
    # whatever SEASON_ID the machine running it has: the data decides
    assert backfill.rebuild_seasons(["2025-26", "2026-27"]) == ["2025-26", "2026-27"]
    assert backfill.rebuild_seasons(["2026-27", "2024-25", "2025-26", "2026-27"]) == ["2025-26", "2026-27"]
    assert backfill.rebuild_seasons(["2026-27"]) == ["2026-27"]
    assert backfill.rebuild_seasons([]) == []


class _Conn:
    async def fetch(self, sql, *args):
        assert "DISTINCT season" in sql
        return [{"season": "2026-27"}, {"season": "2025-26"}]


class _Acquire:
    async def __aenter__(self):
        return _Conn()

    async def __aexit__(self, *exc):
        return False


class _Pool:
    def acquire(self):
        return _Acquire()


class _Store:
    rebuilt: list = []

    def __init__(self, db):
        pass

    async def _pool(self):
        return _Pool()

    async def rebuild_summaries(self, seasons):
        _Store.rebuilt.append(seasons)
        return True


class _DB:
    async def close(self):
        pass


@pytest.mark.asyncio
async def test_rebuild_only_downloads_nothing_and_scores_both_seasons(monkeypatch, capsys):
    from app.services import db_service, shot_store

    monkeypatch.setattr(db_service, "DBService", _DB)
    monkeypatch.setattr(shot_store, "ShotStore", _Store)
    _Store.rebuilt = []
    # --season 2025-26 with a stale SEASON_ID used to rebuild that season on its own
    await backfill.main(["2025-26"], dry_run=False, refresh=False, rebuild_only=True)
    assert _Store.rebuilt == [["2025-26", "2026-27"]]
    assert "2025-26, 2026-27 (scored together): True" in capsys.readouterr().out
