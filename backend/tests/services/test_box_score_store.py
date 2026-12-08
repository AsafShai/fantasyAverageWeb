"""The in-memory season (box_score_store): its answers match the SQL it
replaces, and it re-reads only what was written.

The parity tests run DBService's real SQL on a throwaway PostgreSQL and
compare it with the store on the same rows. They need a PostgreSQL:
TEST_DATABASE_URL, or initdb on the machine (not as root). Without one they
are skipped; the rest of the file runs everywhere."""

from __future__ import annotations

import glob
import os
import shutil
import socket
import subprocess
import tempfile
import time
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import polars as pl
import pytest
from polars.testing import assert_frame_equal

from app.models.player import StatTimePeriod
from app.services import box_score_store, data_generation
from app.services.box_score_store import SeasonBoxScores
from tests.services.box_score_fixtures import frames, load_store, player_row, team_row

SEASON = box_score_store.current_season()
D1, D2, D3, D4, D5, D6 = (date(2025, 11, 1) + timedelta(days=n) for n in (0, 1, 3, 4, 7, 9))

_PLAYER_COLS = [
    "player_id", "game_id", "season", "game_date", "player_name", "team_id", "matchup", "position",
    "min", "pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk", "tov",
    "fgm", "fga", "ftm", "fta", "pf", "plus_minus",
]
_TEAM_COLS = [
    "team_id", "game_id", "season", "game_date", "team_name", "matchup",
    "pts", "reb", "ast", "stl", "blk", "fg3m", "fg_pct", "fga", "fta", "tov",
]


def _line(pid, gid, day, team, name, minutes, pts, fgm, fga, ftm, fta, **more):
    return player_row(pid, gid, day, team, name=name, min=minutes, pts=pts, fgm=fgm, fga=fga,
                      ftm=ftm, fta=fta, **more)


def season_rows() -> tuple[list[dict], list[dict]]:
    """Four games, five players. Covers: a DNP row (min 0) inside a window, a
    name change, a player with no free throws (ft_pct 0.0), one with no field
    goal attempts in a window, a player with only DNPs, a game with one team
    row missing (LEFT JOINs give None), half minutes, and a last-season row
    that must be left out."""
    players = [
        # g1: 10 vs 20
        _line(1, "g1", D1, 10, "P. One", 30.5, 25, 9, 18, 5, 6, reb=4, ast=6, stl=1, blk=0, fg3m=2, fg3a=5,
              tov=3, oreb=1, dreb=3, pf=2, plus_minus=7, matchup="AAA vs. BBB"),
        _line(2, "g1", D1, 10, "Player Two", 24, 10, 4, 9, 0, 0, reb=9, ast=1, stl=0, blk=2, fg3m=0, fg3a=1,
              tov=1, matchup="AAA vs. BBB"),
        _line(3, "g1", D1, 20, "Player Three", 33, 18, 7, 15, 2, 2, reb=5, ast=8, fg3m=2, fg3a=6, tov=2,
              matchup="BBB @ AAA"),
        _line(5, "g1", D1, 20, "Bench Five", 0, 0, 0, 0, 0, 0, matchup="BBB @ AAA"),
        # g2: 10 vs 30; player 1 a DNP
        _line(1, "g2", D2, 10, "P. One", 0, 0, 0, 0, 0, 0, matchup="AAA @ CCC"),
        _line(2, "g2", D2, 10, "Player Two", 28.5, 14, 6, 11, 0, 0, reb=11, ast=2, blk=3, tov=2,
              matchup="AAA @ CCC"),
        _line(4, "g2", D2, 30, "Player Four", 35, 31, 11, 22, 7, 8, reb=6, ast=4, fg3m=2, fg3a=7, tov=4,
              matchup="CCC vs. AAA"),
        # g3: 20 vs 30, team 30's row missing
        _line(3, "g3", D4, 20, "Player Three", 31, 6, 0, 0, 6, 8, reb=3, ast=10, tov=5, matchup="BBB vs. CCC"),
        _line(4, "g3", D4, 30, "Player Four", 36, 27, 10, 19, 5, 6, reb=7, ast=3, fg3m=2, fg3a=5,
              matchup="CCC @ BBB"),
        _line(5, "g3", D4, 20, "Bench Five", 0, 0, 0, 0, 0, 0, matchup="BBB vs. CCC"),
        # g4: 10 vs 20; player 1 now under a new name
        _line(1, "g4", D6, 10, "Player One Jr", 29, 22, 8, 16, 4, 5, reb=5, ast=7, stl=2, blk=1, fg3m=2,
              fg3a=4, tov=2, matchup="AAA vs. BBB"),
        _line(2, "g4", D6, 10, "Player Two", 26, 12, 5, 8, 0, 0, reb=10, blk=1, matchup="AAA vs. BBB"),
        _line(3, "g4", D6, 20, "Player Three", 34.5, 21, 8, 17, 3, 4, reb=4, ast=9, fg3m=2, fg3a=5,
              matchup="BBB @ AAA"),
        # Last season: never part of this one.
        _line(1, "old", D1 - timedelta(days=200), 10, "P. One", 30, 40, 15, 20, 8, 8, season="2024-25"),
    ]
    teams = [
        team_row(10, "g1", D1, pts=101), team_row(20, "g1", D1, pts=96, fga=88, fta=18, tov=14),
        team_row(10, "g2", D2, pts=110), team_row(30, "g2", D2, pts=104, fga=90),
        team_row(20, "g3", D4, pts=99),
        team_row(10, "g4", D6, pts=120), team_row(20, "g4", D6, pts=118),
        team_row(10, "old", D1 - timedelta(days=200), season="2024-25"),
    ]
    return players, teams


