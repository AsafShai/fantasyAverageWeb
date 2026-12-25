import copy
import asyncio
import json
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import polars as pl
import pytest

from app.services.db_service import DBService
from app.utils import data_generation


class FakeConn:
    def __init__(self, fetchrow_result=None, fetch_result=None, raise_on_fetch=False,
                 dynamic_columns=False):
        self.fetchrow = AsyncMock(return_value=fetchrow_result)
        if raise_on_fetch:
            self.fetch = AsyncMock(side_effect=RuntimeError("boom"))
        else:
            self.fetch = AsyncMock(return_value=fetch_result or [])
        self.executemany = AsyncMock(return_value=None)
        # Answers the information_schema probe for the dynamic-category columns.
        self.fetchval = AsyncMock(return_value=dynamic_columns)
        # Server-side cursor (chunked frame loads): one chunk with fetch_result, then empty.
        self.cursor_chunks = [list(fetch_result or [])]
        self.cursor = AsyncMock(side_effect=self._make_cursor)
        self.transaction = lambda: FakeAcquireCtx(self)

    async def _make_cursor(self, *args, **kwargs):
        chunks = list(self.cursor_chunks)

        async def fetch(n):
            return chunks.pop(0) if chunks else []
        return SimpleNamespace(fetch=fetch)


@pytest.fixture(autouse=True)
def _reset_dynamic_column_probe():
    """The probe result is cached on the class, so it would otherwise leak
    between tests in whichever order they happen to run."""
    from app.services.db_service import DBService
    DBService._dynamic_columns = None
    yield
    DBService._dynamic_columns = None


class FakeAcquireCtx:
    def __init__(self, conn):
        self.conn = conn

    async def __aenter__(self):
        return self.conn

    async def __aexit__(self, *exc_info):
        return False


class FakePool:
    def __init__(self, conn):
        self.conn = conn

    def acquire(self):
        return FakeAcquireCtx(self.conn)


@pytest.fixture
def db_service():
    svc = object.__new__(DBService)
    svc._pool = None
    return svc


@pytest.mark.asyncio
async def test_failed_category_probe_is_tried_again(db_service):
    conn = FakeConn(dynamic_columns=True)
    conn.fetchval.side_effect = [ConnectionResetError("gone"), True]
    assert await db_service._supports_dynamic_categories(conn) is False
    assert await db_service._supports_dynamic_categories(conn) is True
    assert await db_service._supports_dynamic_categories(conn) is True
    assert conn.fetchval.await_count == 2  # a real answer is remembered


