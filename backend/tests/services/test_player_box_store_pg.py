"""The in-memory box-score store against the SQL it replaces, on a real Postgres.

Runs only with TEST_DATABASE_URL set to a scratch database (its fs_* tables are
dropped and recreated), e.g.

    TEST_DATABASE_URL=postgresql://postgres@localhost:55432/postgres uv run pytest tests/services/test_player_box_store_pg.py

Every player of a generated season (trades, a name change, DNPs, a missing team
row, an earlier season in the same tables) is asked for every stats window the
profile offers, through DBService.aggregate_single_player_games and through the
store, and the two must be equal value for value and type for type. Same for
get_player_box_logs, get_player_game_log (the trends chart) and
fetch_team_player_b2b_minutes (the back-to-back page), and for every team the
With / Without page's rows. Then nights are added
and corrected through DBService's own writers, and the store, refreshed
incrementally from the dates those writes report, must still match the SQL.
"""

import json
import math
import operator
import os
import random
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from polars.testing import assert_frame_equal

from app.config import settings
from app.services import player_box_store, with_without_service
from app.services.db_service import DBService, SEASON_BOX_PLAYER_COLS, SEASON_BOX_TEAM_COLS
from app.services.roster_stints.service import RosterStintsService
from app.utils import data_generation
from app.utils.frames import records_frame

DSN = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="TEST_DATABASE_URL not set (needs a scratch Postgres)")

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations"
# Recorded SQL results on a small season, for the test that runs without a
# database (test_player_box_store.py). Rewritten by
# REGENERATE_BOX_STORE_GOLDEN=1 with TEST_DATABASE_URL set.
GOLDEN = Path(__file__).resolve().parents[1] / "fixtures" / "box_store_sql_golden.json"
SEASON_START = date(2025, 10, 21)
PLAYER_COLS = (
    "player_id", "game_id", "season", "game_date", "player_name", "team_id", "matchup", "position",
    "min", "pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk", "tov",
    "fgm", "fga", "ftm", "fta", "pf", "plus_minus",
)