def current_rows() -> tuple[list[dict], list[dict]]:
    players, teams = season_rows()
    return [p for p in players if p["season"] == SEASON], [t for t in teams if t["season"] == SEASON]


WINDOWS = [
    (date(2025, 10, 22), D6),     # season to date
    (D6, D6),                     # last night
    (D2, D2),                     # a night player 1 sat
    (D2, D4),                     # player 3 took no shots from the field here
    (D3, D3),                     # no games at all
    (D6 - timedelta(days=6), D6),
    (D4, D2),                     # start after end
]


# --- pure: answers from the snapshot ----------------------------------------

def _snapshot() -> SeasonBoxScores:
    return SeasonBoxScores(SEASON, *frames(*current_rows()))


def test_player_totals_sum_the_played_games_and_take_the_latest_name():
    row, start, end = _snapshot().player_totals(1, date(2025, 10, 22), D6)
    assert (start, end) == (D1, D6)          # the DNP on D2 is not a game played
    assert row["gp"] == 2
    assert row["player_name"] == "Player One Jr"
    assert row["pts"] == 47.0 and row["min"] == 59.5 and row["three_pm"] == 4.0
    assert row["fg_pct"] == 17 / 34 and row["ft_pct"] == 9 / 11


def test_no_attempts_is_a_zero_percentage_and_no_games_is_none():
    snapshot = _snapshot()
    assert snapshot.player_totals(2, date(2025, 10, 22), D6)[0]["ft_pct"] == 0.0
    assert snapshot.player_totals(3, D4, D4)[0]["fg_pct"] == 0.0
    assert snapshot.player_totals(1, D2, D2) == (None, None, None)
    assert snapshot.player_totals(5, date(2025, 10, 22), D6) == (None, None, None)


def test_box_logs_are_newest_first_with_dnps_and_missing_team_rows():
    logs = _snapshot().player_box_logs(4)
    assert [g["game_id"] for g in logs] == ["g3", "g2"]
    g3, g2 = logs
    assert g3["team_pts"] is None and g3["t_fga"] is None and g3["opp_pts"] == 99.0
    assert g2["team_pts"] == 104.0 and g2["opp_pts"] == 110.0 and g2["t_min"] == 35.0
    assert [g["game_id"] for g in _snapshot().player_box_logs(5)] == ["g3", "g1"]
    assert _snapshot().player_box_logs(999) == []