@pytest.mark.asyncio
async def test_aggregate_player_games_no_pool_returns_empty(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    df, actual_start, actual_end = await db_service.aggregate_player_games(
        date(2026, 1, 1), date(2026, 1, 10), "2025-26"
    )

    assert df.is_empty()
    assert actual_start is None
    assert actual_end is None


@pytest.mark.asyncio
async def test_aggregate_player_games_success(db_service, monkeypatch):
    rows = [
        {
            "player_id": 1, "player_name": "Player One", "gp": 3,
            "pts": 60.0, "reb": 15.0, "ast": 9.0, "stl": 3.0, "blk": 1.0,
            "fgm": 21.0, "fga": 45.0, "ftm": 12.0, "fta": 14.0,
            "three_pm": 6.0, "min": 90.0,
            "fg_pct": 21.0 / 45.0, "ft_pct": 12.0 / 14.0,
            "_actual_start": date(2026, 1, 2), "_actual_end": date(2026, 1, 9),
        },
    ]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df, actual_start, actual_end = await db_service.aggregate_player_games(
        date(2026, 1, 1), date(2026, 1, 10), "2025-26"
    )

    assert actual_start == date(2026, 1, 2)
    assert actual_end == date(2026, 1, 9)
    assert len(df) == 1
    row = df.row(0, named=True)
    assert row["gp"] == 3
    assert row["pts"] == 60.0
    assert row["fg_pct"] == pytest.approx(21.0 / 45.0)

    assert "_actual_start" not in df.columns
    assert "_actual_end" not in df.columns
    conn.fetchrow.assert_not_called()

    query_args = conn.fetch.call_args[0]
    assert "season" in query_args[0].lower() or "WHERE" in query_args[0]
    assert query_args[1:] == ("2025-26", date(2026, 1, 1), date(2026, 1, 10))


@pytest.mark.asyncio
async def test_aggregate_player_games_empty_window_returns_no_coverage(db_service, monkeypatch):
    conn = FakeConn(fetch_result=[])
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df, actual_start, actual_end = await db_service.aggregate_player_games(
        date(2026, 1, 1), date(2026, 1, 10), "2025-26"
    )

    assert df.is_empty()
    assert actual_start is None
    assert actual_end is None


@pytest.mark.asyncio
async def test_aggregate_player_games_db_error_returns_empty(db_service, monkeypatch):
    conn = FakeConn(raise_on_fetch=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df, actual_start, actual_end = await db_service.aggregate_player_games(
        date(2026, 1, 1), date(2026, 1, 10), "2025-26"
    )

    assert df.is_empty()
    assert actual_start is None
    assert actual_end is None


@pytest.mark.asyncio
async def test_get_latest_game_date_no_pool_returns_none(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    result = await db_service.get_latest_game_date("2025-26")

    assert result is None


@pytest.mark.asyncio
async def test_get_latest_game_date_success(db_service, monkeypatch):
    conn = FakeConn(fetchrow_result={"d": date(2026, 4, 12)})
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_latest_game_date("2025-26")

    assert result == date(2026, 4, 12)
    query_args = conn.fetchrow.call_args[0]
    assert query_args[1:] == ("2025-26",)


@pytest.mark.asyncio
async def test_get_latest_game_date_no_rows_returns_none(db_service, monkeypatch):
    conn = FakeConn(fetchrow_result={"d": None})
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_latest_game_date("2025-26")

    assert result is None


@pytest.mark.asyncio
async def test_get_latest_game_date_db_error_returns_none(db_service, monkeypatch):
    conn = FakeConn()
    conn.fetchrow = AsyncMock(side_effect=RuntimeError("connection lost"))
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_latest_game_date("2025-26")

    assert result is None


@pytest.mark.asyncio
async def test_get_fs_rows_before_filters_min_minutes(db_service, monkeypatch):
    """The read gate must use the shared MIN_MINUTES knob (research/config.py),
    so training and the live store always see the same row population."""
    from model_stats_inference.research import config as rconfig

    conn = FakeConn(fetch_result=[])
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    await db_service.get_fs_rows_before(date(2026, 1, 10))

    # The player history streams through a cursor (chunked), the gate is on that query.
    args = conn.cursor.call_args_list[0][0]
    assert "min >= $2" in args[0]
    assert args[2] == rconfig.MIN_MINUTES


@pytest.mark.asyncio
async def test_fetch_frame_chunked_concatenates_chunks_in_order(db_service, monkeypatch):
    """Chunks come back as one frame, rows in cursor order, with the usual
    uppercase pipeline columns — the same frame a single fetch produced."""
    from app.services.db_service import _fetch_frame_chunked

    class Rec(dict):
        def keys(self):
            return super().keys()

    conn = FakeConn()
    conn.cursor_chunks = [
        [Rec(player_id=1, game_date=date(2026, 1, 1), pts=10.0)],
        [Rec(player_id=2, game_date=date(2026, 1, 2), pts=20.0), Rec(player_id=3, game_date=date(2026, 1, 3), pts=30.0)],
    ]
    df = await _fetch_frame_chunked(conn, "SELECT 1")
    assert list(df.columns) == ["PLAYER_ID", "GAME_DATE", "PTS"]
    assert df["PLAYER_ID"].to_list() == [1, 2, 3]
    assert df["GAME_DATE"].dtype == pl.Date   # dates stay dates (pl.Date)

    conn.cursor_chunks = []
    assert (await _fetch_frame_chunked(conn, "SELECT 1")).is_empty()


@pytest.mark.asyncio
async def test_get_fs_rows_before_no_pool_returns_empty_frames(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    players, teams = await db_service.get_fs_rows_before(date(2026, 1, 10))

    assert players.is_empty() and teams.is_empty()


@pytest.mark.asyncio
async def test_aggregate_shooting_by_player_no_pool_returns_empty_df(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    df = await db_service.aggregate_shooting_by_player(["2025-26"])

    assert df.is_empty()


@pytest.mark.asyncio
async def test_aggregate_shooting_by_player_success(db_service, monkeypatch):
    rows = [
        {
            "player_id": 1, "player_name": "Klay Thompson", "gp": 50,
            "fgm": 300.0, "fga": 700.0, "fg_pct": 300.0 / 700.0,
            "ftm": 80.0, "fta": 105.0, "ft_pct": 80.0 / 105.0,
            "fg3m": 140.0, "fg3a": 420.0, "fg3_pct": 140.0 / 420.0,
            "min": 1450.0,
        },
    ]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df = await db_service.aggregate_shooting_by_player(["2025-26"])

    assert len(df) == 1
    row = df.row(0, named=True)
    assert row["player_id"] == 1
    assert row["fg3a"] == 420.0
    assert row["fg3_pct"] == pytest.approx(140.0 / 420.0)
    assert row["min"] == 1450.0
    assert "SUM(min)" in conn.fetch.call_args[0][0]

    query_args = conn.fetch.call_args[0]
    assert query_args[1] == ["2025-26"]
    assert query_args[2] is None
    assert query_args[3] is None


@pytest.mark.asyncio
async def test_aggregate_shooting_by_player_passes_seasons_and_bounds(db_service, monkeypatch):
    conn = FakeConn(fetch_result=[])
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    await db_service.aggregate_shooting_by_player(
        ["2023-24", "2024-25"], start=date(2023, 10, 1), end=date(2025, 6, 1)
    )

    query_args = conn.fetch.call_args[0]
    assert query_args[1] == ["2023-24", "2024-25"]
    assert query_args[2] == date(2023, 10, 1)
    assert query_args[3] == date(2025, 6, 1)


@pytest.mark.asyncio
async def test_aggregate_shooting_by_player_db_error_returns_empty_df(db_service, monkeypatch):
    conn = FakeConn(raise_on_fetch=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df = await db_service.aggregate_shooting_by_player(["2025-26"])

    assert df.is_empty()


@pytest.mark.asyncio
async def test_get_games_since_no_pool_returns_empty_dict(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    result = await db_service.get_games_since(date(2026, 6, 1))

    assert result == {}


@pytest.mark.asyncio
async def test_get_games_since_success(db_service, monkeypatch):
    rows = [{"player_id": 1, "g": 7}, {"player_id": 2, "g": 2}]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_games_since(date(2026, 6, 1))

    assert result == {1: 7, 2: 2}
    query_args = conn.fetch.call_args[0]
    assert query_args[1] == date(2026, 6, 1)


@pytest.mark.asyncio
async def test_get_games_since_db_error_returns_empty_dict(db_service, monkeypatch):
    conn = FakeConn(raise_on_fetch=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_games_since(date(2026, 6, 1))

    assert result == {}


@pytest.mark.asyncio
async def test_get_usage_components_no_pool_returns_empty_df(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))

    df = await db_service.get_usage_components("2025-26", date(2025, 10, 22), date(2026, 6, 1))

    assert df.is_empty()


@pytest.mark.asyncio
async def test_get_usage_components_success(db_service, monkeypatch):
    rows = [{
        "player_id": 1, "player_name": "Ayo Dosunmu", "game_id": "G1", "game_date": date(2026, 1, 1),
        "p_min": 32.0, "p_fga": 15.0, "p_fta": 3.0, "p_tov": 2.0,
        "t_fga": 85.0, "t_fta": 20.0, "t_tov": 12.0, "t_min": 240.0,
    }]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df = await db_service.get_usage_components("2025-26", date(2025, 10, 22), date(2026, 6, 1))

    assert len(df) == 1
    row = df.row(0, named=True)
    assert row["player_id"] == 1
    assert row["t_min"] == 240.0
    query_args = conn.fetch.call_args[0]
    assert query_args[1:] == ("2025-26", date(2025, 10, 22), date(2026, 6, 1))


@pytest.mark.asyncio
async def test_get_usage_components_db_error_returns_empty_df(db_service, monkeypatch):
    conn = FakeConn(raise_on_fetch=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    df = await db_service.get_usage_components("2025-26", date(2025, 10, 22), date(2026, 6, 1))

    assert df.is_empty()


@pytest.mark.asyncio
async def test_get_rankings_over_time_joins_gp(db_service, monkeypatch):
    rows = [{"scoring_period_id": 1, "date": date(2025, 11, 5), "team_id": 1, "team_name": "A", "rk_total": 61.5, "gp": 7}]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_rankings_over_time("team_rankings_totals", None, 1234567890, 2026)

    # `ranks` is added by the read path and is None for a fixed-category league,
    # leaving every other field exactly as the row came out of the DB.
    expected = {k: v for k, v in rows[0].items() if k != "scoring_period_id"}
    assert result == [{**expected, "ranks": None}]
    query = conn.fetch.call_args[0][0]
    assert "LEFT JOIN team_daily_snapshot" in query
    assert "s.gp" in query
    query_args = conn.fetch.call_args[0]
    assert query_args[1:] == (1234567890, 2026)


@pytest.mark.asyncio
async def test_get_rankings_over_time_with_team_ids_joins_gp(db_service, monkeypatch):
    rows = [{"scoring_period_id": 1, "date": date(2025, 11, 5), "team_id": team, "team_name": "A", "gp": 7}
            for team in (1, 2, 3)]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    result = await db_service.get_rankings_over_time("team_rankings_averages", [1, 2], 1234567890, 2026)

    args = conn.fetch.call_args[0]
    assert "LEFT JOIN team_daily_snapshot" in args[0]
    assert args[1:] == (1234567890, 2026)
    assert [p["team_id"] for p in result] == [1, 2]


@pytest.mark.asyncio
async def test_upsert_rankings_averages_preserves_tie_fraction(db_service, monkeypatch):
    conn = FakeConn()
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    df = pl.DataFrame([{
        "team_id": 1, "team_name": "A",
        "FG%": 6.5, "FT%": 6.5, "3PM": 6.5, "REB": 6.5,
        "AST": 6.5, "STL": 6.5, "BLK": 6.5, "PTS": 6.5,
        "TOTAL_POINTS": 52.0,
    }])

    await db_service.upsert_rankings_averages(5, df, 1234567890, 2026)

    params = conn.executemany.call_args[0][1][0]
    assert params[0] == 1234567890
    assert params[1] == 2026
    assert params[6] == 6.5
    assert params[-1] == 52.0
    assert isinstance(params[-1], float)


class _FakeRecord(tuple):
    """Mimics asyncpg.Record: a tuple of values that also exposes .keys()."""

    def __new__(cls, mapping):
        obj = super().__new__(cls, mapping.values())
        obj._k = list(mapping)
        return obj

    def keys(self):
        return self._k


def test_fs_records_to_frame_reads_asyncpg_rows_without_dicts():
    """Built straight from the records (a dict per row costs ~80 MB on a full
    history), so it must work on Record objects, not just mappings."""
    from app.services.db_service import fs_records_to_frame

    df = fs_records_to_frame([
        _FakeRecord({"player_id": 1, "game_date": date(2026, 1, 5), "min": 31.5}),
        _FakeRecord({"player_id": 2, "game_date": date(2026, 1, 6), "min": 8.0}),
    ])

    assert list(df.columns) == ["PLAYER_ID", "GAME_DATE", "MIN"]   # uppercased
    assert df["GAME_DATE"].dtype == pl.Date                         # dates stay dates
    assert df["MIN"].to_list() == [31.5, 8.0]


def test_fs_records_to_frame_handles_no_rows():
    from app.services.db_service import fs_records_to_frame

    assert fs_records_to_frame([]).is_empty()


class TestRankingsRowToPoint:
    """The Standings Race read path: fold JSONB extras into the row without
    changing what a fixed-category league gets back."""

    @staticmethod
    def _row(**overrides):
        row = {
            'date': None, 'team_id': 1, 'team_name': 'Alpha',
            'rk_fg_pct': 2.0, 'rk_ft_pct': 3.0, 'rk_three_pm': 2.0, 'rk_reb': 1.0,
            'rk_ast': 2.0, 'rk_stl': 3.0, 'rk_blk': 1.0, 'rk_pts': 2.0,
            'rk_total': 16.0, 'ranks': None, 'gp': 47,
        }
        row.update(overrides)
        return row

    def test_no_extras_leaves_the_payload_unchanged(self):
        from app.services.db_service import DBService
        out = DBService._rankings_row_to_point(self._row())

        assert out['ranks'] is None
        assert out['rk_total'] == 16.0
        assert out['rk_pts'] == 2.0

    def test_extras_are_merged_with_the_fixed_columns(self):
        from app.services.db_service import DBService
        out = DBService._rankings_row_to_point(self._row(ranks={'TO': 7.0, 'TOTAL': 23.0}))

        assert out['ranks']['TO'] == 7.0
        assert out['ranks']['PTS'] == 2.0
        assert 'TOTAL' not in out['ranks']

    def test_stored_total_overrides_the_fixed_category_total(self):
        """rk_total only ever means 'total over the fixed categories', so a
        league scoring more than those must not plot it."""
        from app.services.db_service import DBService
        out = DBService._rankings_row_to_point(self._row(ranks={'TO': 7.0, 'TOTAL': 23.0}))

        assert out['rk_total'] == 23.0

    def test_tolerates_a_json_string_when_no_codec_is_registered(self):
        from app.services.db_service import DBService
        out = DBService._rankings_row_to_point(self._row(ranks='{"TO": 7.0, "TOTAL": 23.0}'))

        assert out['ranks']['TO'] == 7.0
        assert out['rk_total'] == 23.0


class TestSnapshotRowToCategories:
    """The date-range and ESPN-down read paths: a snapshot row becomes one
    mapping keyed by category code, whichever side each value came from."""

    @staticmethod
    def _row(**overrides):
        from decimal import Decimal
        row = {
            'team_id': 1, 'team_name': 'Alpha', 'date': None,
            'gp': 10, 'fgm': 40, 'fga': 85, 'fg_pct': Decimal('0.4706'),
            'ftm': 20, 'fta': 27, 'ft_pct': Decimal('0.7407'),
            'three_pm': 15, 'reb': 43, 'ast': 28, 'stl': 9, 'blk': 4, 'pts': 112,
            'stats': None,
        }
        row.update(overrides)
        return row

    def test_fixed_columns_become_category_codes(self):
        from app.services.db_service import _snapshot_row_to_categories
        out = _snapshot_row_to_categories(self._row())

        assert out['PTS'] == 112.0
        assert out['3PM'] == 15.0
        assert out['team_name'] == 'Alpha'
        assert 'pts' not in out
        assert 'date' not in out

    def test_numeric_columns_are_float_not_decimal(self):
        """asyncpg returns Decimal for NUMERIC; a frame of these rows has to be
        float throughout or downstream arithmetic mixes the two and blows up."""
        from app.services.db_service import _snapshot_row_to_categories
        out = _snapshot_row_to_categories(self._row())

        assert isinstance(out['FG%'], float)
        assert isinstance(out['PTS'], float)

    def test_extras_appear_alongside_the_fixed_categories(self):
        from app.services.db_service import _snapshot_row_to_categories
        out = _snapshot_row_to_categories(self._row(stats={'TO': 18.0, '3PA': 40.0}))

        assert out['TO'] == 18.0
        assert out['3PA'] == 40.0
        assert out['PTS'] == 112.0

    def test_tolerates_a_json_string_when_no_codec_is_registered(self):
        from app.services.db_service import _snapshot_row_to_categories
        out = _snapshot_row_to_categories(self._row(stats='{"TO": 18.0}'))

        assert out['TO'] == 18.0


@pytest.mark.asyncio
async def test_upsert_omits_extras_column_when_migration_not_applied(db_service, monkeypatch):
    """Without add_dynamic_category_columns.sql the write must still succeed:
    inserting into a missing column would fail into a log line and silently
    stop snapshots being written."""
    conn = FakeConn(dynamic_columns=False)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    df = pl.DataFrame([{
        "team_id": 1, "team_name": "A",
        "FG%": 1.0, "FT%": 2.0, "3PM": 3.0, "REB": 4.0,
        "AST": 5.0, "STL": 6.0, "BLK": 7.0, "PTS": 8.0,
        "TOTAL_POINTS": 36.0,
    }])

    await db_service.upsert_rankings_averages(5, df, 1234567890, 2026, {1: {"TO": 9.0}})

    query = conn.executemany.call_args[0][0]
    assert "ranks" not in query
    assert len(conn.executemany.call_args[0][1][0]) == 15


@pytest.mark.asyncio
async def test_upsert_writes_extras_column_when_migration_applied(db_service, monkeypatch):
    conn = FakeConn(dynamic_columns=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    df = pl.DataFrame([{
        "team_id": 1, "team_name": "A",
        "FG%": 1.0, "FT%": 2.0, "3PM": 3.0, "REB": 4.0,
        "AST": 5.0, "STL": 6.0, "BLK": 7.0, "PTS": 8.0,
        "TOTAL_POINTS": 36.0,
    }])

    await db_service.upsert_rankings_averages(5, df, 1234567890, 2026, {1: {"TO": 9.0}})

    query = conn.executemany.call_args[0][0]
    params = conn.executemany.call_args[0][1][0]
    assert "ranks" in query
    assert len(params) == 16
    assert json.loads(params[-1]) == {"TO": 9.0}


@pytest.mark.asyncio
async def test_upsert_writes_null_extras_for_a_fixed_category_league(db_service, monkeypatch):
    """The cost argument: nothing is stored when there is nothing extra."""
    conn = FakeConn(dynamic_columns=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    df = pl.DataFrame([{
        "team_id": 1, "team_name": "A",
        "FG%": 1.0, "FT%": 2.0, "3PM": 3.0, "REB": 4.0,
        "AST": 5.0, "STL": 6.0, "BLK": 7.0, "PTS": 8.0,
        "TOTAL_POINTS": 36.0,
    }])

    await db_service.upsert_rankings_averages(5, df, 1234567890, 2026, None)

    assert conn.executemany.call_args[0][1][0][-1] is None


@pytest.mark.asyncio
async def test_over_time_omits_extras_column_when_migration_not_applied(db_service, monkeypatch):
    conn = FakeConn(fetch_result=[], dynamic_columns=False)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    await db_service.get_rankings_over_time("team_rankings_totals", None, 1234567890, 2026)

    assert "r.ranks" not in conn.fetch.call_args[0][0]


def _snapshot_row(team_id: int, pts: int) -> dict:
    return {
        "team_id": team_id, "team_name": f"T{team_id}", "gp": 10,
        "fgm": 1, "fga": 2, "fg_pct": 0.5, "ftm": 1, "fta": 2, "ft_pct": 0.5,
        "three_pm": 1, "reb": 1, "ast": 1, "stl": 1, "blk": 1, "pts": pts,
    }


def _season_row(period: int, day: date, team_id: int = 1, **extra) -> dict:
    return {"scoring_period_id": period, "date": day, **_snapshot_row(team_id, period * 100), **extra}


class SeasonConn(FakeConn):
    """A connection whose season load returns ``rows`` as they are when it runs,
    waiting for ``gate`` (when given) before it answers."""

    def __init__(self, rows, dynamic_columns=True):
        super().__init__(dynamic_columns=dynamic_columns)
        self.rows = rows
        self.gate = None
        self.error = None
        self.fetch = AsyncMock(side_effect=self._load)

    async def _load(self, query, *args):
        assert "FROM team_daily_snapshot" in query and "ORDER BY date, team_id" in query
        rows, gate = list(self.rows), self.gate
        if self.error is not None:
            raise self.error
        if gate is not None:
            await gate.wait()
        return rows

    @property
    def loads(self):
        return self.fetch.await_count


@pytest.fixture
def known_period(monkeypatch):
    """What DataProvider.known_snapshot_period() answers; a test changes [0]."""
    known = [0]
    monkeypatch.setattr("app.services.db_service.known_snapshot_period", lambda: known[0])
    return known


def _use(db_service, monkeypatch, conn):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    return conn


def _range_of(db_service, start, end):
    return db_service.get_snapshots_for_date_range(start, end, 1, 2026)


JAN = [date(2026, 1, d) for d in range(1, 32)]


@pytest.mark.asyncio
async def test_date_range_baseline_is_the_snapshot_before_start(db_service, monkeypatch, known_period):
    """A snapshot dated D holds totals through D, so subtracting the one dated
    start_date would drop the start day's games: the baseline is the latest
    snapshot strictly before start_date, and the range reports start as covered."""
    conn = _use(db_service, monkeypatch, SeasonConn([
        _season_row(1, JAN[3]), _season_row(2, JAN[4]), _season_row(3, JAN[9]),
    ]))
    end, start, rows_end, rows_start = await _range_of(db_service, JAN[4], JAN[9])
    assert (start, end) == (JAN[4], JAN[9])
    assert rows_end[0]["PTS"] == 300 and rows_start[0]["PTS"] == 100
    assert conn.fetch.call_args[0][1:] == (1, 2026)


@pytest.mark.asyncio
async def test_date_range_from_season_start_has_no_baseline(db_service, monkeypatch, known_period):
    """The season start is taken per request: startup may correct it after the rows were read."""
    from app.config import settings
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[9])]))
    monkeypatch.setattr(settings, "season_start", JAN[0])
    end, start, rows_end, rows_start = await _range_of(db_service, JAN[4], JAN[9])
    assert (start, rows_start) == (JAN[0], [])
    monkeypatch.setattr(settings, "season_start", JAN[2])
    assert (await _range_of(db_service, JAN[4], JAN[9]))[1] == JAN[2]
    assert (await _range_of(db_service, JAN[1], JAN[9]))[1] == JAN[1]
    assert conn.loads == 1


def _sql_date_range(rows, start_date, end_date):
    """What the queries this replaced answered, over the same rows:
    MAX(date) <= end, MAX(date) < start, then every row of each date."""
    from app.config import settings
    from app.services.db_service import _snapshot_row_to_categories
    end = max((r["date"] for r in rows if r["date"] <= end_date), default=None)
    if end is None:
        return None, None, [], []
    baseline = max((r["date"] for r in rows if r["date"] < start_date), default=None)
    first = baseline + timedelta(days=1) if baseline is not None else min(settings.season_start, start_date)
    return (end, first,
            [_snapshot_row_to_categories(r) for r in rows if r["date"] == end],
            [_snapshot_row_to_categories(r) for r in rows if r["date"] == baseline])


@pytest.mark.asyncio
async def test_every_range_answers_as_the_queries_did(db_service, monkeypatch, known_period):
    """Gaps between snapshot dates, a team missing on a date, two periods on one
    date, extras, and ranges before, after, across and the wrong way round."""
    rows = [_season_row(p, JAN[d], team, stats={"TO": 3.0 * p} if p % 2 else None)
            for p, d in ((1, 2), (2, 3), (3, 7), (4, 8), (5, 8), (6, 15), (9, 20))
            for team in (1, 2, 3) if (p, team) != (3, 2)]
    rows.sort(key=lambda r: (r["date"], r["team_id"]))
    conn = _use(db_service, monkeypatch, SeasonConn(rows))
    for start in JAN[:25]:
        for end in JAN[:25]:
            assert await _range_of(db_service, start, end) == _sql_date_range(rows, start, end), (start, end)
    assert conn.loads == 1


@pytest.mark.asyncio
async def test_a_season_with_no_rows_is_an_answer_and_a_failed_read_is_not(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, SeasonConn([]))
    nothing = (None, None, [], [])
    conn.error = ConnectionResetError("gone")
    for loads in (1, 2):   # a failure is tried again on the next read
        assert await _range_of(db_service, JAN[0], JAN[9]) == nothing
        assert conn.loads == loads
    conn.error = None
    for _ in range(2):
        assert await _range_of(db_service, JAN[0], JAN[9]) == nothing
    assert conn.loads == 3


@pytest.mark.asyncio
async def test_a_missing_pool_is_not_kept(db_service, monkeypatch, known_period):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))
    assert await _range_of(db_service, JAN[0], JAN[9]) == (None, None, [], [])
    _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[3]


@pytest.mark.asyncio
async def test_a_failed_read_after_a_write_does_not_serve_the_old_rows(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    await _range_of(db_service, JAN[0], JAN[9])
    data_generation.bump(data_generation.STANDINGS)
    conn.error = ConnectionResetError("gone")
    assert await _range_of(db_service, JAN[0], JAN[9]) == (None, None, [], [])


@pytest.mark.asyncio
async def test_rows_read_after_a_failed_category_probe_are_used_but_not_kept(db_service, monkeypatch, known_period):
    """They lack the extra categories the league may score."""
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3], stats={"TO": 9})]))
    conn.fetchval.side_effect = [ConnectionResetError("gone"), True]
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[3]
    assert "stats" not in conn.fetch.call_args[0][0]
    for _ in range(2):
        assert (await _range_of(db_service, JAN[0], JAN[9]))[2][0]["TO"] == 9
    assert "stats" in conn.fetch.call_args[0][0]
    assert conn.loads == 2


