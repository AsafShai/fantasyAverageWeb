"""scripts/refresh_feature_vectors.py run end to end on a faked database."""

import argparse
import importlib.util
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import polars as pl
import pytest

from app.services import db_service
from app.services.model_nightly_service import ModelNightlyService

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "refresh_feature_vectors.py"


def _load_script():
    spec = importlib.util.spec_from_file_location("refresh_feature_vectors", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _fake_db(monkeypatch, players, team_games):
    @asynccontextmanager
    async def acquire():
        yield MagicMock(fetchval=AsyncMock(return_value=0))

    db = MagicMock(
        _get_pool=AsyncMock(return_value=MagicMock(acquire=acquire)),
        get_fs_rows_before=AsyncMock(return_value=(players, team_games)),
        upsert_feature_vectors=AsyncMock(return_value=True),
        get_feature_vector_keys=AsyncMock(return_value=ModelNightlyService._required_stored_features()),
        close=AsyncMock(),
    )
    monkeypatch.setattr(db_service, "DBService", lambda: db)
    return db


ARGS = argparse.Namespace(through="2026-12-25", check=False, expect_feature=None)
ROWS = pl.DataFrame({"PLAYER_ID": [1]})


@pytest.mark.asyncio
async def test_rebuilds_and_writes_the_vectors(monkeypatch):
    db = _fake_db(monkeypatch, ROWS, ROWS)
    vectors = ([("player",)], [("allowed",)], [("own",)])
    monkeypatch.setattr(ModelNightlyService, "_vectors_from_frames", staticmethod(lambda *_: vectors))
    assert await _load_script()._main(ARGS) == 0
    db.upsert_feature_vectors.assert_awaited_once_with(*vectors)


@pytest.mark.asyncio
@pytest.mark.parametrize("players, team_games", [(pl.DataFrame(), ROWS), (ROWS, pl.DataFrame())])
async def test_no_raw_rows_writes_nothing(monkeypatch, capsys, players, team_games):
    db = _fake_db(monkeypatch, players, team_games)
    assert await _load_script()._main(ARGS) == 1
    assert "no raw rows found" in capsys.readouterr().err
    db.upsert_feature_vectors.assert_not_awaited()
