"""In-memory box-score store (player_box_store): the same answers as the SQL it
replaces, refreshed only when box scores are written, and the SQL fallback.

SQL parity runs here against results recorded from Postgres on a fixture season
(tests/fixtures/box_store_sql_golden.json); test_player_box_store_pg.py checks
that recording against a live database and the store against it directly.
"""

import json
import math
import operator
import sys
import time
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import polars as pl
import pytest

from app.config import settings
from app.models.player import StatTimePeriod
from app.services import player_box_store, with_without_service
from app.services.db_service import SEASON_BOX_PLAYER_COLS, SEASON_BOX_TEAM_COLS
from app.services.player_box_store import SeasonBoxStore, _compact, _naive_sum
from app.services.roster_stints.service import RosterStintsService
from app.utils import data_generation

GOLDEN = json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "box_store_sql_golden.json").read_text())
SEASON = GOLDEN["season"]
ANCHOR = date.fromisoformat(GOLDEN["anchor"])


def _rows(kind: str) -> list[dict]:
    cols = GOLDEN[f"{kind}_cols"]
    out = []
    for raw in GOLDEN[f"{kind}_rows"]:
        row = dict(zip(cols, raw))
        row["game_date"] = date.fromisoformat(row["game_date"])
        out.append(row)
    return out


def _frames(season: str = SEASON, since: date | None = None) -> tuple[pl.DataFrame, pl.DataFrame]:
    """What DBService.load_season_box_rows returns for the fixture rows."""
    def pick(rows, cols):
        kept = [r for r in rows if r["season"] == season and (since is None or r["game_date"] >= since)]
        return pl.DataFrame([{c: r[c] for c in cols} for r in kept]) if kept else pl.DataFrame()
    return pick(_rows("player"), SEASON_BOX_PLAYER_COLS), pick(_rows("team"), SEASON_BOX_TEAM_COLS)


def _store() -> SeasonBoxStore:
    return SeasonBoxStore(SEASON, *_frames(), generation=0)


def _date(value):
    return None if value is None else date.fromisoformat(value)


class FakeDB:
    """load_season_box_rows over the fixture rows, plus the per-player SQL the
    store replaces (recorded, so a fallback answers like the database)."""

    def __init__(self):
        self.loads: list = []
        self.fail = False
        self.aggregate_single_player_games = AsyncMock(side_effect=self._sql_aggregate)
        self.get_player_box_logs = AsyncMock(return_value=[])
        self.get_player_game_log = AsyncMock(return_value=pl.DataFrame())
        self.fetch_team_player_b2b_minutes = AsyncMock(return_value=[])

    async def load_season_box_rows(self, season, since=None):
        self.loads.append(since)
        if self.fail:
            return None
        return _frames(season, since)

    async def _sql_aggregate(self, player_id, start, end, season):
        for pid, s, e, row, a_start, a_end in GOLDEN["aggregates"]:
            if (pid, s, e) == (player_id, start.isoformat(), end.isoformat()):
                return (None if row is None else dict(zip(GOLDEN["aggregate_keys"], row))), _date(a_start), _date(a_end)
        return None, None, None


@pytest.fixture(autouse=True)
def _season_of_the_fixture(monkeypatch):
    monkeypatch.setattr(player_box_store, "current_season", lambda: SEASON)
    monkeypatch.setattr(settings, "season_start", date.fromisoformat(GOLDEN["season_start"]))


# --- parity with the SQL ------------------------------------------------------

def test_every_window_aggregate_matches_the_recorded_sql():
    store = _store()
    found = 0
    for pid, start, end, row, actual_start, actual_end in GOLDEN["aggregates"]:
        expected = (None if row is None else dict(zip(GOLDEN["aggregate_keys"], row)),
                    _date(actual_start), _date(actual_end))
        got = store.aggregate(pid, date.fromisoformat(start), date.fromisoformat(end))
        assert got == expected, (pid, start, end)
        if row is not None:
            found += 1
            assert list(got[0]) == GOLDEN["aggregate_keys"]
            assert [type(v) for v in got[0].values()] == [type(v) for v in expected[0].values()]
    assert found > 150   # the fixture is not mostly empty windows