@pytest.mark.asyncio
async def test_a_night_written_by_another_process_is_read_once_known(db_service, monkeypatch, known_period):
    """A deploy: the old process writes a night after this one loaded. This one
    learns of the period when it finds it in the database, and reads again."""
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    known_period[0] = 1
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[3]
    conn.rows.append(_season_row(2, JAN[4]))
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[3]
    known_period[0] = 2
    for _ in range(2):
        assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[4]
    assert conn.loads == 2


@pytest.mark.asyncio
async def test_a_known_period_with_no_rows_is_looked_for_once(db_service, monkeypatch, known_period):
    """Read-only mode: the known period moves on although nothing is written."""
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    await _range_of(db_service, JAN[0], JAN[9])
    for period in (2, 3):
        known_period[0] = period
        for _ in range(3):
            assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[3]
        assert conn.loads == period


@pytest.mark.asyncio
async def test_the_safety_cap_reads_the_season_again(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    await _range_of(db_service, JAN[0], JAN[9])
    DBService._season_snapshots[(1, 2026)].loaded_at -= data_generation.MAX_AGE_S + 1
    await _range_of(db_service, JAN[0], JAN[9])
    assert conn.loads == 2


@pytest.mark.asyncio
async def test_first_reads_at_the_same_moment_share_one_load(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    conn.gate = asyncio.Event()
    reads = [asyncio.create_task(_range_of(db_service, JAN[0], day)) for day in JAN[5:10]]
    await asyncio.sleep(0)
    conn.gate.set()
    assert [r[0] for r in await asyncio.gather(*reads)] == [JAN[3]] * 5
    assert conn.loads == 1


@pytest.mark.asyncio
async def test_a_read_after_a_write_does_not_join_the_load_before_it(db_service, monkeypatch, known_period):
    """Nor may that older load, when it ends last, replace the newer rows."""
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3])]))
    gate = conn.gate = asyncio.Event()
    before = asyncio.create_task(_range_of(db_service, JAN[0], JAN[9]))
    await asyncio.sleep(0)
    assert conn.loads == 1

    conn.rows.append(_season_row(2, JAN[4]))
    conn.gate = None
    data_generation.bump(data_generation.STANDINGS)
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[4]
    gate.set()
    assert (await before)[0] == JAN[3]
    assert (await _range_of(db_service, JAN[0], JAN[9]))[0] == JAN[4]
    assert conn.loads == 2