def test_league_aggregate_columns_and_types():
    agg, start, end = _snapshot().aggregate_players(date(2025, 10, 22), D6)
    assert (start, end) == (D1, D6)
    assert agg.columns == [
        "player_id", "player_name", "gp", "pts", "reb", "ast", "stl", "blk", "fgm", "fga", "ftm", "fta",
        "three_pm", "fg3a", "tov", "oreb", "dreb", "pf", "min", "fg_pct", "ft_pct",
    ]
    assert agg["player_id"].to_list() == [1, 2, 3, 4]
    assert agg.schema["gp"] == pl.Int64 and agg.schema["player_id"] == pl.Int64
    empty, no_start, no_end = _snapshot().aggregate_players(D3, D3)
    assert empty.is_empty() and (no_start, no_end) == (None, None)


def test_latest_game_date_ignores_dnp_only_nights():
    players, teams = current_rows()
    players.append(_line(5, "g5", D6 + timedelta(days=1), 20, "Bench Five", 0, 0, 0, 0, 0, 0))
    assert SeasonBoxScores(SEASON, *frames(players, teams)).latest_game_date() == D6
    assert SeasonBoxScores(SEASON, pl.DataFrame(), pl.DataFrame()).latest_game_date() is None


def test_season_size_stays_small():
    """~27k player lines at season end; the store must stay at a few MB."""
    players, teams = [], []
    for n in range(27_000):
        day = date(2025, 10, 22) + timedelta(days=n % 170)
        players.append(_line(1000 + n % 550, f"00225{n // 26:05d}", day, 10 + n % 30,
                             f"Some Player Name {n % 550}", 30, 15, 6, 13, 3, 4, matchup="LAL vs. BOS"))
    for n in range(1230 * 2):
        teams.append(team_row(10 + n % 30, f"00225{n // 2:05d}", date(2025, 10, 22) + timedelta(days=n % 170)))
    snapshot = SeasonBoxScores(SEASON, *frames(players, teams))
    assert snapshot.size_bytes() < 12 * 1024 * 1024


# --- the store: loading, refreshing, failing ---------------------------------

class FakeDB:
    """get_season_box_rows over in-memory rows; records each call's dates."""

    def __init__(self, players, teams):
        self.players, self.teams = players, teams
        self.calls: list = []
        self.fail = False

    async def get_season_box_rows(self, season, dates=None):
        self.calls.append(None if dates is None else sorted(dates))
        if self.fail:
            return None
        pick = [r for r in self.players if r["season"] == season and (dates is None or r["game_date"] in dates)]
        teams = [r for r in self.teams if r["season"] == season and (dates is None or r["game_date"] in dates)]
        return frames(pick, teams)


@pytest.fixture
def fake_db(monkeypatch):
    db = FakeDB(*season_rows())
    monkeypatch.setattr(box_score_store.store, "_db", lambda: db)
    return db


@pytest.mark.asyncio
async def test_loaded_once_on_first_use(fake_db):
    assert box_score_store.store.peek(SEASON) is None
    first = await box_score_store.snapshot(SEASON)
    assert await box_score_store.snapshot(SEASON) is first
    assert box_score_store.store.peek(SEASON) is first
    assert fake_db.calls == [None]


@pytest.mark.asyncio
async def test_another_season_is_not_served(fake_db):
    assert await box_score_store.snapshot("2024-25") is None
    assert fake_db.calls == []


@pytest.mark.asyncio
async def test_writes_to_other_tables_keep_it(fake_db):
    first = await box_score_store.snapshot(SEASON)
    for family in (data_generation.RANKINGS, data_generation.INJURIES, data_generation.NIGHTLY_RUNS,
                   data_generation.ROSTER_DAY, data_generation.ESTIMATOR):
        data_generation.bump(family)
    assert await box_score_store.snapshot(SEASON) is first
    assert fake_db.calls == [None]