def test_every_box_log_matches_the_recorded_sql():
    store = _store()
    keys = GOLDEN["box_log_keys"]
    for pid, recorded in GOLDEN["box_logs"].items():
        expected = [dict(zip(keys, r)) for r in recorded]
        for line in expected:
            line["game_date"] = date.fromisoformat(line["game_date"])
        got = store.box_logs(int(pid))
        assert got == expected, pid
        assert [list(line) for line in got] == [list(line) for line in expected]
        assert [[type(v) for v in line.values()] for line in got] == \
               [[type(v) for v in line.values()] for line in expected]
    # A missing fs_team_games row is a NULL team side, as the LEFT JOIN gives it.
    assert any(line["team_pts"] is None for logs in GOLDEN["box_logs"].values() for line in
               (dict(zip(keys, r)) for r in logs))


def test_every_team_season_matches_the_recorded_sql():
    """The With / Without page's rows: games with a missing team row are not
    listed, that team's lines have no team side, positions vary by game."""
    store = _store()
    lines = []
    for team, (games, rows) in GOLDEN["team_seasons"].items():
        got_games, got_rows = store.team_season(int(team), with_without_service._COLUMNS)
        got_games = [{k: v for k, v in g.items() if k != "date_obj"} for g in with_without_service._games(got_games)]
        assert got_games == games, team
        assert got_rows == rows, team
        assert [[type(v) for v in r.values()] for r in got_rows] == [[type(v) for v in r.values()] for r in rows]
        lines += rows
    assert any(r["t_fga"] is None for r in lines)
    assert len({r["position"] for r in lines}) > 2


def _recorded_game_log(schema: dict, rows: list) -> pl.DataFrame:
    if not schema:
        return pl.DataFrame()
    dtypes = {"String": pl.String, "Date": pl.Date, "Float64": pl.Float64}
    names = list(schema)
    return pl.DataFrame(
        [[date.fromisoformat(r[i]) if schema[n] == "Date" else r[i] for r in rows] for i, n in enumerate(names)],
        schema={n: dtypes[schema[n]] for n in names}, orient="col",
    )


def _same_frame(a: pl.DataFrame, b: pl.DataFrame) -> bool:
    if a.columns != b.columns or a.dtypes != b.dtypes or a.height != b.height:
        return False
    return all(u == v or (isinstance(u, float) and isinstance(v, float) and math.isnan(u) and math.isnan(v))
               for x, y in zip(a.rows(), b.rows()) for u, v in zip(x, y))


def test_every_trends_game_log_matches_the_recorded_sql():
    store = _store()
    found = 0
    for pid, start, end, schema, rows in GOLDEN["game_logs"]:
        got = store.game_log(pid, date.fromisoformat(start), date.fromisoformat(end))
        assert _same_frame(got, _recorded_game_log(schema, rows)), (pid, start, end)
        found += bool(rows)
    assert found > 40
    # A game without its fs_team_games row is left out, as the inner join does.
    full = {pid: rows for pid, start, _, _, rows in GOLDEN["game_logs"] if start == GOLDEN["season_start"]}
    keys = GOLDEN["box_log_keys"]
    played = {pid: sum(1 for r in GOLDEN["box_logs"][str(pid)] if dict(zip(keys, r))["min"] > 0) for pid in full}
    assert any(len(full[pid]) < played[pid] for pid in full)


def test_every_b2b_minutes_read_matches_the_recorded_sql():
    store = _store()
    key = operator.itemgetter("player_id", "game_date")
    dnps = 0
    for team, dates, rows in GOLDEN["b2b_minutes"]:
        expected = [{**r, "game_date": date.fromisoformat(r["game_date"])} for r in rows]
        got = sorted(store.team_minutes(team, [date.fromisoformat(d) for d in dates]), key=key)
        assert got == expected, (team, dates)
        assert [[type(v) for v in r.values()] for r in got] == [[type(v) for v in r.values()] for r in expected]
        dnps += sum(1 for r in got if r["min"] == 0)
    assert dnps > 0   # DNP rows are included, as the SQL returns them


def test_sums_add_left_to_right_like_postgres_float8_sum():
    values = [0.1] * 10
    assert _naive_sum(values) == 0.9999999999999999        # float8pl, one addition at a time
    if sys.version_info >= (3, 12):
        assert sum(values) == 1.0                          # compensated: not what Postgres does