@pytest.mark.asyncio
async def test_averages_over_time_divides_counts_by_gp_and_keeps_rates(db_service, monkeypatch):
    rows = [{
        "scoring_period_id": 1, "date": date(2025, 11, 5), "team_id": 1, "team_name": "A", "gp": 10,
        "fgm": 45, "fga": 100, "fg_pct": 0.45, "ftm": 8, "fta": 10, "ft_pct": 0.8,
        "three_pm": 17, "reb": 56, "ast": 33, "stl": 9, "blk": 6, "pts": 142,
        "stats": '{"TO": 21, "A/TO": 1.5714}',
    }]
    conn = FakeConn(fetch_result=rows, dynamic_columns=True)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    [point] = await db_service.get_averages_over_time(None, 1234567890, 2026)

    assert point["gp"] == 10
    assert point["values"]["PTS"] == 14.2
    assert point["values"]["TO"] == 2.1
    # rates are already per-anything: never divided by games played
    assert point["values"]["FG%"] == 0.45
    assert point["values"]["A/TO"] == 1.5714
    assert point["pts"] == 14.2 and point["fg_pct"] == 0.45
    assert "stats" in conn.fetch.call_args[0][0]


@pytest.mark.asyncio
async def test_snapshot_over_time_returns_totals(db_service, monkeypatch):
    rows = [{
        "scoring_period_id": 1, "date": date(2025, 11, 5), "team_id": 1, "team_name": "A", "gp": 10,
        "fgm": 45, "fga": 100, "fg_pct": 0.45, "ftm": 8, "fta": 10, "ft_pct": 0.8,
        "three_pm": 17, "reb": 56, "ast": 33, "stl": 9, "blk": 6, "pts": 142,
    }]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    [point] = await db_service.get_snapshot_over_time([1], 1234567890, 2026)

    assert point["values"]["PTS"] == 142.0
    assert point["values"]["FG%"] == 0.45
    assert "GP" not in point["values"]
    # no stats column without the migration
    assert "stats" not in conn.fetch.call_args[0][0]
    assert conn.fetch.call_args[0][1:] == (1234567890, 2026)