def _player_row(rng, pid, name, team, abbr, opp_abbr, home, game_id, season, day, dnp):
    minutes = 0.0 if dnp else float(rng.randint(4, 42)) + rng.choice([0.0, 0.0, 0.0, 0.5, 0.25])
    if dnp:
        stats = dict.fromkeys(("pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk", "tov",
                               "fgm", "fga", "ftm", "fta", "pf", "plus_minus"), 0.0)
    else:
        fga = rng.randint(0, 22)
        fgm = rng.randint(0, fga)
        fg3a = rng.randint(0, min(fga, 10))
        fg3m = rng.randint(0, min(fg3a, fgm))
        fta = rng.choice([0, 0, rng.randint(1, 12)])
        ftm = rng.randint(0, fta)
        oreb, dreb = rng.randint(0, 4), rng.randint(0, 10)
        stats = {
            "pts": float(2 * (fgm - fg3m) + 3 * fg3m + ftm), "reb": float(oreb + dreb),
            "oreb": float(oreb), "dreb": float(dreb), "ast": float(rng.randint(0, 11)),
            "fg3m": float(fg3m), "fg3a": float(fg3a), "stl": float(rng.randint(0, 3)),
            "blk": float(rng.randint(0, 3)), "tov": float(rng.randint(0, 5)), "fgm": float(fgm),
            "fga": float(fga), "ftm": float(ftm), "fta": float(fta), "pf": float(rng.randint(0, 6)),
            "plus_minus": float(rng.randint(-25, 25)),
        }
    matchup = f"{abbr} vs. {opp_abbr}" if home else f"{abbr} @ {opp_abbr}"
    # Listed at another position every few weeks, as ESPN does for some players.
    position = ("G", "F", "C", "PG", "")[(pid + day.toordinal() // 9) % 5]
    return (pid, game_id, season, day, name, team, matchup, position, minutes, *(stats[c] for c in PLAYER_COLS[9:]))


def _team_row(game_id, season, day, team, abbr, opp_abbr, home, lines):
    total = lambda c: float(sum(r[PLAYER_COLS.index(c)] for r in lines))  # noqa: E731
    matchup = f"{abbr} vs. {opp_abbr}" if home else f"{abbr} @ {opp_abbr}"
    fga = total("fga")
    return (team, game_id, season, day, f"Team {team}", matchup, total("pts"), total("reb"), total("ast"),
            total("stl"), total("blk"), total("fg3m"), (total("fgm") / fga) if fga else 0.0, fga,
            total("fta"), total("tov"))


def _night(rng, season, day, day_index, roster, *, drop_team_row=False):
    """Every team plays once, in games of two teams. ``drop_team_row``: the
    first game's home team has no fs_team_games row (the game log's LEFT JOIN)."""
    teams = sorted(roster)
    rng.shuffle(teams)
    players, team_rows = [], []
    for g in range(0, len(teams), 2):
        home, away = teams[g], teams[g + 1]
        game_id = f"40180{season[-2:]}{day_index:03d}{g // 2}"
        for team, opp, is_home in ((home, away, True), (away, home, False)):
            lines = [
                _player_row(rng, pid, name, team, f"T{team}", f"T{opp}", is_home, game_id, season, day,
                            dnp=rng.random() < 0.15)
                for pid, name in roster[team]
            ]
            players += lines
            if not (drop_team_row and g == 0 and is_home):
                team_rows.append(_team_row(game_id, season, day, team, f"T{team}", f"T{opp}", is_home, lines))
    return players, team_rows


def _season(rng, season, days, first_day_index=0, start=SEASON_START, trade_on=None, teams=10, per_team=11):
    roster = {t: [(t * 100 + k, f"Player {t}-{k}") for k in range(per_team)] for t in range(1, teams + 1)}
    players, teams = [], []
    for i in range(days):
        day_index = first_day_index + i
        if trade_on is not None and day_index == trade_on:
            # 105 goes to team 2 under a new name; 201 goes to team 1.
            roster[1] = [(201, "Player 2-1") if p == 105 else (p, n) for p, n in roster[1]]
            roster[2] = [(105, "Player 1-5 Jr.") if p == 201 else (p, n) for p, n in roster[2]]
        if day_index % 4 == 3:
            continue   # an off day
        p, t = _night(rng, season, start + timedelta(days=day_index), day_index, roster,
                      drop_team_row=day_index == 9)
        players += p
        teams += t
    return players, teams


@pytest_asyncio.fixture
async def pg_db(monkeypatch):
    import asyncpg

    conn = await asyncpg.connect(DSN)
    try:
        await conn.execute("DROP TABLE IF EXISTS fs_player_games, fs_team_games, model_nightly_runs, "
                           "model_eval_results CASCADE")
        await conn.execute((MIGRATIONS / "create_model_pipeline_tables.sql").read_text())
        await conn.execute((MIGRATIONS / "add_fs_player_games_season_date_index.sql").read_text())
    finally:
        await conn.close()
    monkeypatch.setattr(settings, "db_enabled", True)
    monkeypatch.setattr(settings, "database_url", DSN)
    monkeypatch.setattr(settings, "db_read_only", False)
    monkeypatch.setattr(settings, "season_start", SEASON_START)
    db = DBService()
    await db.close()
    data_generation.reset()
    player_box_store.clear()
    yield db
    await db.close()
    player_box_store.clear()
    data_generation.reset()


def _same_frame(a, b) -> bool:
    """Equal columns, dtypes and values (NaN equal to NaN, as a missing team
    value reads back from either side)."""
    if a.columns != b.columns or a.dtypes != b.dtypes or a.height != b.height:
        return False
    for x, y in zip(a.rows(), b.rows()):
        for u, v in zip(x, y):
            if not (u == v or (isinstance(u, float) and isinstance(v, float) and math.isnan(u) and math.isnan(v))):
                return False
    return True


def _game_log_windows(anchor: date):
    """The trends chart's window (season start to the anchor), and others."""
    return [(SEASON_START, anchor), (anchor - timedelta(days=14), anchor),
            (SEASON_START - timedelta(days=200), SEASON_START - timedelta(days=100))]


def _b2b_date_sets(rows):
    """Date sets as the back-to-back page asks: consecutive days, one, none
    played, and every date."""
    days = sorted({r[3] for r in rows})
    return [days[:2], days[3:5], [days[-1]], [days[0] - timedelta(days=50)], days]


async def _assert_b2b_and_game_logs_match_sql(db, store, season, player_ids, team_ids, rows, anchor):
    for pid in player_ids:
        for start, end in _game_log_windows(anchor):
            sql = await db.get_player_game_log(pid, season, start, end)
            assert _same_frame(store.game_log(pid, start, end), sql), (pid, start, end)
    key = operator.itemgetter("player_id", "game_date")
    for team in team_ids:
        for dates in _b2b_date_sets(rows):
            sql = sorted(await db.fetch_team_player_b2b_minutes(team, season, dates), key=key)
            mem = sorted(store.team_minutes(team, dates), key=key)
            assert mem == sql, (team, dates)
            assert [[type(v) for v in r.values()] for r in mem] == [[type(v) for v in r.values()] for r in sql]
            assert [list(r) for r in mem] == [list(r) for r in sql]


def _windows(anchor: date):
    """Every window the profile offers (as StatTimePeriod.resolve_window builds
    them), plus custom ranges that are empty, partial and out of the season."""
    return [
        (SEASON_START, anchor), (anchor - timedelta(days=6), anchor), (anchor - timedelta(days=14), anchor),
        (anchor - timedelta(days=29), anchor), (anchor, anchor), (anchor - timedelta(days=1), anchor - timedelta(days=1)),
        (SEASON_START + timedelta(days=3), SEASON_START + timedelta(days=11)),
        (SEASON_START - timedelta(days=200), SEASON_START - timedelta(days=100)),
        (anchor + timedelta(days=1), anchor + timedelta(days=30)),
    ]


async def _assert_matches_sql(db: DBService, season: str, player_ids, anchor: date):
    store = await player_box_store.get_store(season, db)
    assert store is not None
    compared = 0
    for pid in player_ids:
        for start, end in _windows(anchor):
            sql = await db.aggregate_single_player_games(pid, start, end, season)
            mem = store.aggregate(pid, start, end)
            assert mem == sql, (pid, start, end)
            if sql[0] is not None:
                assert list(mem[0]) == list(sql[0])
                assert {k: type(v) for k, v in mem[0].items()} == {k: type(v) for k, v in sql[0].items()}
                compared += 1
        sql_logs = await db.get_player_box_logs(pid, season)
        mem_logs = store.box_logs(pid)
        assert mem_logs == sql_logs, pid
        assert [list(r) for r in mem_logs] == [list(r) for r in sql_logs]
        assert [{k: type(v) for k, v in r.items()} for r in mem_logs] == \
               [{k: type(v) for k, v in r.items()} for r in sql_logs]
    assert compared > 0
    return store


async def _assert_team_seasons_match_sql(store, season, team_ids):
    """Every team's games and lines for With / Without: same rows, order and types."""
    listed = 0
    for team in team_ids:
        sql_games, sql_rows = await with_without_service._query(team, season)
        games, rows = store.team_season(team, with_without_service._COLUMNS)
        assert with_without_service._games(games) == sql_games, team
        assert rows == sql_rows, team
        assert [list(r) for r in rows] == [list(r) for r in sql_rows]
        assert [[type(v) for v in r.values()] for r in rows] == [[type(v) for v in r.values()] for r in sql_rows]
        listed += len(games)
    assert listed > 0


async def _assert_all_match_sql(db, season, player_ids, anchor, rows):
    store = await _assert_matches_sql(db, season, player_ids, anchor)
    teams = sorted({r[5] for r in rows}) + [99]
    await _assert_b2b_and_game_logs_match_sql(db, store, season, player_ids, teams, rows, anchor)
    await _assert_team_seasons_match_sql(store, season, teams)
    return store


@pytest.mark.asyncio
async def test_store_matches_sql_then_stays_matched_through_writes(pg_db):
    db = pg_db
    rng = random.Random(20261207)
    season = player_box_store.current_season()
    prior = player_box_store.current_season().split("-")[0]
    prior_season = f"{int(prior) - 1}-{prior[-2:]}"

    # An earlier season in the same tables (must never show) and 30 days of this one.
    old_players, old_teams = _season(rng, prior_season, 12, start=SEASON_START - timedelta(days=365))
    players, teams = _season(rng, season, 30, trade_on=17)
    assert await db.insert_fs_rows(old_players + players, old_teams + teams)

    everyone = sorted({r[0] for r in players} | {999999})
    anchor = max(r[3] for r in players)
    store = await _assert_all_match_sql(db, season, everyone, anchor, players)
    full_load_rows = store.players.height

    # The nightly records the next nights (incremental insert)...
    more_players, more_teams = _season(rng, season, 6, first_day_index=30, trade_on=None)
    assert await db.insert_fs_rows(more_players, more_teams)
    # ...and the correction sweep rewrites lines of an older night, adds one, and fixes a team row.
    night = players[0][3]
    fixed = [r for r in players if r[3] == night][:4]
    corrected = [r[:9] + (r[9] + 2.0, r[10] + 1.0) + r[11:] for r in fixed]
    added = [(424242, fixed[0][1], season, night, "Late Addition", fixed[0][5], fixed[0][6], "F",
              7.0, 3.0, 2.0, 1.0, 1.0, 0.0, 1.0, 2.0, 0.0, 0.0, 1.0, 1.0, 3.0, 1.0, 2.0, 1.0, -3.0)]
    team_fix = [r[:6] + (r[6] + 2.0,) + r[7:] for r in teams if r[3] == night][:1]
    assert await db.apply_corrections(corrected + added, team_fix, [])

    loads = []
    real_load = db.load_season_box_rows

    async def spy(season_arg, since=None):
        loads.append(since)
        return await real_load(season_arg, since)

    db.load_season_box_rows = spy
    try:
        anchor = max(r[3] for r in more_players)
        await _assert_all_match_sql(db, season, everyone + [424242], anchor, players + more_players)
    finally:
        del db.load_season_box_rows
    # One read, from the oldest night written, not a full reload.
    assert loads == [night]
    store = await player_box_store.get_store(season, db)
    assert store.players.height == full_load_rows + len(more_players) + 1


@pytest.mark.asyncio
async def test_reals_on_the_wire_build_the_same_store(pg_db):
    """The loader casts the stats to real; the store must hold exactly what the
    uncast doubles give, with the same columns, dtypes and order."""
    db = pg_db
    season = player_box_store.current_season()
    players, teams = _season(random.Random(11), season, 12)
    assert await db.insert_fs_rows(players, teams)
    pool = await db._get_pool()
    for since in (None, SEASON_START + timedelta(days=5)):
        where = "season = $1" + (" AND game_date >= $2" if since else "")
        args = (season, since) if since else (season,)
        async with pool.acquire() as conn:
            plain = [
                records_frame(await conn.fetch(f"SELECT {', '.join(cols)} FROM {table} WHERE {where}", *args))
                for cols, table in ((SEASON_BOX_PLAYER_COLS, "fs_player_games"),
                                    (SEASON_BOX_TEAM_COLS, "fs_team_games"))
            ]
        cast = await db.load_season_box_rows(season, since)
        assert [f.columns for f in cast] == [f.columns for f in plain]
        want = player_box_store.SeasonBoxStore(season, *plain, generation=0)
        got = player_box_store.SeasonBoxStore(season, *cast, generation=0)
        assert got.players.height > 0 and got.teams.height > 0
        assert_frame_equal(got.players, want.players, check_exact=True)
        assert_frame_equal(got.teams.sort(["team_id", "game_id"]), want.teams.sort(["team_id", "game_id"]),
                           check_exact=True)


@pytest.mark.asyncio
async def test_a_night_written_elsewhere_shows_after_the_age_cap(pg_db, monkeypatch):
    """A night another process recorded (no generation bump here) is read once
    the store passes data_generation.MAX_AGE_S, from the night after its newest."""
    db = pg_db
    rng = random.Random(7)
    season = player_box_store.current_season()
    players, teams = _season(rng, season, 10)
    assert await db.insert_fs_rows(players, teams)
    store = await player_box_store.get_store(season, db)
    newest = store.max_date

    more_players, more_teams = _season(rng, season, 3, first_day_index=10)
    import asyncpg
    conn = await asyncpg.connect(DSN)
    try:
        await conn.executemany(
            f"INSERT INTO fs_player_games ({', '.join(PLAYER_COLS)}) VALUES "
            f"({', '.join(f'${i + 1}' for i in range(len(PLAYER_COLS)))})", more_players)
    finally:
        await conn.close()
    assert (await player_box_store.get_store(season, db)) is store   # still within the cap

    store.synced_at -= data_generation.MAX_AGE_S + 1
    refreshed = await player_box_store.get_store(season, db)
    assert refreshed is not store
    assert refreshed.players.height == store.players.height + len(more_players)
    pid = more_players[0][0]
    anchor = max(r[3] for r in more_players)
    assert refreshed.aggregate(pid, SEASON_START, anchor) == \
        await db.aggregate_single_player_games(pid, SEASON_START, anchor, season)
    assert newest < anchor


def _iso(value):
    return value.isoformat() if isinstance(value, date) else value


def _golden_season():
    """The small fixture season: 4 teams of 7, eleven days with a trade (and its
    name change), DNPs, fractional minutes, an off day, a missing team row; and
    a few days of the season before, which must never show."""
    rng = random.Random(42)
    season = player_box_store.current_season()
    first = season.split("-")[0]
    prior_season = f"{int(first) - 1}-{first[-2:]}"
    old_p, old_t = _season(rng, prior_season, 3, start=SEASON_START - timedelta(days=365), teams=4, per_team=7)
    players, teams = _season(rng, season, 11, trade_on=6, teams=4, per_team=7)
    return season, old_p + players, old_t + teams, players


@pytest.mark.asyncio
async def test_golden_file_is_what_the_sql_returns(pg_db):
    """The recorded results the database-less test compares the store against
    are the SQL's own, on its rows."""
    db = pg_db
    season, player_rows, team_rows, current = _golden_season()
    if os.environ.get("REGENERATE_BOX_STORE_GOLDEN") != "1":
        recorded = json.loads(GOLDEN.read_text())
        player_rows = [tuple(r[:3]) + (date.fromisoformat(r[3]),) + tuple(r[4:]) for r in recorded["player_rows"]]
        team_rows = [tuple(r[:3]) + (date.fromisoformat(r[3]),) + tuple(r[4:]) for r in recorded["team_rows"]]
        current = [r for r in player_rows if r[2] == season]
    assert await db.insert_fs_rows(player_rows, team_rows)

    anchor = max(r[3] for r in current)
    aggregate_keys, box_log_keys = None, None
    aggregates, box_logs, game_logs, b2b_minutes = [], {}, [], []
    for pid in sorted({r[0] for r in current} | {999999}):
        for start, end in _windows(anchor):
            row, actual_start, actual_end = await db.aggregate_single_player_games(pid, start, end, season)
            if row is not None:
                aggregate_keys = list(row)
            aggregates.append([pid, start.isoformat(), end.isoformat(),
                               None if row is None else list(row.values()), _iso(actual_start), _iso(actual_end)])
        logs = await db.get_player_box_logs(pid, season)
        if logs:
            box_log_keys = list(logs[0])
        box_logs[str(pid)] = [[_iso(v) for v in r.values()] for r in logs]
        for start, end in _game_log_windows(anchor):
            frame = await db.get_player_game_log(pid, season, start, end)
            game_logs.append([pid, start.isoformat(), end.isoformat(),
                              {name: str(dtype) for name, dtype in frame.schema.items()},
                              [[_iso(v) for v in r] for r in frame.rows()]])
    for team in sorted({r[5] for r in current}) + [99]:
        for dates in _b2b_date_sets(current):
            rows = await db.fetch_team_player_b2b_minutes(team, season, dates)
            rows = sorted(rows, key=lambda r: (r["player_id"], r["game_date"]))
            b2b_minutes.append([team, [d.isoformat() for d in dates],
                                [{k: _iso(v) for k, v in r.items()} for r in rows]])
    team_seasons = {}
    for team in sorted({r[5] for r in current}) + [99]:
        games, rows = await with_without_service._query(team, season)
        team_seasons[str(team)] = [[{k: v for k, v in g.items() if k != "date_obj"} for g in games], rows]
    payload = {
        "season": season,
        "season_start": SEASON_START.isoformat(),
        "anchor": anchor.isoformat(),
        "player_cols": list(PLAYER_COLS),
        "team_cols": ["team_id", "game_id", "season", "game_date", "team_name", "matchup", "pts", "reb", "ast",
                      "stl", "blk", "fg3m", "fg_pct", "fga", "fta", "tov"],
        "player_rows": [[_iso(v) for v in r] for r in player_rows],
        "team_rows": [[_iso(v) for v in r] for r in team_rows],
        "aggregate_keys": aggregate_keys,
        "aggregates": aggregates,
        "box_log_keys": box_log_keys,
        "box_logs": box_logs,
        "game_logs": game_logs,
        "b2b_minutes": b2b_minutes,
        "team_seasons": team_seasons,
    }
    if os.environ.get("REGENERATE_BOX_STORE_GOLDEN") == "1":
        GOLDEN.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    assert json.loads(GOLDEN.read_text()) == json.loads(json.dumps(payload))


@pytest.mark.asyncio
async def test_published_stints_are_what_the_database_stores(pg_db):
    """A rebuild publishes the records it wrote; reading them back gives the same."""
    import asyncpg

    from app.services.roster_stints import service as stints_service
    from app.services.roster_stints.replay import Stint

    conn = await asyncpg.connect(DSN)
    try:
        await conn.execute("DROP TABLE IF EXISTS nba_roster_stints")
        await conn.execute((MIGRATIONS / "create_nba_roster_stints.sql").read_text())
    finally:
        await conn.close()
    service = stints_service.RosterStintsService(pg_db)
    stints = {
        1: [Stint(3, date(2026, 10, 20), date(2026, 11, 2), False, "feed"),
            Stint(4, date(2026, 11, 3), None, True, "feed+box")],
        2: [Stint(3, date(2026, 10, 25), None, False, "box")],
    }
    written = await service._write("2026-27", stints, {1: "A"}, {2: "C"})
    stints_service._publish("2026-27", written)
    published = stints_service._season_stints.by_team
    stints_service.clear_cache()
    assert await service.load_season("2026-27") is True
    assert stints_service._season_stints.by_team == published
    assert sorted(published) == [3, 4]


async def _assert_stints_appearances_match_sql(db, season, monkeypatch):
    """RosterStintsService's read through the store against its own SQL."""
    service = RosterStintsService(db)
    mem = await service._appearances(season)
    mem_positions = service._positions
    with monkeypatch.context() as m:
        m.setattr(player_box_store, "get_store", AsyncMock(return_value=None))
        sql = await service._appearances(season)
    # Rows of one date come in no particular order from the SQL.
    assert sorted(mem) == sorted(sql)
    assert [r[3] for r in mem] == [r[3] for r in sql]
    assert {tuple(map(type, r)) for r in mem} == {tuple(map(type, r)) for r in sql}
    assert mem_positions == service._positions
    assert {r[0]: r[1] for r in mem} == {r[0]: r[1] for r in sql}   # latest name wins
    return mem


@pytest.mark.asyncio
async def test_stints_appearances_match_sql_before_and_after_a_night(pg_db, monkeypatch):
    db = pg_db
    season = player_box_store.current_season()
    assert await _assert_stints_appearances_match_sql(db, season, monkeypatch) == []
    rng = random.Random(11)
    players, teams = _season(rng, season, 30, trade_on=17)
    assert await db.insert_fs_rows(players, teams)
    assert len(await _assert_stints_appearances_match_sql(db, season, monkeypatch)) == len(players)
    more_players, more_teams = _season(rng, season, 3, first_day_index=30)
    assert await db.insert_fs_rows(more_players, more_teams)
    mem = await _assert_stints_appearances_match_sql(db, season, monkeypatch)
    assert len(mem) == len(players) + len(more_players)