@pytest.mark.asyncio
async def test_a_box_score_write_rereads_only_its_nights(fake_db):
    await box_score_store.snapshot(SEASON)
    new_night = D6 + timedelta(days=1)
    fake_db.players.append(_line(2, "g5", new_night, 10, "Player Two", 20, 8, 3, 7, 2, 2))
    fake_db.teams.append(team_row(10, "g5", new_night))
    # ESPN corrected g1: player 3 had 20 points, not 18.
    fake_db.players = [dict(r, pts=20.0) if (r["player_id"], r["game_id"]) == (3, "g1") else r
                       for r in fake_db.players]
    data_generation.bump(data_generation.BOX_SCORES, [new_night])
    data_generation.bump(data_generation.BOX_SCORES, [D1])

    refreshed = await box_score_store.snapshot(SEASON)
    assert fake_db.calls == [None, sorted([D1, new_night])]
    expected = SeasonBoxScores(SEASON, *frames(*[
        [r for r in rows if r["season"] == SEASON] for rows in (fake_db.players, fake_db.teams)
    ]))
    assert_frame_equal(refreshed.players, expected.players)
    assert_frame_equal(refreshed.teams, expected.teams)
    assert refreshed.player_totals(3, D1, D1)[0]["pts"] == 20.0


@pytest.mark.asyncio
async def test_a_write_without_dates_rereads_the_season(fake_db):
    await box_score_store.snapshot(SEASON)
    data_generation.bump(data_generation.BOX_SCORES)          # e.g. truncate + bootstrap
    await box_score_store.snapshot(SEASON)
    assert fake_db.calls == [None, None]


@pytest.mark.asyncio
async def test_a_write_during_the_read_is_read_again(fake_db, monkeypatch):
    read = fake_db.get_season_box_rows

    async def read_then_write(season, dates=None):
        result = await read(season, dates)
        data_generation.bump(data_generation.BOX_SCORES, [D6])   # lands after the rows were read
        return result

    monkeypatch.setattr(fake_db, "get_season_box_rows", read_then_write)
    await box_score_store.snapshot(SEASON)
    await box_score_store.snapshot(SEASON)
    assert fake_db.calls == [None, [D6]]


@pytest.mark.asyncio
async def test_a_failed_read_falls_back_then_retries(fake_db, monkeypatch):
    fake_db.fail = True
    assert await box_score_store.snapshot(SEASON) is None
    assert await box_score_store.snapshot(SEASON) is None       # within the back-off: no new read
    assert fake_db.calls == [None]
    fake_db.fail = False
    box_score_store.store._failed_at -= box_score_store.RETRY_AFTER_FAILURE_S
    assert await box_score_store.snapshot(SEASON) is not None
    assert fake_db.calls == [None, None]


@pytest.mark.asyncio
async def test_a_failed_refresh_does_not_serve_stale_rows(fake_db):
    await box_score_store.snapshot(SEASON)
    data_generation.bump(data_generation.BOX_SCORES, [D6])
    fake_db.fail = True
    assert await box_score_store.snapshot(SEASON) is None       # callers use the SQL
    assert box_score_store.store.peek(SEASON) is None


@pytest.mark.asyncio
async def test_whole_season_reread_after_the_safety_cap(fake_db):
    await box_score_store.snapshot(SEASON)
    box_score_store.store._full_loaded_at -= box_score_store.FULL_RELOAD_S
    await box_score_store.snapshot(SEASON)
    assert fake_db.calls == [None, None]


@pytest.mark.asyncio
async def test_refresh_after_write(fake_db):
    await box_score_store.refresh_after_write()
    assert fake_db.calls == []                                  # never loaded: stays lazy
    await box_score_store.snapshot(SEASON)
    await box_score_store.refresh_after_write()
    assert fake_db.calls == [None]                              # nothing written: nothing read
    data_generation.bump(data_generation.BOX_SCORES, [D6])
    await box_score_store.refresh_after_write()
    assert fake_db.calls == [None, [D6]]
    # The daily full re-read rides on the nightly while the database is awake.
    box_score_store.store._full_loaded_at -= box_score_store.EAGER_FULL_RELOAD_S
    await box_score_store.refresh_after_write()
    assert fake_db.calls == [None, [D6], None]


# --- the services read it ----------------------------------------------------