@pytest.mark.asyncio
async def test_averages_over_time_skips_counts_when_no_games(db_service, monkeypatch):
    rows = [{
        "scoring_period_id": 1, "date": date(2025, 11, 5), "team_id": 1, "team_name": "A", "gp": 0,
        "fgm": 0, "fga": 0, "fg_pct": 0.0, "ftm": 0, "fta": 0, "ft_pct": 0.0,
        "three_pm": 0, "reb": 0, "ast": 0, "stl": 0, "blk": 0, "pts": 0,
    }]
    conn = FakeConn(fetch_result=rows)
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    [point] = await db_service.get_averages_over_time(None, 1234567890, 2026)

    assert "PTS" not in point["values"]
    assert point["pts"] is None


OVER_TIME_SOURCES = ("rankings_avg", "rankings_totals", "snapshot", "averages")


class OverTimeConn(SeasonConn):
    """SeasonConn for the rankings sources' query as well."""

    async def _load(self, query, *args):
        assert "ORDER BY" in query and args == (1, 2026)
        if self.error is not None:
            raise self.error
        return list(self.rows)


def _over_time(db_service, source, team_ids=None):
    if source == "snapshot":
        return db_service.get_snapshot_over_time(team_ids, 1, 2026)
    if source == "averages":
        return db_service.get_averages_over_time(team_ids, 1, 2026)
    table = {"rankings_avg": "team_rankings_averages", "rankings_totals": "team_rankings_totals"}[source]
    return db_service.get_rankings_over_time(table, team_ids, 1, 2026)