def test_whole_number_columns_are_stored_small_and_read_back_exactly():
    players, _ = _frames()
    compact = _compact(players.select(SEASON_BOX_PLAYER_COLS).cast({"min": pl.Float64}))
    assert compact.schema["pts"] == pl.Int16
    assert compact.schema["min"] == pl.Float64      # the fixture has fractional minutes
    edge = pl.DataFrame({c: [0.0, 1.0] for c in player_box_store._FLOAT_PLAYER_COLS})
    edge = edge.with_columns(pl.Series("plus_minus", [-0.0, 1.0]), pl.Series("pts", [40000.0, 1.0]))
    out = _compact(edge)
    assert out.schema["plus_minus"] == pl.Float64   # -0.0 would lose its sign
    assert out.schema["pts"] == pl.Float64          # out of Int16 range
    assert out.schema["reb"] == pl.Int16


# --- loading and refreshing ------------------------------------------------------

@pytest.mark.asyncio
async def test_the_season_is_read_once_and_reused():
    db = FakeDB()
    first = await player_box_store.get_store(SEASON, db)
    second = await player_box_store.get_store(SEASON, db)
    assert first is second
    assert db.loads == [None]


@pytest.mark.asyncio
async def test_a_dated_write_rereads_only_from_its_oldest_night():
    db = FakeDB()
    store = await player_box_store.get_store(SEASON, db)
    corrected = store.max_date - timedelta(days=3)
    data_generation.bump(data_generation.BOX_SCORES, dates=[store.max_date + timedelta(days=1)])
    data_generation.bump(data_generation.BOX_SCORES, dates=[corrected])
    refreshed = await player_box_store.get_store(SEASON, db)
    assert db.loads == [None, corrected]
    assert refreshed is not store
    assert refreshed.players.equals(store.players)      # the same rows, re-read from that night on
    assert refreshed.box_logs(105) == store.box_logs(105)


@pytest.mark.asyncio
async def test_a_write_that_names_no_dates_reloads_the_season():
    db = FakeDB()
    await player_box_store.get_store(SEASON, db)
    data_generation.bump(data_generation.BOX_SCORES)    # e.g. truncate_fs_tables
    await player_box_store.get_store(SEASON, db)
    assert db.loads == [None, None]


@pytest.mark.asyncio
async def test_past_the_age_cap_only_newer_nights_are_read():
    db = FakeDB()
    store = await player_box_store.get_store(SEASON, db)
    store.synced_at -= data_generation.MAX_AGE_S + 1
    await player_box_store.get_store(SEASON, db)
    assert db.loads == [None, store.max_date + timedelta(days=1)]


@pytest.mark.asyncio
async def test_other_writes_leave_the_store_alone():
    db = FakeDB()
    await player_box_store.get_store(SEASON, db)
    data_generation.bump(data_generation.STANDINGS, data_generation.INJURIES, data_generation.NIGHTLY)
    await player_box_store.get_store(SEASON, db)
    assert db.loads == [None]


@pytest.mark.asyncio
async def test_a_failed_read_falls_back_to_the_sql_and_retries_later(monkeypatch):
    db = FakeDB()
    db.fail = True
    start, end = settings.season_start, ANCHOR
    row, _, _ = await player_box_store.aggregate_player(105, start, end, SEASON, db)
    assert row is not None and db.aggregate_single_player_games.await_count == 1
    await player_box_store.aggregate_player(105, start, end, SEASON, db)
    assert db.loads == [None]                            # no reload on every request
    assert db.aggregate_single_player_games.await_count == 2

    db.fail = False
    clock = time.monotonic() + player_box_store.RETRY_AFTER_FAILURE_S + 1
    monkeypatch.setattr(player_box_store.time, "monotonic", lambda: clock)
    assert (await player_box_store.aggregate_player(105, start, end, SEASON, db))[0] == row
    assert db.loads == [None, None]
    assert db.aggregate_single_player_games.await_count == 2


@pytest.mark.asyncio
async def test_another_season_is_read_through_the_sql():
    db = FakeDB()
    await player_box_store.player_box_logs(105, "2019-20", db)
    db.get_player_box_logs.assert_awaited_once_with(105, "2019-20")
    assert db.loads == []