@pytest.mark.asyncio
async def test_player_stats_are_served_without_the_db(monkeypatch):
    from app.services import nba_player_service as nps

    load_store(*current_rows())
    monkeypatch.setattr(nps, "get_player_bio", lambda pid: MagicMock(display_name="Player One Jr"))
    service = nps.NbaPlayerService()
    service.db_service = MagicMock(
        aggregate_single_player_games=AsyncMock(), get_latest_game_date=AsyncMock(),
        get_player_box_logs=AsyncMock(),
    )
    stats = await service.get_stats(1, StatTimePeriod.SEASON)
    assert stats.has_data and stats.totals.gp == 2 and stats.totals.pts == 47.0
    assert (stats.actual_start, stats.actual_end) == (D1, D6)
    assert stats.averages.pts == 23.5
    service.db_service.aggregate_single_player_games.assert_not_called()
    service.db_service.get_latest_game_date.assert_not_called()


@pytest.mark.asyncio
async def test_player_stats_fall_back_to_the_sql_without_the_store(monkeypatch):
    from app.services import nba_player_service as nps

    monkeypatch.setattr(box_score_store.store, "_db", lambda: MagicMock(get_season_box_rows=AsyncMock(return_value=None)))
    monkeypatch.setattr(nps, "get_player_bio", lambda pid: MagicMock(display_name="X"))
    service = nps.NbaPlayerService()
    row = {"player_id": 1, "player_name": "X", "gp": 1, "pts": 10.0, "min": 30.0}
    service.db_service = MagicMock(
        aggregate_single_player_games=AsyncMock(return_value=(row, D1, D1)),
        get_latest_game_date=AsyncMock(return_value=D6),
    )
    stats = await service.get_stats(1, StatTimePeriod.SEASON)
    assert stats.totals.pts == 10.0
    service.db_service.aggregate_single_player_games.assert_awaited_once()


@pytest.mark.asyncio
async def test_windowed_players_aggregate_is_served_without_the_db():
    from app.services import player_service

    snapshot = load_store(*current_rows())
    db = MagicMock(aggregate_player_games=AsyncMock(), get_latest_game_date=AsyncMock())
    agg, start, end = await player_service.compute_windowed_agg(StatTimePeriod.LAST_7, db)
    window = StatTimePeriod.resolve_window(StatTimePeriod.LAST_7, None, None, player_service.settings.season_start,
                                           today=D6)
    expected, expected_start, expected_end = snapshot.aggregate_players(*window)
    assert_frame_equal(agg, expected)
    assert (start, end) == (expected_start, expected_end) and end == D6
    db.aggregate_player_games.assert_not_called()
    db.get_latest_game_date.assert_not_called()


@pytest.mark.asyncio
async def test_trends_read_this_season_without_the_db(monkeypatch):
    """Usage & Role, Category Movers, Minutes Movers, the regression's
    season and window shooting and a player's chart: after the nightly they no
    longer wake the database (only the prior-seasons baseline is read)."""
    from app.services import trend_service

    snapshot = load_store(*current_rows())
    service = trend_service.TrendService()
    service._db = MagicMock(**{name: AsyncMock(side_effect=AssertionError(name)) for name in (
        "aggregate_shooting_by_player", "get_usage_components", "get_games_since", "get_player_game_log")})
    start = WINDOWS[0][0]
    monkeypatch.setattr(trend_service.settings, "season_start", start)

    assert_frame_equal(await service._get_season_usage(SEASON, D6), snapshot.usage_components(start, D6))
    assert_frame_equal(await service._get_season_shooting(SEASON, D6), snapshot.shooting_by_player(start, D6))
    assert_frame_equal(await service._window_shooting(SEASON, D4, D6), snapshot.shooting_by_player(D4, D6))
    assert await service._games_since(D4) == {3: 2, 4: 1, 1: 1, 2: 1}


@pytest.mark.asyncio
async def test_trends_fall_back_to_the_sql(monkeypatch):
    from app.services import trend_service

    monkeypatch.setattr(box_score_store.store, "_db", lambda: MagicMock(get_season_box_rows=AsyncMock(return_value=None)))
    service = trend_service.TrendService()
    usage = pl.DataFrame({"player_id": [1]})
    service._db = MagicMock(get_usage_components=AsyncMock(return_value=usage),
                            get_games_since=AsyncMock(return_value={1: 3}))
    assert_frame_equal(await service._get_season_usage(SEASON, D6), usage)
    assert await service._games_since(D4) == {1: 3}
    service._db.get_usage_components.assert_awaited_once()