def _over_time_rows():
    """Rows that serve both kinds of source: two dates, three teams, extras."""
    return [
        {**_season_row(p, JAN[p], team, stats={"TO": 3.0} if team == 2 else None),
         "rk_total": 10.0 * p + team, "ranks": '{"TO": 2, "TOTAL": 40}' if team == 2 else None}
        for p in (1, 2) for team in (1, 2, 3)
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("source", OVER_TIME_SOURCES)
async def test_over_time_reads_once_and_filters_teams_in_memory(db_service, monkeypatch, known_period, source):
    conn = _use(db_service, monkeypatch, OverTimeConn(_over_time_rows()))
    everything = await _over_time(db_service, source)
    assert [(p["date"], p["team_id"]) for p in everything] == [(JAN[d], t) for d in (1, 2) for t in (1, 2, 3)]
    for team_ids in ([2], [3, 1], [99], []):
        assert await _over_time(db_service, source, team_ids) == [
            p for p in everything if not team_ids or p["team_id"] in team_ids]
    assert conn.loads == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("source", OVER_TIME_SOURCES)
async def test_over_time_callers_cannot_change_what_is_held(db_service, monkeypatch, known_period, source):
    conn = _use(db_service, monkeypatch, OverTimeConn(_over_time_rows()))
    first = await _over_time(db_service, source)
    expected = copy.deepcopy(first)
    for point in first:
        for name in ("ranks", "values"):   # the dicts inside a point
            if point.get(name):
                point[name].clear()
        point.clear()
    assert await _over_time(db_service, source) == expected
    assert conn.loads == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("source", OVER_TIME_SOURCES)
async def test_over_time_is_read_again_after_a_standings_write(db_service, monkeypatch, known_period, source):
    conn = _use(db_service, monkeypatch, OverTimeConn(_over_time_rows()))
    await _over_time(db_service, source)
    data_generation.bump(data_generation.BOX_SCORES)
    await _over_time(db_service, source)
    assert conn.loads == 1
    data_generation.bump(data_generation.STANDINGS)
    conn.rows = conn.rows[:3]
    assert len(await _over_time(db_service, source)) == 3
    assert conn.loads == 2
    known_period[0] = 5   # a period the held rows lack, written by another process
    await _over_time(db_service, source)
    await _over_time(db_service, source)
    assert conn.loads == 3


@pytest.mark.asyncio
@pytest.mark.parametrize("source", OVER_TIME_SOURCES)
async def test_over_time_does_not_keep_a_failed_read(db_service, monkeypatch, known_period, source):
    conn = _use(db_service, monkeypatch, OverTimeConn(_over_time_rows()))
    conn.error = ConnectionResetError("gone")
    assert await _over_time(db_service, source) == []
    conn.error = None
    assert len(await _over_time(db_service, source)) == 6


@pytest.mark.asyncio
async def test_over_time_does_not_keep_an_empty_rankings_read(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, OverTimeConn([]))
    assert await _over_time(db_service, "rankings_avg") == []
    conn.rows = _over_time_rows()
    assert len(await _over_time(db_service, "rankings_avg")) == 6
    assert conn.loads == 2


@pytest.mark.asyncio
async def test_concurrent_over_time_requests_share_one_read(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, OverTimeConn(_over_time_rows()))
    release = asyncio.Event()

    async def fetch(*args):
        await release.wait()
        return conn.rows

    conn.fetch.side_effect = fetch
    calls = [asyncio.ensure_future(_over_time(db_service, "rankings_avg")) for _ in range(5)]
    await asyncio.sleep(0.01)
    release.set()
    assert all(len(points) == 6 for points in await asyncio.gather(*calls))
    assert conn.loads == 1


class _NamedRecord(_FakeRecord):
    """Like asyncpg.Record, also indexed by column name."""

    def __getitem__(self, key):
        return super().__getitem__(self._k.index(key) if isinstance(key, str) else key)


def test_records_frame_with_columns_reads_by_name():
    """A subset or reordered ``columns`` gets each column's own values."""
    from app.utils.frames import records_frame

    df = records_frame(
        [_NamedRecord({"player_id": 1, "game_date": date(2026, 1, 5), "min": 31.5})],
        columns=["game_date", "player_id"],
    )
    assert df.row(0) == (date(2026, 1, 5), 1)


@pytest.mark.asyncio
async def test_surprise_write_replaces_the_night(db_service, monkeypatch):
    """With ``night``, rows of that night the scoring no longer produced are
    deleted in the same transaction as the upsert."""
    conn = FakeConn()
    conn.execute = AsyncMock(return_value="DELETE 1")
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    night = date(2026, 1, 15)
    row = ("0021409900", 7, night) + (None,) * 24

    assert await db_service.insert_model_surprise_rows([row], night=night)
    sql, *args = conn.execute.await_args.args
    assert sql.strip().startswith("DELETE FROM model_surprise_results")
    assert args == [night, ["0021409900"], [7]]
    conn.executemany.assert_awaited_once()


@pytest.mark.asyncio
@pytest.mark.parametrize("rows", [[("0021409900", 7, date(2026, 1, 15)) + (None,) * 24], []])
async def test_surprise_write_for_some_players_deletes_only_theirs(db_service, monkeypatch, rows):
    """A subset is not the whole night: without the player limit every other
    player's stored row of that night would be deleted."""
    conn = FakeConn()
    conn.execute = AsyncMock(return_value="DELETE 1")
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    night = date(2026, 1, 15)

    assert await db_service.insert_model_surprise_rows(rows, night=night, players=[7, 8])
    sql, *args = conn.execute.await_args.args
    assert "s.game_date = $1 AND s.player_id = ANY($4::bigint[])" in " ".join(sql.split())
    assert args == [night, [r[0] for r in rows], [r[1] for r in rows], [7, 8]]


@pytest.mark.asyncio
async def test_surprise_history_read_error_is_not_an_empty_night(db_service, monkeypatch):
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=None))
    assert await db_service.get_fs_player_rows_through(date(2026, 1, 15)) is None

    class _Broken:
        def acquire(self):
            raise OSError("connection lost")
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=_Broken()))
    assert await db_service.get_fs_player_rows_through(date(2026, 1, 15), [7]) is None