@pytest.mark.asyncio
async def test_concurrent_first_requests_share_one_read():
    import asyncio
    db = FakeDB()
    stores = await asyncio.gather(*(player_box_store.get_store(SEASON, db) for _ in range(5)))
    assert all(s is stores[0] for s in stores)
    assert db.loads == [None]


def test_the_nightly_refreshes_the_store_once_it_recorded_a_night():
    from app.services import model_nightly_service
    with patch("app.services.player_service.refresh_calendar_rolling_players_in_background"), \
         patch.object(player_box_store, "refresh_in_background") as refresh:
        model_nightly_service._clear_night_read_caches()
    refresh.assert_called_once()


# --- the profile endpoints -----------------------------------------------------------

def _profile_service(db):
    from app.services.nba_player_service import NbaPlayerService
    svc = NbaPlayerService()
    svc.db_service = db
    return svc


@pytest.mark.asyncio
@pytest.mark.parametrize("period", [StatTimePeriod.SEASON, StatTimePeriod.LAST_7, StatTimePeriod.LAST_NIGHT])
async def test_profile_stats_come_from_memory_with_the_sql_answer(period):
    from app.services import nba_player_service as module
    db = FakeDB()
    bio = SimpleNamespace(display_name="Player 1-5 Jr.")
    with patch.object(module, "get_player_bio", return_value=bio), \
         patch.object(module, "get_season_anchor_date", AsyncMock(return_value=ANCHOR)):
        got = await _profile_service(db).get_stats(105, period)
        db.aggregate_single_player_games.assert_not_awaited()
        # The same request answered by the SQL path.
        player_box_store.clear()
        db.fail = True
        expected = await _profile_service(db).get_stats(105, period)
    assert db.aggregate_single_player_games.await_count == 1
    assert got == expected
    assert got.has_data


@pytest.mark.asyncio
async def test_profile_game_log_comes_from_memory():
    from app.services import nba_player_service as module
    db = FakeDB()
    with patch.object(module, "get_player_bio", return_value=SimpleNamespace(display_name="x")), \
         patch.object(module, "fantasy_nights_for", AsyncMock(return_value={})):
        log = await _profile_service(db).get_game_log(105)
    db.get_player_box_logs.assert_not_awaited()
    expected = [dict(zip(GOLDEN["box_log_keys"], r)) for r in GOLDEN["box_logs"]["105"]]
    assert [g.game_id for g in log.games] == [r["game_id"] for r in expected]
    assert [g.opp_pts for g in log.games] == [None if r["opp_pts"] is None else int(round(r["opp_pts"]))
                                              for r in expected]


@pytest.mark.asyncio
async def test_the_trends_game_log_comes_from_memory():
    from app.services import trend_service
    db = FakeDB()
    svc = trend_service.TrendService()
    svc._db = db
    db.aggregate_shooting_by_player = AsyncMock(return_value=pl.DataFrame())
    db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
    with patch.object(trend_service, "get_season_anchor_date", AsyncMock(return_value=ANCHOR)), \
         patch.object(trend_service, "espn_season_string", lambda _: SEASON):
        got = await svc.get_player_game_log(105)
        db.get_player_game_log.assert_not_awaited()
        # The same request answered by the SQL path, with the SQL's recorded frame.
        schema, rows = next((sc, r) for pid, start, end, sc, r in GOLDEN["game_logs"]
                            if pid == 105 and start == GOLDEN["season_start"] and end == ANCHOR.isoformat())
        db.get_player_game_log = AsyncMock(return_value=_recorded_game_log(schema, rows))
        player_box_store.clear()
        db.fail = True
        svc._game_log_cache.clear()
        expected = await svc.get_player_game_log(105)
    db.get_player_game_log.assert_awaited_once()
    assert got is not None and got.games
    assert got == expected


