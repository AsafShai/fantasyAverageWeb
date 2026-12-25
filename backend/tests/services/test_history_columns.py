"""The nightly job's history reads fetch only the columns it uses.

The other fakes return full rows whatever the SQL says, so they cannot notice a
missing column. Here a fake connection answers DBService's real SQL with the
columns (and ::real casts) it names, through the three readers' real callers:
the nightly's incremental path, the correction sweep and Boom or Bust. Each
result must equal the one computed from full rows (``wide``: SELECT *).
"""

import re
from datetime import timedelta
from types import SimpleNamespace

import numpy as np
import polars as pl
import pytest

from app.services import db_service as dbs
from app.services import model_nightly_service as mns
from app.services import surprise_service
from app.services.db_service import DBService
from app.services.surprise_service import SurpriseService
from model_stats_inference.research import config as rconfig
from model_stats_inference.serving import nightly
from model_stats_inference.serving.nightly import NightFetch
from tests.services.test_db_service import FakeAcquireCtx, FakePool
from tests.services.test_model_nightly_service import (  # noqa: F401  (service is a fixture)
    StoreDB,
    _bump,
    _commit,
    _synthetic_season,
    service,
)

_POSITION = mns._FS_PLAYER_COLS.index("POSITION")


class SqlConn:
    """Answers a one-table SELECT over fs_player_games / fs_team_games frames."""

    def __init__(self, players, teams, wide=False):
        self.tables = {"fs_player_games": players, "fs_team_games": teams}
        self.wide = wide
        self.transaction = lambda: FakeAcquireCtx(self)

    def _rows(self, sql, args):
        columns, table = re.search(r"SELECT (.*?)\s+FROM (\w+)", sql, re.S).groups()
        df = self.tables[table]
        where = sql[sql.index("WHERE"):]
        day = pl.col("GAME_DATE")
        op = re.search(r"game_date (<=|<|=) \$1", where).group(1)
        keep = {"<": day < args[0], "<=": day <= args[0], "=": day == args[0]}[op]
        if "min >= $2" in where:
            keep &= pl.col("MIN") >= args[1]
        if "min > 0" in where:
            keep &= pl.col("MIN") > 0
        if "ANY($3" in where:
            keep &= pl.col("PLAYER_ID").is_in(args[2])
        if "player_id IN (" in where:
            keep &= pl.col("PLAYER_ID").is_in(df.filter(day == args[0])["PLAYER_ID"].to_list())
        df = df.filter(keep)
        if not self.wide and columns.strip() != "*":
            picked = []
            for item in columns.split(","):
                name, cast = re.fullmatch(r"(\w+)(::real AS \w+)?", item.strip()).groups()
                assert cast is None or cast == f"::real AS {name}"      # else asyncpg would name it differently
                col = pl.col(name.upper())
                picked.append(col.cast(pl.Float32).cast(pl.Float64) if cast else col)
            df = df.select(picked)
        return df.rename(str.lower).to_dicts()

    async def fetch(self, sql, *args):
        return self._rows(sql, args)

    async def cursor(self, sql, *args):
        chunks = [self._rows(sql, args)]

        async def fetch(_n):
            return chunks.pop() if chunks else []
        return SimpleNamespace(fetch=fetch)


def _reader(players, teams, wide=False):
    """A DBService whose reads run against the given frames."""
    db = object.__new__(DBService)

    async def pool():
        return FakePool(SqlConn(players, teams, wide))
    db._get_pool = pool
    return db


class ColumnDB(StoreDB):
    """StoreDB with the history read through DBService's own SQL."""

    def __init__(self, players, teams, vectors, wide=False):
        super().__init__(players, teams, vectors)
        self.wide = wide

    async def get_fs_rows_before_for_players(self, d, player_ids, with_names=True):
        return await _reader(self.players, self.teams, self.wide).get_fs_rows_before_for_players(
            d, player_ids, with_names=with_names)


def _season():
    """The synthetic season with whole minutes, as every stored stat is."""
    players, teams, _ = _synthetic_season()
    stats = mns._FS_PLAYER_COLS[8:]
    players = players.with_columns(pl.col(c).cast(pl.Float64).round() for c in stats).select(mns._FS_PLAYER_COLS)
    return players, teams.with_columns(
        pl.col(c).cast(pl.Float64) for c in mns._FS_TEAM_COLS[6:]).select(mns._FS_TEAM_COLS)


def _vectors(players, teams):
    from tests.services.test_model_nightly_service import _full_rebuild, _records
    return _records(_full_rebuild(players.filter(pl.col("MIN") >= rconfig.MIN_MINUTES), teams))


def test_stat_lists_cover_everything_the_features_and_the_writes_use():
    assert set(dbs._HISTORY_PLAYER_STATS) == set(rconfig.BASE_STATS) - {"USG"} == set(nightly.PLAYER_STAT_COLUMNS)
    assert set(rconfig.OPP_ALLOWED_STATS) | set(rconfig.TEAM_OWN_STATS) | {"FGA", "FTA", "TOV"} \
        <= set(dbs._HISTORY_TEAM_STATS)
    assert set(dbs._HISTORY_TEAM_STATS) == set(nightly.TEAM_STAT_COLUMNS)