@pytest.mark.asyncio
async def test_surprise_write_without_night_only_upserts(db_service, monkeypatch):
    conn = FakeConn()
    conn.execute = AsyncMock()
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))
    assert await db_service.insert_model_surprise_rows([("g", 1, date(2026, 1, 15)) + (None,) * 24])
    conn.execute.assert_not_awaited()


class TestInjuryTimestamp:
    """TIMESTAMPTZ parameters must be aware: asyncpg reads a naive datetime as local time."""

    def test_keeps_the_instant(self):
        from app.services.db_service import _injury_timestamp
        want = datetime(2026, 12, 20, 18, 30, tzinfo=timezone.utc)
        for text in ("2026-12-20T18:30:00+00:00", "2026-12-20T13:30:00-05:00", "2026-12-20T18:30:00"):
            ts = _injury_timestamp(text)
            assert ts == want and ts.tzinfo is not None

    def test_missing_time_falls_back_to_now(self):
        from app.services.db_service import _injury_timestamp
        assert abs(_injury_timestamp("") - datetime.now(timezone.utc)) < timedelta(minutes=1)


class TestDbWakeLog:
    """The pool's setup hook logs the first DB use after 5 idle minutes, so the
    logs show which request or job woke the scale-to-zero database."""

    @pytest.fixture(autouse=True)
    def _fresh(self, monkeypatch):
        import app.services.db_service as module
        monkeypatch.setattr(module, "_last_db_use", None)
        self.module = module

    @pytest.mark.asyncio
    async def test_logs_first_use_and_after_idle_only(self, monkeypatch, caplog):
        import logging
        clock = [1000.0]
        monkeypatch.setattr(self.module.time, "monotonic", lambda: clock[0])
        with caplog.at_level(logging.INFO, logger="app.services.db_service"):
            await self.module._log_db_wake(None)                  # first use
            clock[0] += 60
            await self.module._log_db_wake(None)                  # still awake
            clock[0] += self.module.DB_WAKE_IDLE_S
            await self.module._log_db_wake(None)                  # idle 300s
        wakes = [r.getMessage() for r in caplog.records if "DB wake" in r.getMessage()]
        assert wakes == ["DB wake: first use", "DB wake: idle 300s"]

    @pytest.mark.asyncio
    async def test_pool_is_created_with_the_hook(self, monkeypatch):
        from unittest.mock import AsyncMock
        from app.services.db_service import DBService
        create = AsyncMock(return_value=object())
        monkeypatch.setattr(self.module.asyncpg, "create_pool", create)
        monkeypatch.setattr(self.module.settings, "db_enabled", True)
        monkeypatch.setattr(self.module.settings, "database_url", "postgresql://x")
        svc = DBService()
        monkeypatch.setattr(svc, "_pool", None)
        await svc._get_pool()
        assert create.await_args.kwargs["setup"] is self.module._log_db_wake