@pytest.mark.asyncio
async def test_the_b2b_rest_minutes_come_from_memory():
    from app.services import b2b_rest_service as module
    db = FakeDB()
    team, dates, rows = next(b for b in GOLDEN["b2b_minutes"]
                             if len(b[1]) == 2 and any(r["min"] == 0 for r in b[2]))
    pair_dates = [date.fromisoformat(d) for d in dates]
    pair = SimpleNamespace(leg1=SimpleNamespace(game_date=pair_dates[0]), leg2=SimpleNamespace(game_date=pair_dates[1]))
    seen = []

    def aggregate(pairs, depth, minutes_by_player, games_by_id, results_by_id):
        seen.append(minutes_by_player)
        return []

    with patch.object(module, "current_season", lambda: SEASON), \
         patch.object(module, "get_schedule", AsyncMock(return_value={})), \
         patch.object(module, "_team_schedule_games", lambda schedule, team_id: []), \
         patch.object(module, "completed_b2b_pairs", lambda games, today: [pair]), \
         patch.object(module, "_depth_chart_players", AsyncMock(return_value=[])), \
         patch.object(module, "get_team_results", AsyncMock(return_value=[])), \
         patch.object(module, "next_b2b_in_days", lambda games, today: None), \
         patch.object(module, "aggregate_team_b2b_rest", aggregate), \
         patch.object(module, "get_db_service", lambda: db):
        await module._build_team_b2b_rest_payload(team)
        db.fetch_team_player_b2b_minutes.assert_not_awaited()
        db.fetch_team_player_b2b_minutes = AsyncMock(return_value=[
            {**r, "game_date": date.fromisoformat(r["game_date"])} for r in rows])
        player_box_store.clear()
        db.fail = True
        await module._build_team_b2b_rest_payload(team)
    db.fetch_team_player_b2b_minutes.assert_awaited_once()
    assert seen[0] == seen[1] and seen[0]
    assert any(0.0 in by_date.values() for by_date in seen[0].values())   # a DNP leg is kept



# --- usage components (players list USG%, trends usage) -------------------------

_USAGE_FROM_GAME_LOG = (
    ("player_name", "player_name"), ("game_date", "game_date"), ("p_min", "p_min"),
    ("p_fga", "p_fga"), ("p_fta", "p_fta"), ("p_tov", "p_tov"),
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"), ("fg3m", "fg3m"),
    ("t_fga", "t_fga"), ("t_fta", "t_fta"), ("t_tov", "t_tov"), ("t_min", "t_min"),
)


def test_usage_components_match_the_recorded_sql_game_logs():
    """get_usage_components and get_player_game_log are the same join (player row,
    its team's fs_team_games row, the team's summed minutes) over one player or
    all of them, so each recorded game log is that player's slice of the usage rows."""
    store = _store()
    found = 0
    for pid, start, end, schema, rows in GOLDEN["game_logs"]:
        usage = store.usage_components(date.fromisoformat(start), date.fromisoformat(end))
        mine = usage.filter(pl.col("player_id") == pid).sort(["game_date", "game_id"]) if not usage.is_empty() else usage
        recorded = _recorded_game_log(schema, rows)
        if recorded.is_empty():
            assert mine.is_empty(), (pid, start, end)
            continue
        got = mine.select([pl.col(u).alias(g) for u, g in _USAGE_FROM_GAME_LOG])
        expected = recorded.select([pl.col(g) for _, g in _USAGE_FROM_GAME_LOG])
        assert _same_frame(got, expected), (pid, start, end)
        found += 1
    assert found > 40


def test_usage_components_columns_are_the_sqls():
    usage = _store().usage_components(date.fromisoformat(GOLDEN["season_start"]), ANCHOR)
    assert usage.columns == [
        "player_id", "player_name", "game_id", "game_date", "p_min", "p_fga", "p_fta", "p_tov",
        "pts", "reb", "ast", "stl", "blk", "fg3m", "t_fga", "t_fta", "t_tov", "t_min",
    ]
    assert usage.height > 0 and (usage["p_min"] > 0).all()
    assert usage.filter(pl.col("t_min").is_null()).is_empty()


def test_usage_components_of_an_empty_window_is_empty():
    assert _store().usage_components(ANCHOR + timedelta(days=30), ANCHOR + timedelta(days=40)).is_empty()


@pytest.mark.asyncio
async def test_the_players_list_usage_comes_from_memory(monkeypatch):
    from app.services import player_service
    db = FakeDB()
    db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
    monkeypatch.setattr(player_service, "espn_season_string", lambda _: SEASON)
    start = date.fromisoformat(GOLDEN["season_start"])
    by_name, by_id = await player_service._window_usg_lookup(db, start, ANCHOR)
    db.get_usage_components.assert_not_awaited()
    assert by_id and by_name
    # A second rebuild (the next ESPN refresh) reads nothing more.
    await player_service._window_usg_lookup(db, start, ANCHOR)
    assert db.loads == [None]
    db.get_usage_components.assert_not_awaited()