@pytest.mark.asyncio
async def test_games_since_last_season_goes_to_the_sql():
    from app.services import trend_service

    load_store(*current_rows())
    service = trend_service.TrendService()
    service._db = MagicMock(get_games_since=AsyncMock(return_value={1: 9}))
    assert await service._games_since(D1 - timedelta(days=30)) == {1: 9}


# --- parity with the SQL ---------------------------------------------------

def _find_initdb() -> str | None:
    found = shutil.which("initdb")
    if found:
        return found
    candidates = sorted(glob.glob("/usr/lib/postgresql/*/bin/initdb"))
    return candidates[-1] if candidates else None


@pytest.fixture(scope="module")
def pg_url():
    url = os.environ.get("TEST_DATABASE_URL")
    if url:
        yield url
        return
    initdb = _find_initdb()
    if initdb is None:
        pytest.skip("no PostgreSQL to run the SQL on (set TEST_DATABASE_URL)")
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        pytest.skip("initdb does not run as root (set TEST_DATABASE_URL)")
    pg_ctl = str(Path(initdb).with_name("pg_ctl"))
    tmp = tempfile.mkdtemp(prefix="boxpg-")
    data = os.path.join(tmp, "data")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    try:
        subprocess.run([initdb, "-D", data, "-U", "postgres", "-A", "trust"], check=True, capture_output=True)
        subprocess.run(
            [pg_ctl, "-D", data, "-w", "-l", os.path.join(tmp, "log"),
             "-o", f"-p {port} -k {tmp} -c listen_addresses=''", "start"],
            check=True, capture_output=True,
        )
    except (OSError, subprocess.CalledProcessError) as e:
        shutil.rmtree(tmp, ignore_errors=True)
        pytest.skip(f"could not start a PostgreSQL: {e}")
    try:
        yield f"postgresql://postgres@/postgres?host={tmp}&port={port}"
    finally:
        subprocess.run([pg_ctl, "-D", data, "-m", "immediate", "stop"], capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)


def _tuples(rows, cols):
    return [tuple(r[c] for c in cols) for r in rows]


@asynccontextmanager
async def seeded_db(url, monkeypatch, players, teams):
    import asyncpg

    from app.services import db_service as dbm

    monkeypatch.setattr(dbm.settings, "database_url", url)
    monkeypatch.setattr(dbm.settings, "db_read_only", False)
    db = dbm.DBService()
    previous = db._pool
    db._pool = None
    conn = await asyncpg.connect(url)
    try:
        await conn.execute("DROP TABLE IF EXISTS fs_player_games, fs_team_games, model_nightly_runs, "
                           "model_eval_results CASCADE")
        root = Path(__file__).resolve().parents[2]
        await conn.execute((root / "migrations" / "create_model_pipeline_tables.sql").read_text())
        await conn.execute((root / "migrations" / "add_fs_player_games_season_date_index.sql").read_text())
    finally:
        await conn.close()
    assert await db.insert_fs_rows(_tuples(players, _PLAYER_COLS), _tuples(teams, _TEAM_COLS))
    try:
        yield db
    finally:
        await db.close()
        db._pool = previous


async def assert_matches_sql(db, snapshot: SeasonBoxScores):
    # Not vacuous: the SQL does answer with rows.
    assert (await db.aggregate_single_player_games(1, date(2025, 10, 22), D6, SEASON))[0]["gp"] == 2
    assert len(await db.get_player_box_logs(4, SEASON)) >= 2
    assert snapshot.latest_game_date() == await db.get_latest_game_date(SEASON)
    player_ids = sorted(set(snapshot.players["player_id"].to_list()) | {999})
    for start, end in WINDOWS:
        for pid in player_ids:
            assert snapshot.player_totals(pid, start, end) == \
                await db.aggregate_single_player_games(pid, start, end, SEASON), (pid, start, end)
        mem, mem_start, mem_end = snapshot.aggregate_players(start, end)
        sql, sql_start, sql_end = await db.aggregate_player_games(start, end, SEASON)
        assert (mem_start, mem_end) == (sql_start, sql_end)
        if sql.is_empty():
            assert mem.is_empty() and mem.columns == sql.columns
        else:
            assert_frame_equal(mem, sql.sort("player_id"))
    for pid in player_ids:
        sql_logs = await db.get_player_box_logs(pid, SEASON)
        mem_logs = snapshot.player_box_logs(pid)
        assert mem_logs == sql_logs, pid
        assert [list(r) for r in mem_logs] == [list(r) for r in sql_logs]     # same keys, same order
    await assert_trend_reads_match_sql(db, snapshot, player_ids)