class TestPoolGuards:
    """Every query uses the same pool, subject to the database guards."""

    @pytest.fixture
    def create_pool(self, monkeypatch):
        from app.services import db_service as mod
        created = AsyncMock(return_value=object())
        monkeypatch.setattr(mod.asyncpg, "create_pool", created)
        monkeypatch.setattr(mod, "_refused_host", None)
        monkeypatch.setattr(mod.settings, "db_enabled", True)
        monkeypatch.setattr(mod.settings, "database_url",
                            "postgresql://u:p@ep-staging-123.c-2.eu-central-1.aws.neon.tech/db?sslmode=require")
        monkeypatch.setattr(mod.settings, "db_read_only", False)
        monkeypatch.setattr(mod.settings, "db_allowed_hosts", "")
        return created

    @pytest.mark.asyncio
    async def test_disabled_never_connects_with_a_url(self, db_service, create_pool, monkeypatch):
        from app.services import db_service as mod
        monkeypatch.setattr(mod.settings, "db_enabled", False)
        assert await db_service._get_pool() is None
        assert await db_service.delete_injury_status("Boston Celtics", "Test Player") is True
        create_pool.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_disabled_does_not_use_an_existing_pool(self, db_service, create_pool, monkeypatch):
        from app.services import db_service as mod
        assert await db_service._get_pool() is not None
        monkeypatch.setattr(mod.settings, "db_enabled", False)
        assert await db_service._get_pool() is None
        create_pool.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_enabled_creates_the_pool_without_additional_guards(self, db_service, create_pool):
        assert await db_service._get_pool() is not None
        kwargs = create_pool.await_args.kwargs
        assert "server_settings" not in kwargs
        assert set(kwargs) == {"min_size", "max_size", "init", "setup"}

    @pytest.mark.asyncio
    async def test_read_only_sessions_default_to_read_only_transactions(self, db_service, create_pool, monkeypatch):
        from app.services import db_service as mod
        monkeypatch.setattr(mod.settings, "db_read_only", True)
        assert await db_service._get_pool() is not None
        assert create_pool.await_args.kwargs["server_settings"] == {"default_transaction_read_only": "on"}

    @pytest.mark.asyncio
    async def test_host_not_on_the_allowlist_gets_no_pool(self, db_service, create_pool, monkeypatch, caplog):
        import logging
        from app.services import db_service as mod
        monkeypatch.setattr(mod.settings, "db_allowed_hosts", "ep-other-999.c-2.eu-central-1.aws.neon.tech")
        with caplog.at_level(logging.ERROR, logger=mod.__name__):
            assert await db_service._get_pool() is None
            assert await db_service._get_pool() is None
        create_pool.assert_not_awaited()
        assert len([r for r in caplog.records if "DB_ALLOWED_HOSTS" in r.getMessage()]) == 1

    @pytest.mark.asyncio
    async def test_host_on_the_allowlist_connects(self, db_service, create_pool, monkeypatch):
        from app.services import db_service as mod
        monkeypatch.setattr(mod.settings, "db_allowed_hosts",
                            " EP-STAGING-123.c-2.eu-central-1.aws.neon.tech , other.example ")
        assert await db_service._get_pool() is not None
        create_pool.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_pooler_host_is_a_different_host(self, db_service, create_pool, monkeypatch):
        from app.services import db_service as mod
        monkeypatch.setattr(mod.settings, "database_url",
                            "postgresql://u:p@ep-staging-123-pooler.c-2.eu-central-1.aws.neon.tech/db")
        monkeypatch.setattr(mod.settings, "db_allowed_hosts", "ep-staging-123.c-2.eu-central-1.aws.neon.tech")
        assert await db_service._get_pool() is None


@pytest.mark.asyncio
async def test_recent_game_dates_are_read_once_until_a_box_score_write(db_service, monkeypatch):
    from app.utils import data_generation

    conn = FakeConn(fetch_result=[{"game_date": date(2026, 1, 2)}, {"game_date": date(2026, 1, 1)}])
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    first = await db_service.get_recent_game_dates()
    assert first == [date(2026, 1, 2), date(2026, 1, 1)]
    first.append(date(1999, 1, 1))   # a caller's copy: the cached list is unaffected
    assert await db_service.get_recent_game_dates() == [date(2026, 1, 2), date(2026, 1, 1)]
    assert conn.fetch.await_count == 1

    data_generation.bump(data_generation.BOX_SCORES)
    await db_service.get_recent_game_dates()
    assert conn.fetch.await_count == 2


@pytest.mark.asyncio
async def test_no_recent_game_dates_are_not_kept(db_service, monkeypatch):
    conn = FakeConn(fetch_result=[])
    monkeypatch.setattr(db_service, "_get_pool", AsyncMock(return_value=FakePool(conn)))

    await db_service.get_recent_game_dates()
    await db_service.get_recent_game_dates()
    assert conn.fetch.await_count == 2


@pytest.mark.asyncio
async def test_first_queries_at_the_same_time_open_one_pool(db_service, monkeypatch):
    """The standings sync's first use of the database is three reads at once:
    each opened its own pool, and all but the last were never closed."""
    import asyncio

    import app.services.db_service as module

    opened = []

    async def create_pool(*_a, **_k):
        await asyncio.sleep(0)
        opened.append(object())
        return opened[-1]

    monkeypatch.setattr(module.settings, "database_url", "postgres://test/x")
    monkeypatch.setattr(module.settings, "db_enabled", True)
    monkeypatch.setattr(module.settings, "db_allowed_hosts", "")
    monkeypatch.setattr(module.asyncpg, "create_pool", create_pool)
    pools = await asyncio.gather(*(db_service._get_pool() for _ in range(3)))
    assert len(opened) == 1 and set(pools) == {opened[0]}


@pytest.mark.asyncio
async def test_a_caller_changing_its_rows_does_not_change_the_kept_ones(db_service, monkeypatch, known_period):
    conn = _use(db_service, monkeypatch, SeasonConn([_season_row(1, JAN[3]), _season_row(2, JAN[4])]))
    first = await _range_of(db_service, JAN[4], JAN[9])
    expected = [[dict(r) for r in part] for part in first[2:]]
    for part in first[2:]:
        part[0].clear()
        part.clear()
    again = await _range_of(db_service, JAN[4], JAN[9])
    assert list(again[2:]) == expected
    assert conn.loads == 1