@pytest.mark.asyncio
async def test_the_usage_falls_back_to_the_sql_when_the_store_is_unavailable(monkeypatch):
    db = FakeDB()
    db.fail = True
    db.get_usage_components = AsyncMock(return_value=pl.DataFrame({"player_id": [1]}))
    got = await player_box_store.usage_components(SEASON, ANCHOR - timedelta(days=7), ANCHOR, db)
    db.get_usage_components.assert_awaited_once_with(SEASON, ANCHOR - timedelta(days=7), ANCHOR)
    assert got.height == 1


@pytest.mark.asyncio
async def test_a_read_that_raises_falls_back_to_the_sql():
    db = FakeDB()
    db.load_season_box_rows = AsyncMock(side_effect=RuntimeError("boom"))
    db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
    await player_box_store.usage_components(SEASON, ANCHOR - timedelta(days=7), ANCHOR, db)
    db.get_usage_components.assert_awaited_once()


def _appearance_frames(rows: list[tuple]):
    """(player_id, game_id, game_date, player_name, team_id, position) rows as the loader's frame."""
    base = {c: 0.0 for c in player_box_store.PLAYER_SCHEMA}
    cols = ("player_id", "game_id", "game_date", "player_name", "team_id", "position")
    return pl.DataFrame([{**base, "matchup": "A @ B", **dict(zip(cols, r))} for r in rows],
                        schema=player_box_store.PLAYER_SCHEMA), pl.DataFrame()


class _AppearancesDB:
    """The store's loader, and the stints' own SQL as ``sql_rows``."""

    def __init__(self, loaded, sql_rows=()):
        self.loaded, self.sql_rows, self.queries = loaded, list(sql_rows), 0

    async def load_season_box_rows(self, season, since=None):
        return self.loaded

    async def _get_pool(self):
        return self

    @asynccontextmanager
    async def acquire(self):
        yield self

    async def fetch(self, sql, season):
        self.queries += 1
        return self.sql_rows


@pytest.mark.asyncio
async def test_stints_appearances_come_from_the_store_oldest_first_and_latest_wins():
    # Primary-key order here is not date order.
    db = _AppearancesDB(_appearance_frames([
        (1, "1", date(2025, 11, 3), "New Name", 2, "F"),
        (1, "2", date(2025, 11, 1), "Old Name", 1, "G"),
        (1, "3", date(2025, 11, 5), "New Name", 2, ""),
        (2, "1", date(2025, 11, 2), "Bench", 2, None),
    ]))
    service = RosterStintsService(db)
    assert await service._appearances(SEASON) == [
        (1, "Old Name", 1, date(2025, 11, 1)), (2, "Bench", 2, date(2025, 11, 2)),
        (1, "New Name", 2, date(2025, 11, 3)), (1, "New Name", 2, date(2025, 11, 5)),
    ]
    assert service._positions == {1: "F"}
    assert db.queries == 0


@pytest.mark.asyncio
async def test_stints_appearances_of_an_empty_season():
    db = _AppearancesDB((pl.DataFrame(), pl.DataFrame()))
    service = RosterStintsService(db)
    assert await service._appearances(SEASON) == []
    assert service._positions == {}
    assert db.queries == 0


@pytest.mark.asyncio
async def test_stints_appearances_use_the_sql_not_a_store_that_is_behind():
    db = _AppearancesDB(_appearance_frames([(1, "1", date(2025, 11, 1), "P", 1, "G")]))
    service = RosterStintsService(db)
    await service._appearances(SEASON)
    data_generation.bump(data_generation.BOX_SCORES, dates=[date(2025, 11, 2)])
    db.loaded = None   # the re-read fails
    db.sql_rows = [{"player_id": 1, "player_name": "P", "team_id": 1, "game_date": date(2025, 11, 2),
                    "position": "C"}]
    assert await service._appearances(SEASON) == [(1, "P", 1, date(2025, 11, 2))]
    assert service._positions == {1: "C"} and db.queries == 1