@pytest.mark.asyncio
async def test_history_reads_return_the_columns_their_callers_expect():
    players, teams = _season()
    day, ids = players["GAME_DATE"].max() + timedelta(days=1), players["PLAYER_ID"].unique().to_list()
    db = _reader(players, teams)

    swept, team_games = await db.get_fs_rows_before_for_players(day, ids)
    assert set(swept.columns) == set(mns._HISTORY_PLAYER_COLS)
    assert set(team_games.columns) == set(mns._HISTORY_TEAM_COLS)
    nameless, _ = await db.get_fs_rows_before_for_players(day, ids, with_names=False)
    assert set(nameless.columns) == set(mns._HISTORY_PLAYER_COLS) - {"PLAYER_NAME"}

    # FG_PCT is a fraction: a real would change it.
    assert team_games["FG_PCT"].to_list() == teams["FG_PCT"].to_list()
    assert team_games["FG_PCT"].to_list() != teams["FG_PCT"].cast(pl.Float32).cast(pl.Float64).to_list()


async def _run_night(service, monkeypatch, wide, history_only_position):
    players, teams = _season()
    night = players["GAME_DATE"].max()
    before, on = pl.col("GAME_DATE") < night, pl.col("GAME_DATE") == night
    tonight = players.filter(on)
    if history_only_position:
        tonight = tonight.with_columns(pl.lit("").alias("POSITION"))
    stored = players.filter(before), teams.filter(before)
    db = ColumnDB(*stored, _vectors(*stored), wide=wide)
    service._db = db
    monkeypatch.setattr(mns.nightly, "fetch_night", lambda d: NightFetch(night, tonight, teams.filter(on), 1, True))
    monkeypatch.setattr(mns, "_clear_night_read_caches", lambda: None)
    assert await service.run_for_date(night) == "processed"
    return db, players.filter(on)


@pytest.mark.asyncio
async def test_nightly_writes_the_same_as_from_full_rows(service, monkeypatch):    # noqa: F811
    narrow, tonight = await _run_night(service, monkeypatch, wide=False, history_only_position=True)
    wide, _ = await _run_night(service, monkeypatch, wide=True, history_only_position=True)

    assert narrow.vectors_written == wide.vectors_written
    assert narrow.eval_rows == wide.eval_rows and narrow.fs_rows == wide.fs_rows

    names = dict(zip(tonight["PLAYER_ID"], tonight["PLAYER_NAME"]))
    positions = dict(zip(tonight["PLAYER_ID"], tonight["POSITION"]))
    known = set(narrow.players.filter(pl.col("MIN") >= rconfig.MIN_MINUTES)["PLAYER_ID"])
    written = narrow.vectors_written[0]
    assert written and {r[0]: r[1] for r in written} == {r[0]: names[r[0]] for r in written}
    # ESPN left every position out: they come from the stored history.
    assert known & set(names)
    for row in narrow.fs_rows[0]:
        assert row[_POSITION] == (positions[row[0]] if row[0] in known else "")
    for row in written:
        assert row[3] == (positions[row[0]] if row[0] in known else "")


async def _run_sweep(service, wide):
    """A player's line ESPN added late, without a position, and his team's row
    corrected: the whole game is recomputed, teammates from history alone."""
    players, teams = _season()
    last = players.row(len(players) - 1, named=True)
    hit = (pl.col("PLAYER_ID") == last["PLAYER_ID"]) & (pl.col("GAME_ID") == last["GAME_ID"])
    stored = players.filter(~hit)
    now_p = players.with_columns(pl.when(hit).then(pl.lit("")).otherwise(pl.col("POSITION")).alias("POSITION"))
    now_t = _bump(teams, (pl.col("GAME_ID") == last["GAME_ID"]) & (pl.col("TEAM_ID") == last["TEAM_ID"]), "TOV", 1)
    service._db = ColumnDB(stored, teams, _vectors(stored, teams), wide=wide)
    note, ok = await _commit(service, stored, teams, now_p, now_t, last["GAME_DATE"])
    assert ok and "vectors: refreshed" in note
    (commit,) = service._db.committed
    return commit, players, last


@pytest.mark.asyncio
async def test_sweep_writes_the_same_as_from_full_rows(service):    # noqa: F811
    commit, players, last = await _run_sweep(service, wide=False)
    assert commit == (await _run_sweep(service, wide=True))[0]

    player_rows, _, _, (written, _, _), _ = commit
    names = dict(zip(players["PLAYER_ID"], players["PLAYER_NAME"]))
    assert len(written) > 1                                      # teammates too, named by their history
    assert {r[0]: r[1] for r in written} == {r[0]: names[r[0]] for r in written}
    assert [r[_POSITION] for r in player_rows] == [last["POSITION"]]
    assert {r[0]: r[3] for r in written}[last["PLAYER_ID"]] == last["POSITION"]


@pytest.mark.asyncio
async def test_boom_or_bust_stores_the_same_as_from_full_rows(monkeypatch):
    players, teams = _season()
    night = players["GAME_DATE"].max()

    async def no_roster(_d):
        return {}
    monkeypatch.setattr(surprise_service, "fantasy_roster_for", no_roster)

    async def rows(wide):
        db, stored = _reader(players, teams, wide), []

        async def evals(_d):
            return []

        async def insert(new, night=None, players=None):
            stored.extend(new)
            return True
        db.get_model_eval_for_date, db.insert_model_surprise_rows = evals, insert
        assert await SurpriseService(db=db).compute_and_store(night) == "processed"
        return stored

    narrow = await rows(wide=False)
    assert narrow and repr(narrow) == repr(await rows(wide=True))      # repr: NaN equals NaN
    names = dict(zip(players["PLAYER_ID"], players["PLAYER_NAME"]))
    assert all(r[3] == names[r[1]] for r in narrow)
    assert any(r[-7] is not None and np.isfinite(r[-7]) for r in narrow)   # really scored