def _same_frame(mem: pl.DataFrame, sql: pl.DataFrame, order_by: list[str] | None) -> None:
    """Same columns, dtypes and values; ``order_by`` for a query without an
    ORDER BY (the store answers in that order)."""
    if sql.is_empty():
        assert mem.is_empty() and mem.columns == sql.columns
    else:
        assert_frame_equal(mem, sql.sort(order_by) if order_by else sql)


async def assert_trend_reads_match_sql(db, snapshot: SeasonBoxScores, player_ids: list[int]):
    season_start = WINDOWS[0][0]
    # Not vacuous.
    assert not (await db.get_usage_components(SEASON, season_start, D6)).is_empty()
    assert await db.get_games_since(D1)
    for start, end in WINDOWS:
        _same_frame(snapshot.shooting_by_player(start, end),
                    await db.aggregate_shooting_by_player([SEASON], start=start, end=end), ["player_id"])
        _same_frame(snapshot.usage_components(start, end),
                    await db.get_usage_components(SEASON, start, end), ["game_date", "game_id", "player_id"])
        for pid in player_ids:
            _same_frame(snapshot.player_game_log(pid, start, end),
                        await db.get_player_game_log(pid, SEASON, start, end), None)
    first = snapshot.players["game_date"].min()
    for since in (D1 - timedelta(days=300), D1 - timedelta(days=1), D1, D2, D3, D4, D6, D6 + timedelta(days=1)):
        counts = snapshot.games_since(since)
        if since < first:
            assert counts is None, since      # reaches into last season: the SQL answers
        else:
            assert counts == await db.get_games_since(since), since


@pytest.mark.asyncio
async def test_answers_match_the_sql(pg_url, monkeypatch):
    players, teams = season_rows()
    async with seeded_db(pg_url, monkeypatch, players, teams) as db:
        snapshot = await box_score_store.snapshot(SEASON)
        assert snapshot is not None and snapshot.players.height == len(current_rows()[0])
        await assert_matches_sql(db, snapshot)


@pytest.mark.asyncio
async def test_still_matches_after_a_night_and_a_correction(pg_url, monkeypatch):
    players, teams = season_rows()
    async with seeded_db(pg_url, monkeypatch, players, teams) as db:
        await box_score_store.snapshot(SEASON)
        reads = []
        original = db.get_season_box_rows

        async def spy(season, dates=None):
            reads.append(dates)
            return await original(season, dates)

        monkeypatch.setattr(db, "get_season_box_rows", spy)

        night = D6 + timedelta(days=2)
        new_players = [_line(4, "g5", night, 30, "Player Four", 38, 40, 15, 25, 8, 9, matchup="CCC vs. BBB"),
                       _line(3, "g5", night, 20, "Player Three", 30, 9, 4, 12, 1, 2, matchup="BBB @ CCC")]
        new_teams = [team_row(30, "g5", night, pts=125), team_row(20, "g5", night, pts=100)]
        assert await db.insert_fs_rows(_tuples(new_players, _PLAYER_COLS), _tuples(new_teams, _TEAM_COLS))
        await assert_matches_sql(db, await box_score_store.snapshot(SEASON))
        assert reads == [[night]]

        corrected = [dict(r, pts=r["pts"] + 2, fgm=r["fgm"] + 1) for r in players
                     if r["game_id"] == "g1" and r["player_id"] == 3]
        assert await db.apply_corrections(_tuples(corrected, _PLAYER_COLS), [], [])
        await assert_matches_sql(db, await box_score_store.snapshot(SEASON))
        assert reads == [[night], [D1]]
