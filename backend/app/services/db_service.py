import functools
import json
import logging
import struct
import time
from bisect import bisect_left, bisect_right
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable, Mapping, Optional, Sequence
from urllib.parse import urlsplit
import asyncpg
import polars as pl
from app.config import settings
from app.utils import category_storage, data_generation
from app.utils.category_storage import SNAPSHOT_FIXED_CATEGORIES, TOTAL_KEY
from app.utils.constants import DERIVED_CATEGORIES
from app.models.injury_models import InjuryRecord
from app.utils.frames import dicts_frame, records_frame
from app.utils.single_flight import coalesced
from model_stats_inference.research import config as rconfig

logger = logging.getLogger(__name__)

_RANKINGS_COL_MAP = {
    'FG%': 'rk_fg_pct',
    'FT%': 'rk_ft_pct',
    '3PM': 'rk_three_pm',
    'REB': 'rk_reb',
    'AST': 'rk_ast',
    'STL': 'rk_stl',
    'BLK': 'rk_blk',
    'PTS': 'rk_pts',
}

_SNAPSHOT_COL_MAP = {
    'GP': 'gp',
    'FGM': 'fgm',
    'FGA': 'fga',
    'FG%': 'fg_pct',
    'FTM': 'ftm',
    'FTA': 'fta',
    'FT%': 'ft_pct',
    '3PM': 'three_pm',
    'REB': 'reb',
    'AST': 'ast',
    'STL': 'stl',
    'BLK': 'blk',
    'PTS': 'pts',
}


def _snapshot_row_to_categories(row: Mapping[str, Any]) -> dict:
    """A snapshot row as `team_id`/`team_name` plus one key per category code.

    The same wide shape the live-ESPN path builds from ESPN's own payload, so
    everything downstream of here works off category codes alone and never has
    to know which of them happen to have a dedicated column.

    NUMERIC columns arrive as Decimal; cast so a frame built from these rows is
    uniformly float rather than object dtype.
    """
    fixed = {cat: row.get(col) for cat, col in _SNAPSHOT_COL_MAP.items()}
    merged = category_storage.merge_categories(fixed, row.get('stats'))
    return {
        'team_id': row['team_id'],
        'team_name': row['team_name'],
        **{cat: float(value) for cat, value in merged.items()},
    }


def known_snapshot_period() -> int:
    """DataProvider.known_snapshot_period(), or 0 when unknown."""
    from app.services.data_provider import DataProvider
    known = getattr(DataProvider(), 'known_snapshot_period', None)
    try:
        return int(known()) if callable(known) else 0
    except (TypeError, ValueError):
        return 0


class _StandingsRead:
    """When rows of the standings tables were read, and whether they still hold."""

    def __init__(self, newest_period: int, generation: tuple[int, ...], known_period: int):
        self.newest_period = newest_period
        self.generation = generation
        self.known_period = known_period
        self.loaded_at = time.monotonic()

    def is_current(self, known_period: int) -> bool:
        """Until a standings write by this process (or the generations' safety
        cap), or until the process learns of a period these rows lack: during a
        deploy the old process may write a night after this one loaded. That
        reloads once per period, because a read-only server's known period
        moves on although nothing is written."""
        if known_period > self.newest_period and known_period > self.known_period:
            return False
        return data_generation.is_fresh(self.generation, (data_generation.STANDINGS,), self.loaded_at)


class RankingsSeason(_StandingsRead):
    """One season of a rankings table, as over-time points."""

    def __init__(self, points: list[dict], newest_period: int,
                 generation: tuple[int, ...], known_period: int):
        super().__init__(newest_period, generation, known_period)
        self.points = points


class SeasonSnapshots(_StandingsRead):
    """One season of team_daily_snapshot in memory: a few hundred small rows, so
    any date range is answered from here instead of by queries of its own.
    ``rows`` come ordered by date, then team."""

    def __init__(self, rows: Sequence[Mapping[str, Any]], generation: tuple[int, ...], known_period: int):
        super().__init__(max((row['scoring_period_id'] for row in rows), default=0), generation, known_period)
        self.by_date: dict[date, list[Mapping[str, Any]]] = {}
        for row in rows:
            self.by_date.setdefault(row['date'], []).append(row)
        self.dates = list(self.by_date)

    def latest_date(self, day: date) -> Optional[date]:
        """The newest snapshot date on or before ``day``."""
        i = bisect_right(self.dates, day)
        return self.dates[i - 1] if i else None

    def date_before(self, day: date) -> Optional[date]:
        """The newest snapshot date strictly before ``day``."""
        i = bisect_left(self.dates, day)
        return self.dates[i - 1] if i else None


def fs_records_to_frame(records) -> pl.DataFrame:
    """asyncpg rows -> pipeline frame (uppercase columns, pl.Date GAME_DATE).

    Built column by column straight from the records. The obvious
    ``[dict(r) for r in records]`` first costs ~80 MB of transient peak on a full
    ~96k-row history — the records already hold boxed Python values, so the dicts
    add pure container overhead for nothing.
    """
    if not records:
        return pl.DataFrame()
    df = records_frame(records)
    return df.rename({c: c.upper() for c in df.columns})


def _real_columns(stats: Iterable[str]) -> str:
    """Stat columns for a history read, sent as 4-byte reals instead of 8-byte
    doubles. Box-score stats are whole numbers far below 2^24, which a real
    holds exactly; asyncpg hands both back as a Python float. FG_PCT is a true
    fraction and keeps its full precision."""
    return ", ".join(s.lower() if s == "FG_PCT" else f"{s.lower()}::real AS {s.lower()}" for s in stats)


# What the feature engine reads of a stored game (USG is derived, not stored).
_HISTORY_PLAYER_STATS = [s for s in rconfig.BASE_STATS if s != "USG"]
_HISTORY_TEAM_STATS = list(dict.fromkeys([*rconfig.OPP_ALLOWED_STATS, *rconfig.TEAM_OWN_STATS]))
_SURPRISE_STATS = ["MIN", "PTS", "REB", "AST", "FG3M", "STL", "BLK", "FGM", "FGA", "FTM", "FTA"]


# Rows per cursor fetch when streaming a big table into a frame. Small enough
# that only one chunk of boxed asyncpg records is alive at a time, large enough
# that the per-chunk frame overhead stays negligible.
FS_FETCH_CHUNK_ROWS = 10_000


async def _fetch_frame_chunked(conn: asyncpg.Connection, query: str, *args, upper: bool = True) -> pl.DataFrame:
    """Stream a query into a pipeline frame through a server-side cursor.

    ``conn.fetch`` materializes every row as a Record before the frame exists,
    so a ~90k-row history peaks at ~160 MB over the 22 MB frame it becomes —
    the spike that pushed the nightly over a 512 MB container. Fetching
    FS_FETCH_CHUNK_ROWS at a time converts each chunk to a frame and frees its
    records before the next arrives, so the peak is one chunk plus the frame.
    Same columns, same rows, same order as a single fetch. ``upper=False``
    keeps the database's lowercase column names.
    """
    parts: list[pl.DataFrame] = []
    async with conn.transaction():
        cursor = await conn.cursor(query, *args)
        while chunk := await cursor.fetch(FS_FETCH_CHUNK_ROWS):
            parts.append(fs_records_to_frame(chunk) if upper else records_frame(chunk))
            del chunk
    if not parts:
        return pl.DataFrame()
    return pl.concat(parts, how="vertical_relaxed") if len(parts) > 1 else parts[0]


async def _upsert_vectors(conn, player_rows: list[tuple], team_allowed_rows: list[tuple],
                          team_own_rows: list[tuple]) -> None:
    """The vector upsert on an open connection (inside the caller's transaction)."""
    if player_rows:
        await conn.executemany(
            """
            INSERT INTO fs_player_vectors
                (player_id, player_name, team_id, position,
                 last_game_date, games_count, eligible, features, updated_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb, NOW())
            ON CONFLICT (player_id) DO UPDATE SET
                player_name    = EXCLUDED.player_name,
                team_id        = EXCLUDED.team_id,
                position       = EXCLUDED.position,
                last_game_date = EXCLUDED.last_game_date,
                games_count    = EXCLUDED.games_count,
                eligible       = EXCLUDED.eligible,
                features       = EXCLUDED.features,
                updated_at     = NOW()
            """,
            player_rows,
        )
    for table, rows in (
        ("fs_team_allowed_vectors", team_allowed_rows),
        ("fs_team_own_vectors", team_own_rows),
    ):
        if rows:
            await conn.executemany(
                f"""
                INSERT INTO {table} (team_id, features, updated_at)
                VALUES ($1, $2::jsonb, NOW())
                ON CONFLICT (team_id) DO UPDATE SET
                    features   = EXCLUDED.features,
                    updated_at = NOW()
                """,
                rows,
            )


# A player's vector is ~240 numbers whose JSON key names are the same on every
# row and more than half of its JSON. So the values travel as packed
# float8 bytes, and each distinct key list once, on its first player's row (in
# one statement, so keys and values are always from the same snapshot).
_PLAYER_VECTORS_SQL = """
    WITH v AS MATERIALIZED (
        SELECT p.player_id, p.player_name, p.team_id, p.position,
               p.last_game_date, p.games_count, f.ks, f.vals
        FROM fs_player_vectors p
        CROSS JOIN LATERAL (
            SELECT array_agg(e.key ORDER BY e.ord) AS ks,
                   string_agg(float8send(COALESCE((e.value #>> '{}')::float8, 'NaN'::float8)),
                              ''::bytea ORDER BY e.ord) AS vals
            FROM jsonb_each(p.features) WITH ORDINALITY AS e(key, value, ord)
        ) f
        WHERE $1::bigint[] IS NULL OR p.player_id = ANY($1::bigint[])
    )
    SELECT player_id, player_name, team_id, position, last_game_date, games_count, vals,
           dense_rank() OVER (ORDER BY ks) AS keyset,
           CASE WHEN row_number() OVER (PARTITION BY ks ORDER BY player_id) = 1 THEN ks END AS keys
    FROM v
    ORDER BY player_id
"""


def _decode_player_vectors(rows: Iterable[Any]) -> list[dict]:
    """_PLAYER_VECTORS_SQL rows -> one dict per player with ``features`` as
    {name: float or None}. Raises if a row's values don't fit its key list."""
    rows = list(rows)
    keysets = {r["keyset"]: r["keys"] for r in rows if r["keys"] is not None}
    out = []
    for r in rows:
        # features = {} aggregates to NULL keys and NULL values.
        keys, vals = keysets.get(r["keyset"]) or [], r["vals"] or b""
        if len(vals) != 8 * len(keys):
            raise ValueError(
                f"player {r['player_id']}: {len(vals)} bytes of feature values for {len(keys)} names"
            )
        out.append({
            "player_id": r["player_id"], "player_name": r["player_name"],
            "team_id": r["team_id"], "position": r["position"],
            "last_game_date": r["last_game_date"], "games_count": r["games_count"],
            # NaN is how the query sends JSON null.
            "features": {k: None if v != v else v
                         for k, v in zip(keys, struct.unpack(f">{len(keys)}d", vals))},
        })
    return out


async def _init_connection(conn: asyncpg.Connection) -> None:
    """asyncpg hands back jsonb as str without this, so every read site would
    have to json.loads by hand."""
    await conn.set_type_codec(
        'jsonb', encoder=json.dumps, decoder=json.loads, schema='pg_catalog'
    )


# Neon scales the compute to zero after 5 idle minutes and bills the time it is
# awake, so each first use after a quiet stretch costs at least 5 minutes of
# compute. Logging those uses (the line carries the request path or job name)
# shows which pages and jobs keep the database awake.
DB_WAKE_IDLE_S = 300.0
_last_db_use: Optional[float] = None


async def _log_db_wake(conn: asyncpg.Connection) -> None:
    """asyncpg pool ``setup`` hook: runs on every acquire, in the caller's
    context, so the log line names the request or job that woke the DB."""
    global _last_db_use
    now = time.monotonic()
    if _last_db_use is None or now - _last_db_use >= DB_WAKE_IDLE_S:
        idle = "first use" if _last_db_use is None else f"idle {int(now - _last_db_use)}s"
        logger.info(f"DB wake: {idle}")
    _last_db_use = now


def seconds_since_db_use() -> Optional[float]:
    """Seconds since this process last acquired a DB connection (None: never).
    Below DB_WAKE_IDLE_S the compute is still awake, so a deferrable write made
    now costs no wake of its own."""
    if _last_db_use is None:
        return None
    return time.monotonic() - _last_db_use


def _injury_timestamp(last_update: str) -> datetime:
    """InjuryRecord.last_update (UTC ISO string) as the aware datetime a
    TIMESTAMPTZ parameter needs; the current time when it is missing."""
    try:
        ts = datetime.fromisoformat(last_update)
    except ValueError:
        return datetime.now(timezone.utc)
    return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)


def _bumps(*families: str):
    """Decorate a DBService write: bump ``families``' data generations once it
    has run (failed too: a failed batch may have written part of itself), so
    read caches keyed on them read again. After, not before: a read that starts
    while the write is in flight must not be stored under the new generation."""
    def wrap(fn):
        @functools.wraps(fn)
        async def inner(*args, **kwargs):
            try:
                return await fn(*args, **kwargs)
            finally:
                data_generation.bump(*families)
        return inner
    return wrap


def _row_dates(*row_lists: Iterable[tuple]) -> set:
    """game_date (tuple index 3, insert_fs_rows' column order) of every row."""
    return {row[3] for rows in row_lists for row in rows if len(row) > 3}


# Columns of one season of fs_player_games the in-memory box-score store keeps
# (player_box_store): what the player profile's stats and game log read.
SEASON_BOX_PLAYER_COLS = (
    "player_id", "game_id", "game_date", "player_name", "team_id", "matchup", "position",
    "min", "pts", "reb", "ast", "stl", "blk", "tov", "fg3m", "fg3a",
    "fgm", "fga", "ftm", "fta", "plus_minus", "oreb", "dreb", "pf",
)
SEASON_BOX_TEAM_COLS = ("team_id", "game_id", "game_date", "pts", "fga", "fta", "tov")


_refused_host: Optional[str] = None


def _database_host_allowed(url: str) -> bool:
    """False when DB_ALLOWED_HOSTS is set and DATABASE_URL's host is not on
    it (logged once per host). Unset, every host is allowed."""
    global _refused_host
    allowed = settings.db_allowed_hosts_list
    if not allowed:
        return True
    try:
        host = (urlsplit(url).hostname or "").lower()
    except ValueError:
        host = ""
    if host in allowed:
        return True
    if host != _refused_host:
        _refused_host = host
        logger.error(
            f"DATABASE_URL host {host or '(unparseable)'!r} is not in DB_ALLOWED_HOSTS; "
            f"not connecting to the database"
        )
    return False


class DBService:
    _instance = None
    # None until probed once. Lets this code run against a database where
    # add_dynamic_category_columns.sql has not been applied yet: without the
    # probe every upsert would raise UndefinedColumnError into a log line and
    # snapshots would quietly stop being written.
    _dynamic_columns: Optional[bool] = None
    # The pool being opened now, so first uses at the same moment share one.
    _opening: dict = {}

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._pool: Optional[asyncpg.Pool] = None
        return cls._instance

    @staticmethod
    def is_configured() -> bool:
        """Whether this server is meant to have a database. When it is, a None
        from _get_pool means the connection failed, not that there is none."""
        url = settings.active_database_url
        return bool(url) and _database_host_allowed(url)

    async def _get_pool(self) -> Optional[asyncpg.Pool]:
        url = settings.active_database_url
        if not url:
            return None
        if self._pool is not None:
            return self._pool
        return await coalesced(DBService._opening, url, lambda: self._open_pool(url))

    async def _open_pool(self, url: str) -> Optional[asyncpg.Pool]:
        if self._pool is None:
            if not _database_host_allowed(url):
                return None
            options: dict[str, Any] = {}
            if settings.db_read_only:
                # A startup parameter, not a SET: asyncpg's RESET ALL on every
                # release returns to it, and asyncpg never sends READ WRITE.
                options["server_settings"] = {"default_transaction_read_only": "on"}
            try:
                self._pool = await asyncpg.create_pool(
                    url,
                    min_size=1,
                    max_size=5,
                    init=_init_connection,
                    setup=_log_db_wake,
                    **options,
                )
            except Exception as e:
                hint = (
                    " (DB_READ_ONLY needs the direct connection string, not the -pooler host)"
                    if settings.db_read_only else ""
                )
                logger.error(f"Failed to create DB connection pool: {type(e).__name__}: {e}{hint}")
                return None
            if settings.db_read_only:
                logger.info("DB pool opened read-only (DB_READ_ONLY=true): writes are rejected by Postgres")
        return self._pool

    async def _supports_dynamic_categories(self, conn) -> bool:
        if DBService._dynamic_columns is None:
            try:
                DBService._dynamic_columns = bool(await conn.fetchval(
                    """
                    SELECT EXISTS (
                        SELECT 1 FROM information_schema.columns
                        WHERE table_name = 'team_daily_snapshot' AND column_name = 'stats'
                    )
                    """
                ))
                if not DBService._dynamic_columns:
                    logger.warning(
                        "team_daily_snapshot.stats missing - per-category extras will not be "
                        "stored. Apply migrations/add_dynamic_category_columns.sql."
                    )
            except Exception as e:
                # Not cached: one failed probe would otherwise stop the extra
                # categories from being stored until the next restart.
                logger.error(f"Failed to probe for dynamic category columns: {type(e).__name__}: {e}")
                return False
        return DBService._dynamic_columns

    async def get_db_max_scoring_period(self, table: str, league_id: int, season_id: int) -> int:
        pool = await self._get_pool()
        if pool is None:
            return 0
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    f"SELECT COALESCE(MAX(scoring_period_id), 0) AS max_period FROM {table} "
                    "WHERE league_id = $1 AND season_id = $2",
                    league_id, season_id,
                )
                return row['max_period']
        except Exception as e:
            logger.error(f"Failed to query max scoring_period_id from {table}: {type(e).__name__}: {e}")
            return 0

    @_bumps(data_generation.STANDINGS)
    async def upsert_rankings_averages(
        self, scoring_period_id: int, rankings_df: pl.DataFrame, league_id: int, season_id: int,
        extras_by_team: Optional[dict] = None,
    ) -> bool:
        """extras_by_team: {team_id: {category: rank}} for categories with no
        rk_* column, plus TOTAL. None (the default) writes NULL, which is what a
        league on the fixed categories stores."""
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        snap_date = settings.season_start + timedelta(days=scoring_period_id - 1)
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                await conn.executemany(
                    f"""
                    INSERT INTO team_rankings_averages
                        (league_id, season_id, scoring_period_id, date, team_id, team_name,
                         rk_fg_pct, rk_ft_pct, rk_three_pm, rk_reb,
                         rk_ast, rk_stl, rk_blk, rk_pts, rk_total
                         {', ranks' if dynamic else ''})
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15{',$16::jsonb' if dynamic else ''})
                    ON CONFLICT (league_id, season_id, scoring_period_id, team_id) DO UPDATE SET
                        team_name   = EXCLUDED.team_name,
                        rk_fg_pct   = EXCLUDED.rk_fg_pct,
                        rk_ft_pct   = EXCLUDED.rk_ft_pct,
                        rk_three_pm = EXCLUDED.rk_three_pm,
                        rk_reb      = EXCLUDED.rk_reb,
                        rk_ast      = EXCLUDED.rk_ast,
                        rk_stl      = EXCLUDED.rk_stl,
                        rk_blk      = EXCLUDED.rk_blk,
                        rk_pts      = EXCLUDED.rk_pts,
                        rk_total    = EXCLUDED.rk_total
                        {', ranks = EXCLUDED.ranks' if dynamic else ''}
                    """,
                    [
                        (
                            league_id, season_id, scoring_period_id, snap_date,
                            int(row['team_id']), str(row['team_name']),
                            float(row['FG%']), float(row['FT%']), float(row['3PM']),
                            float(row['REB']), float(row['AST']), float(row['STL']),
                            float(row['BLK']), float(row['PTS']), float(row['TOTAL_POINTS']),
                        ) + ((
                            category_storage.dumps((extras_by_team or {}).get(int(row['team_id']))),
                        ) if dynamic else ())
                        for row in rankings_df.iter_rows(named=True)
                    ],
                )
            logger.info(
                f"Upserted team_rankings_averages for league_id={league_id} season_id={season_id} "
                f"scoring_period_id={scoring_period_id}"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to upsert team_rankings_averages: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.STANDINGS)
    async def upsert_rankings_totals(
        self, scoring_period_id: int, rankings_totals_df: pl.DataFrame, league_id: int, season_id: int,
        extras_by_team: Optional[dict] = None,
    ) -> bool:
        """extras_by_team: {team_id: {category: rank}} for categories with no
        rk_* column, plus TOTAL. None (the default) writes NULL, which is what a
        league on the fixed categories stores."""
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        snap_date = settings.season_start + timedelta(days=scoring_period_id - 1)
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                await conn.executemany(
                    f"""
                    INSERT INTO team_rankings_totals
                        (league_id, season_id, scoring_period_id, date, team_id, team_name,
                         rk_fg_pct, rk_ft_pct, rk_three_pm, rk_reb,
                         rk_ast, rk_stl, rk_blk, rk_pts, rk_total
                         {', ranks' if dynamic else ''})
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15{',$16::jsonb' if dynamic else ''})
                    ON CONFLICT (league_id, season_id, scoring_period_id, team_id) DO UPDATE SET
                        team_name   = EXCLUDED.team_name,
                        rk_fg_pct   = EXCLUDED.rk_fg_pct,
                        rk_ft_pct   = EXCLUDED.rk_ft_pct,
                        rk_three_pm = EXCLUDED.rk_three_pm,
                        rk_reb      = EXCLUDED.rk_reb,
                        rk_ast      = EXCLUDED.rk_ast,
                        rk_stl      = EXCLUDED.rk_stl,
                        rk_blk      = EXCLUDED.rk_blk,
                        rk_pts      = EXCLUDED.rk_pts,
                        rk_total    = EXCLUDED.rk_total
                        {', ranks = EXCLUDED.ranks' if dynamic else ''}
                    """,
                    [
                        (
                            league_id, season_id, scoring_period_id, snap_date,
                            int(row['team_id']), str(row['team_name']),
                            float(row['FG%']), float(row['FT%']), float(row['3PM']),
                            float(row['REB']), float(row['AST']), float(row['STL']),
                            float(row['BLK']), float(row['PTS']), float(row['TOTAL_POINTS']),
                        ) + ((
                            category_storage.dumps((extras_by_team or {}).get(int(row['team_id']))),
                        ) if dynamic else ())
                        for row in rankings_totals_df.iter_rows(named=True)
                    ],
                )
            logger.info(
                f"Upserted team_rankings_totals for league_id={league_id} season_id={season_id} "
                f"scoring_period_id={scoring_period_id}"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to upsert team_rankings_totals: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.STANDINGS)
    async def upsert_daily_snapshot(
        self, scoring_period_id: int, totals_df: pl.DataFrame, league_id: int, season_id: int
    ) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        snap_date = settings.season_start + timedelta(days=scoring_period_id - 1)
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                rows = []
                for row in totals_df.iter_rows(named=True):
                    fgm = int(row['FGM'])
                    fga = int(row['FGA'])
                    ftm = int(row['FTM'])
                    fta = int(row['FTA'])
                    rows.append((
                        league_id, season_id, scoring_period_id, snap_date,
                        int(row['team_id']), str(row['team_name']),
                        int(row['GP']),
                        fgm, fga, round(fgm / fga, 4) if fga > 0 else 0.0,
                        ftm, fta, round(ftm / fta, 4) if fta > 0 else 0.0,
                        int(row['3PM']), int(row['REB']), int(row['AST']),
                        int(row['STL']), int(row['BLK']), int(row['PTS']),
                    ) + ((
                        category_storage.dumps(
                            category_storage.extra_categories(row, SNAPSHOT_FIXED_CATEGORIES)
                        ),
                    ) if dynamic else ()))
                await conn.executemany(
                    f"""
                    INSERT INTO team_daily_snapshot
                        (league_id, season_id, scoring_period_id, date, team_id, team_name,
                         gp, fgm, fga, fg_pct, ftm, fta, ft_pct,
                         three_pm, reb, ast, stl, blk, pts
                         {', stats' if dynamic else ''})
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19{',$20::jsonb' if dynamic else ''})
                    ON CONFLICT (league_id, season_id, scoring_period_id, team_id) DO UPDATE SET
                        team_name = EXCLUDED.team_name,
                        gp        = EXCLUDED.gp,
                        fgm       = EXCLUDED.fgm,
                        fga       = EXCLUDED.fga,
                        fg_pct    = EXCLUDED.fg_pct,
                        ftm       = EXCLUDED.ftm,
                        fta       = EXCLUDED.fta,
                        ft_pct    = EXCLUDED.ft_pct,
                        three_pm  = EXCLUDED.three_pm,
                        reb       = EXCLUDED.reb,
                        ast       = EXCLUDED.ast,
                        stl       = EXCLUDED.stl,
                        blk       = EXCLUDED.blk,
                        pts       = EXCLUDED.pts
                        {', stats = EXCLUDED.stats' if dynamic else ''}
                    """,
                    rows,
                )
            logger.info(
                f"Upserted team_daily_snapshot for league_id={league_id} season_id={season_id} "
                f"scoring_period_id={scoring_period_id}"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to upsert team_daily_snapshot: {type(e).__name__}: {e}")
            return False

    async def get_latest_snapshot(self, league_id: int, season_id: int):
        """
        Returns (date, rows) where rows is a list of dicts with team totals keyed
        by category code -- see _snapshot_row_to_categories.
        Returns (None, []) if DB unavailable or empty.
        """
        pool = await self._get_pool()
        if pool is None:
            return None, []
        try:
            async with pool.acquire() as conn:
                max_row = await conn.fetchrow(
                    "SELECT COALESCE(MAX(scoring_period_id), 0) AS max_period FROM team_daily_snapshot "
                    "WHERE league_id = $1 AND season_id = $2",
                    league_id, season_id,
                )
                max_period = max_row['max_period']
                if max_period == 0:
                    return None, []
                dynamic = await self._supports_dynamic_categories(conn)
                rows = await conn.fetch(
                    f"""
                    SELECT team_id, team_name, gp, fgm, fga, fg_pct, ftm, fta, ft_pct,
                           three_pm, reb, ast, stl, blk, pts, date
                           {', stats' if dynamic else ''}
                    FROM team_daily_snapshot
                    WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = $3
                    """,
                    league_id, season_id, max_period
                )
                if not rows:
                    return None, []
                snap_date = rows[0]['date']
                return snap_date, [_snapshot_row_to_categories(dict(r)) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch latest snapshot: {type(e).__name__}: {e}")
            return None, []

    # (table, league_id, season_id) -> the season's stored rankings, and the
    # loads running now.
    _rankings_seasons: dict[tuple[str, int, int], RankingsSeason] = {}
    _rankings_season_loads: dict = {}

    async def get_rankings_over_time(
        self, table: str, team_ids: list[int] | None, league_id: int, season_id: int
    ) -> list[dict]:
        """The season's stored rankings, read once per standings write and
        filtered by team here. The points returned are the caller's own."""
        key = (table, league_id, season_id)
        known_period = known_snapshot_period()
        season = DBService._rankings_seasons.get(key)
        if season is None or not season.is_current(known_period):
            # Taken before the query, and part of the key: see get_season_snapshots.
            generation = data_generation.current(data_generation.STANDINGS)
            season = await coalesced(
                DBService._rankings_season_loads, (*key, generation, known_period),
                lambda: self._load_rankings_season(table, league_id, season_id, generation, known_period),
            )
        if season is None:
            return []
        wanted = set(team_ids or ())
        return [
            {**point, 'ranks': dict(point['ranks']) if point['ranks'] is not None else None}
            for point in season.points if not wanted or point['team_id'] in wanted
        ]

    async def _load_rankings_season(
        self, table: str, league_id: int, season_id: int,
        generation: tuple[int, ...], known_period: int
    ) -> Optional[RankingsSeason]:
        """None when the read failed or found nothing, neither of which is kept."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                # None: the probe failed, so this read may lack the extra categories.
                probed = DBService._dynamic_columns is not None
                rows = await conn.fetch(
                    f"""
                    SELECT r.scoring_period_id, r.date, r.team_id, r.team_name,
                           r.rk_fg_pct, r.rk_ft_pct, r.rk_three_pm, r.rk_reb,
                           r.rk_ast, r.rk_stl, r.rk_blk, r.rk_pts, r.rk_total,
                           {'r.ranks,' if dynamic else ''}
                           s.gp
                    FROM {table} r
                    LEFT JOIN team_daily_snapshot s
                        ON s.date = r.date AND s.team_id = r.team_id
                        AND s.league_id = r.league_id AND s.season_id = r.season_id
                    WHERE r.league_id = $1 AND r.season_id = $2
                    ORDER BY r.date, r.team_id
                    """,
                    league_id, season_id,
                )
            if not rows:
                return None
            rows = [dict(r) for r in rows]
            newest_period = max(row.pop('scoring_period_id') for row in rows)
            season = RankingsSeason(
                [self._rankings_row_to_point(row) for row in rows],
                newest_period, generation, known_period,
            )
        except Exception as e:
            logger.error(f"Failed to fetch rankings over time from {table}: {type(e).__name__}: {e}")
            return None
        key = (table, league_id, season_id)
        held = DBService._rankings_seasons.get(key)
        # A slower load that began earlier must not replace a newer one.
        if probed and (held is None or (held.generation, held.known_period) <= (generation, known_period)):
            DBService._rankings_seasons[key] = season
        return season

    async def get_latest_two_periods_rankings(
        self, league_id: int, season_id: int, table: str = 'team_rankings_averages',
        through_period: Optional[int] = None,
    ) -> list[dict]:
        """Rows for the two highest scoring periods that actually exist — the
        pair the Today hub diffs. Picks the top two present rather than
        (max, max-1) so a gap in the ledger still yields a comparable pair.
        `table` is team_rankings_averages or team_rankings_totals.
        ``through_period`` keeps the pair at or below that period: the daily
        recap's night, when ESPN has already moved past it."""
        if table not in ('team_rankings_averages', 'team_rankings_totals'):
            raise ValueError(f"Not a rankings table: {table}")
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                rows = await conn.fetch(
                    f"""
                    WITH periods AS (
                        SELECT DISTINCT scoring_period_id
                        FROM {table}
                        WHERE league_id = $1 AND season_id = $2
                          AND ($3::int IS NULL OR scoring_period_id <= $3::int)
                        ORDER BY scoring_period_id DESC
                        LIMIT 2
                    )
                    SELECT r.scoring_period_id, r.team_id, r.team_name,
                           r.rk_fg_pct, r.rk_ft_pct, r.rk_three_pm, r.rk_reb,
                           r.rk_ast, r.rk_stl, r.rk_blk, r.rk_pts, r.rk_total
                           {', r.ranks' if dynamic else ''}
                    FROM {table} r
                    JOIN periods p ON p.scoring_period_id = r.scoring_period_id
                    WHERE r.league_id = $1 AND r.season_id = $2
                    ORDER BY r.scoring_period_id, r.team_id
                    """,
                    league_id, season_id, through_period,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch latest two periods of rankings: {type(e).__name__}: {e}")
            return []

    async def get_team_snapshots_for_periods(
        self, periods: list[int], league_id: int, season_id: int
    ) -> list[dict]:
        """Season-to-date games played and counting stats per team at each of
        `periods`, from team_daily_snapshot: [{scoring_period_id, team_id, gp,
        three_pm, reb, ast, stl, blk, pts, stats?}] (`stats` holds the extra
        categories, e.g. TO, where the column exists)."""
        pool = await self._get_pool()
        if pool is None or not periods:
            return []
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                rows = await conn.fetch(
                    f"""
                    SELECT scoring_period_id, team_id, gp,
                           three_pm, reb, ast, stl, blk, pts
                           {', stats' if dynamic else ''}
                    FROM team_daily_snapshot
                    WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = ANY($3::int[])
                    """,
                    league_id, season_id, periods,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch team snapshots for periods {periods}: {type(e).__name__}: {e}")
            return []

    @staticmethod
    def _rankings_row_to_point(row: dict) -> dict:
        """Fold the JSONB extras into a generic `ranks` mapping alongside the
        rk_* columns the response already carries.

        `TOTAL` overrides rk_total when present: rk_total is the total over the
        fixed categories only, so for a league scoring more than those it is the
        wrong number to plot."""
        stored = category_storage.loads(row.pop('ranks', None))
        if not stored:
            row['ranks'] = None
            return row

        total = stored.pop(TOTAL_KEY, None)
        if total is not None:
            row['rk_total'] = total
        fixed = {cat: row.get(col) for cat, col in _RANKINGS_COL_MAP.items()}
        row['ranks'] = category_storage.merge_categories(fixed, stored)
        return row

    async def get_snapshot_over_time(
        self, team_ids: list[int] | None, league_id: int, season_id: int
    ) -> list[dict]:
        """Each team's season totals per day, per category."""
        return await self._stat_values_over_time(team_ids, league_id, season_id, per_game=False)

    async def get_averages_over_time(
        self, team_ids: list[int] | None, league_id: int, season_id: int
    ) -> list[dict]:
        """Each team's per-game averages per day, per category."""
        return await self._stat_values_over_time(team_ids, league_id, season_id, per_game=True)

    async def _stat_values_over_time(
        self, team_ids: list[int] | None, league_id: int, season_id: int, per_game: bool
    ) -> list[dict]:
        season = await self.get_season_snapshots(league_id, season_id)
        if season is None:
            return []
        wanted = set(team_ids or ())
        try:
            return [
                self._snapshot_row_to_point(dict(row), per_game)
                for rows in season.by_date.values() for row in rows
                if not wanted or row['team_id'] in wanted
            ]
        except Exception as e:
            kind = "averages" if per_game else "snapshot"
            logger.error(f"Failed to build {kind} over time: {type(e).__name__}: {e}")
            return []

    @staticmethod
    def _snapshot_row_to_point(row: dict, per_game: bool) -> dict:
        """A snapshot row as one over-time point: `values` holds every stored
        category (fixed columns plus JSONB extras) keyed by category code, and
        the legacy per-column fields mirror it for the fixed categories.

        Per game, a counted category is divided by games played; a derived one
        (FG%, A/TO, PPG...) is already a rate and is passed through as is."""
        fixed = {cat: row.get(col) for cat, col in _SNAPSHOT_COL_MAP.items()}
        merged = category_storage.merge_categories(fixed, row.get('stats'))
        gp = merged.pop('GP', None)
        gp = int(gp) if gp is not None else None
        values: dict[str, float] = {}
        for cat, raw in merged.items():
            value = float(raw)
            if per_game and cat not in DERIVED_CATEGORIES:
                if not gp:
                    continue
                value = round(value / gp, 4)
            values[cat] = value
        point = {
            'date': row['date'],
            'team_id': row['team_id'],
            'team_name': row['team_name'],
            'gp': gp,
            'values': values,
        }
        for cat in ('FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'):
            point[_SNAPSHOT_COL_MAP[cat]] = values.get(cat)
        return point

    async def get_snapshots_for_date_range(
        self, start_date: date, end_date: date, league_id: int, season_id: int
    ):
        """
        Returns (actual_end_date, actual_start_date, rows_end, rows_start) for delta calculation.
        Both ends are inclusive: a snapshot dated D holds totals through D's games,
        so the baseline subtracted is the latest snapshot *before* start_date.
        - actual_end_date: closest date <= end_date in DB
        - actual_start_date: first day the delta covers -- the day after the
          baseline snapshot, or the season start when there is no baseline
        - rows_start is empty list if no snapshot < start_date exists (treat as zeros)
        - Returns (None, None, [], []) if no end snapshot found

        Rows are keyed by category code, not column name, and carry whatever
        categories the league scores -- see _snapshot_row_to_categories.
        """
        season = await self.get_season_snapshots(league_id, season_id)
        actual_end_date = season.latest_date(end_date) if season is not None else None
        if actual_end_date is None:
            return None, None, [], []
        baseline_date = season.date_before(start_date)
        actual_start_date = (
            baseline_date + timedelta(days=1) if baseline_date is not None
            else min(settings.season_start, start_date)
        )
        return (
            actual_end_date,
            actual_start_date,
            [_snapshot_row_to_categories(r) for r in season.by_date[actual_end_date]],
            [_snapshot_row_to_categories(r) for r in season.by_date.get(baseline_date, [])],
        )

    # (league_id, season_id) -> the season's snapshot rows, and the loads running now.
    _season_snapshots: dict[tuple[int, int], SeasonSnapshots] = {}
    _season_snapshot_loads: dict = {}

    async def get_season_snapshots(self, league_id: int, season_id: int) -> Optional[SeasonSnapshots]:
        """Every team_daily_snapshot row of the season, read once per standings
        write (see SeasonSnapshots.is_current). None when the read failed or
        there is no database, which is not kept; a season with no rows is."""
        known_period = known_snapshot_period()
        held = DBService._season_snapshots.get((league_id, season_id))
        if held is not None and held.is_current(known_period):
            return held
        # Taken before the query, and part of the key: a caller that comes after
        # a write never joins a load that began before it.
        generation = data_generation.current(data_generation.STANDINGS)
        return await coalesced(
            DBService._season_snapshot_loads, (league_id, season_id, generation, known_period),
            lambda: self._load_season_snapshots(league_id, season_id, generation, known_period),
        )

    async def _load_season_snapshots(
        self, league_id: int, season_id: int, generation: tuple[int, ...], known_period: int
    ) -> Optional[SeasonSnapshots]:
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                dynamic = await self._supports_dynamic_categories(conn)
                # None: the probe failed, so this read may lack the extra categories.
                probed = DBService._dynamic_columns is not None
                rows = await conn.fetch(
                    f"""
                    SELECT scoring_period_id, date, team_id, team_name,
                           {', '.join(_SNAPSHOT_COL_MAP.values())}{', stats' if dynamic else ''}
                    FROM team_daily_snapshot
                    WHERE league_id = $1 AND season_id = $2
                    ORDER BY date, team_id
                    """,
                    league_id, season_id,
                )
        except Exception as e:
            logger.error(f"Failed to load the season's snapshots: {type(e).__name__}: {e}")
            return None
        season = SeasonSnapshots(rows, generation, known_period)
        logger.info(f"Season snapshots loaded: {len(rows)} rows, {len(season.by_date)} dates, "
                    f"newest period {season.newest_period}")
        held = DBService._season_snapshots.get((league_id, season_id))
        # A slower load that began earlier must not replace a newer one.
        if probed and (held is None or (held.generation, held.known_period) <= (generation, known_period)):
            DBService._season_snapshots[(league_id, season_id)] = season
        return season

    @_bumps(data_generation.ESTIMATOR)
    async def upsert_estimator_prediction(self, df: pl.DataFrame, league_id: int, season_id: int) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "DELETE FROM estimator_prediction WHERE league_id = $1 AND season_id = $2",
                        league_id, season_id,
                    )
                    for row in df.iter_rows(named=True):
                        await conn.execute(
                            """
                            INSERT INTO estimator_prediction (
                                league_id, season_id, team_id, team_name, as_of_date, projected_total_gp,
                                estimated_final_fg_pct, estimated_final_ft_pct, estimated_final_three_pm,
                                estimated_final_reb, estimated_final_ast, estimated_final_stl,
                                estimated_final_blk, estimated_final_pts,
                                variance_fg_pct, variance_ft_pct, variance_three_pm,
                                variance_reb, variance_ast, variance_stl, variance_blk, variance_pts,
                                nba_avg_pace
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
                            ON CONFLICT (league_id, season_id, team_id) DO UPDATE SET
                                team_name = EXCLUDED.team_name,
                                as_of_date = EXCLUDED.as_of_date,
                                projected_total_gp = EXCLUDED.projected_total_gp,
                                estimated_final_fg_pct = EXCLUDED.estimated_final_fg_pct,
                                estimated_final_ft_pct = EXCLUDED.estimated_final_ft_pct,
                                estimated_final_three_pm = EXCLUDED.estimated_final_three_pm,
                                estimated_final_reb = EXCLUDED.estimated_final_reb,
                                estimated_final_ast = EXCLUDED.estimated_final_ast,
                                estimated_final_stl = EXCLUDED.estimated_final_stl,
                                estimated_final_blk = EXCLUDED.estimated_final_blk,
                                estimated_final_pts = EXCLUDED.estimated_final_pts,
                                variance_fg_pct = EXCLUDED.variance_fg_pct,
                                variance_ft_pct = EXCLUDED.variance_ft_pct,
                                variance_three_pm = EXCLUDED.variance_three_pm,
                                variance_reb = EXCLUDED.variance_reb,
                                variance_ast = EXCLUDED.variance_ast,
                                variance_stl = EXCLUDED.variance_stl,
                                variance_blk = EXCLUDED.variance_blk,
                                variance_pts = EXCLUDED.variance_pts,
                                nba_avg_pace = EXCLUDED.nba_avg_pace
                            """,
                            league_id,
                            season_id,
                            int(row['team_id']),
                            str(row['team_name']),
                            row['as_of_date'],
                            float(row['projected_total_gp']),
                            float(row['estimated_final_fg_pct']),
                            float(row['estimated_final_ft_pct']),
                            float(row['estimated_final_three_pm']),
                            float(row['estimated_final_reb']),
                            float(row['estimated_final_ast']),
                            float(row['estimated_final_stl']),
                            float(row['estimated_final_blk']),
                            float(row['estimated_final_pts']),
                            float(row['variance_fg_pct']),
                            float(row['variance_ft_pct']),
                            float(row['variance_three_pm']),
                            float(row['variance_reb']),
                            float(row['variance_ast']),
                            float(row['variance_stl']),
                            float(row['variance_blk']),
                            float(row['variance_pts']),
                            float(row['nba_avg_pace']),
                        )
            logger.debug(f"Upserted estimator_prediction for league_id={league_id} season_id={season_id}")
            return True
        except Exception as e:
            logger.error(f"Failed to upsert estimator_prediction: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.ESTIMATOR)
    async def upsert_estimator_ranking(self, df: pl.DataFrame, league_id: int, season_id: int) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "DELETE FROM estimator_ranking WHERE league_id = $1 AND season_id = $2",
                        league_id, season_id,
                    )
                    for row in df.iter_rows(named=True):
                        await conn.execute(
                            """
                            INSERT INTO estimator_ranking (
                                league_id, season_id, team_id, team_name, rank, total_expected_pts,
                                expected_pts_fg_pct, expected_pts_ft_pct, expected_pts_three_pm,
                                expected_pts_reb, expected_pts_ast, expected_pts_stl,
                                expected_pts_blk, expected_pts_pts, projected_total_gp
                            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
                            ON CONFLICT (league_id, season_id, team_id) DO UPDATE SET
                                team_name = EXCLUDED.team_name,
                                rank = EXCLUDED.rank,
                                total_expected_pts = EXCLUDED.total_expected_pts,
                                expected_pts_fg_pct = EXCLUDED.expected_pts_fg_pct,
                                expected_pts_ft_pct = EXCLUDED.expected_pts_ft_pct,
                                expected_pts_three_pm = EXCLUDED.expected_pts_three_pm,
                                expected_pts_reb = EXCLUDED.expected_pts_reb,
                                expected_pts_ast = EXCLUDED.expected_pts_ast,
                                expected_pts_stl = EXCLUDED.expected_pts_stl,
                                expected_pts_blk = EXCLUDED.expected_pts_blk,
                                expected_pts_pts = EXCLUDED.expected_pts_pts,
                                projected_total_gp = EXCLUDED.projected_total_gp
                            """,
                            league_id,
                            season_id,
                            int(row['team_id']),
                            str(row['team_name']),
                            int(row['rank']),
                            float(row['total_expected_pts']),
                            float(row['expected_pts_fg_pct']),
                            float(row['expected_pts_ft_pct']),
                            float(row['expected_pts_three_pm']),
                            float(row['expected_pts_reb']),
                            float(row['expected_pts_ast']),
                            float(row['expected_pts_stl']),
                            float(row['expected_pts_blk']),
                            float(row['expected_pts_pts']),
                            float(row['projected_total_gp']),
                        )
            logger.debug(f"Upserted estimator_ranking for league_id={league_id} season_id={season_id}")
            return True
        except Exception as e:
            logger.error(f"Failed to upsert estimator_ranking: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.ESTIMATOR)
    async def upsert_estimator_rank_probability(self, df: pl.DataFrame, league_id: int, season_id: int) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return not settings.active_database_url
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "DELETE FROM estimator_rank_probability WHERE league_id = $1 AND season_id = $2",
                        league_id, season_id,
                    )
                    await conn.executemany(
                        """
                        INSERT INTO estimator_rank_probability (league_id, season_id, team_id, team_name, rank, prob)
                        VALUES ($1, $2, $3, $4, $5, $6)
                        """,
                        [
                            (league_id, season_id, int(row['team_id']), str(row['team_name']), int(row['rank']), float(row['prob']))
                            for row in df.iter_rows(named=True)
                        ],
                    )
            logger.debug(f"Upserted estimator_rank_probability for league_id={league_id} season_id={season_id}")
            return True
        except Exception as e:
            logger.error(f"Failed to upsert estimator_rank_probability: {type(e).__name__}: {e}")
            return False

    async def get_estimator_latest(self, league_id: int, season_id: int) -> dict:
        pool = await self._get_pool()
        if pool is None:
            return {}
        try:
            async with pool.acquire() as conn:
                predictions = await conn.fetch(
                    "SELECT * FROM estimator_prediction WHERE league_id = $1 AND season_id = $2 ORDER BY team_id",
                    league_id, season_id,
                )
                rankings = await conn.fetch(
                    "SELECT * FROM estimator_ranking WHERE league_id = $1 AND season_id = $2 ORDER BY rank",
                    league_id, season_id,
                )
                rank_probs = await conn.fetch(
                    "SELECT * FROM estimator_rank_probability WHERE league_id = $1 AND season_id = $2 "
                    "ORDER BY team_id, rank",
                    league_id, season_id,
                )
                return {
                    "predictions": [dict(r) for r in predictions],
                    "rankings": [dict(r) for r in rankings],
                    "rank_probabilities": [dict(r) for r in rank_probs],
                }
        except Exception as e:
            logger.error(f"Failed to fetch estimator latest: {type(e).__name__}: {e}")
            return {}

    async def get_latest_snapshot_date(self, league_id: int, season_id: int) -> Optional[date]:
        """Date of the newest team_daily_snapshot row, or None if there is none."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetchval(
                    "SELECT MAX(date) FROM team_daily_snapshot WHERE league_id = $1 AND season_id = $2",
                    league_id, season_id,
                )
        except Exception as e:
            logger.error(f"Failed to fetch latest snapshot date: {type(e).__name__}: {e}")
            return None

    async def get_estimator_as_of(self, league_id: int, season_id: int) -> Optional[date]:
        """Snapshot date the stored estimator results were computed from, or None."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetchval(
                    "SELECT MAX(as_of_date) FROM estimator_prediction WHERE league_id = $1 AND season_id = $2",
                    league_id, season_id,
                )
        except Exception as e:
            logger.error(f"Failed to fetch estimator as_of_date: {type(e).__name__}: {e}")
            return None

    async def estimator_has_data(self, league_id: int, season_id: int) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                count = await conn.fetchval(
                    "SELECT COUNT(*) FROM estimator_ranking WHERE league_id = $1 AND season_id = $2",
                    league_id, season_id,
                )
                return (count or 0) > 0
        except Exception as e:
            logger.error(f"Failed to check estimator data: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.INJURIES)
    async def upsert_injury_status(self, record: InjuryRecord, *, restamp: bool = False) -> bool:
        """True once written (or with the database off); False when the
        write failed, so a queued change can be kept for the next attempt.

        last_updated is the record's own last_update, not the time of this
        (deferred) write. A row that already has this status and reason is left
        alone unless restamp: the status changed and changed back since the row
        was written, so only its time is new."""
        if not settings.active_database_url:
            return True
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO player_injury_status (team, player, status, injury_reason, last_updated)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (team, player) DO UPDATE SET
                        status        = EXCLUDED.status,
                        injury_reason = EXCLUDED.injury_reason,
                        last_updated  = EXCLUDED.last_updated
                    WHERE player_injury_status.status IS DISTINCT FROM EXCLUDED.status
                       OR player_injury_status.injury_reason IS DISTINCT FROM EXCLUDED.injury_reason
                       OR ($6 AND player_injury_status.last_updated IS DISTINCT FROM EXCLUDED.last_updated)
                    """,
                    record.team, record.player, record.status, record.injury,
                    _injury_timestamp(record.last_update), restamp,
                )
            return True
        except Exception as e:
            logger.error(f"Failed to upsert injury status for {record.team}|{record.player}: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.INJURIES)
    async def delete_injury_status(self, team: str, player: str) -> bool:
        """True once deleted (or with the database off); False on failure."""
        if not settings.active_database_url:
            return True
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                await conn.execute(
                    "DELETE FROM player_injury_status WHERE team = $1 AND player = $2",
                    team, player,
                )
            return True
        except Exception as e:
            logger.error(f"Failed to delete injury status for {team}|{player}: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.INJURIES)
    async def rename_injury_team(self, old_team: str, new_team: str) -> None:
        """Move a team's rows to a new name; rows already under the new name win."""
        pool = await self._get_pool()
        if pool is None:
            return
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        """
                        DELETE FROM player_injury_status o
                        WHERE o.team = $1 AND EXISTS (
                            SELECT 1 FROM player_injury_status n WHERE n.team = $2 AND n.player = o.player
                        )
                        """,
                        old_team, new_team,
                    )
                    await conn.execute(
                        "UPDATE player_injury_status SET team = $2 WHERE team = $1",
                        old_team, new_team,
                    )
        except Exception as e:
            logger.error(f"Failed to rename injury team {old_team} -> {new_team}: {type(e).__name__}: {e}")

    async def get_injury_statuses_for_teams(self, teams: list[str]) -> list[dict]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT team, player, status, injury_reason FROM player_injury_status WHERE team = ANY($1)",
                    teams,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch injury statuses for teams: {type(e).__name__}: {e}")
            return []

    async def load_all_injury_statuses(self) -> list[dict]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT team, player, status, injury_reason, last_updated FROM player_injury_status"
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to load all injury statuses: {type(e).__name__}: {e}")
            return []

    # --- nightly model pipeline (feature-store rows / eval results / runs) ---

    async def fs_counts(self) -> tuple[int, int]:
        """(player rows, team rows) in the feature-store tables; (0, 0) on failure."""
        pool = await self._get_pool()
        if pool is None:
            return 0, 0
        try:
            async with pool.acquire() as conn:
                p = await conn.fetchval("SELECT COUNT(*) FROM fs_player_games")
                t = await conn.fetchval("SELECT COUNT(*) FROM fs_team_games")
                return int(p or 0), int(t or 0)
        except Exception as e:
            logger.error(f"Failed to count feature-store rows: {type(e).__name__}: {e}")
            return 0, 0

    async def get_team_defense_aggregates(self, season: str) -> list[dict]:
        """Season-to-date opponent ("allowed") per-game averages + pace proxy per
        team, self-joined from fs_team_games (the opponent is the other team of
        each game). Feeds the matchup page's defensive ranks — previously NBA's
        precomputed Opponent/Advanced tables, now derived from our own store.

        ``pace`` is the possession proxy (FGA + 0.44·FTA + TOV, both teams
        averaged) — a few possessions above NBA's official PACE (no offensive-
        rebound term) but rank/badge-equivalent."""
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT a.team_id,
                           COUNT(*)                                      AS gp,
                           AVG(b.pts)                                    AS opp_pts,
                           AVG(b.reb)                                    AS opp_reb,
                           AVG(b.ast)                                    AS opp_ast,
                           AVG(b.stl)                                    AS opp_stl,
                           AVG(b.blk)                                    AS opp_blk,
                           AVG(b.fg3m)                                   AS opp_fg3m,
                           SUM(b.fg_pct * b.fga) / NULLIF(SUM(b.fga), 0) AS opp_fg_pct,
                           AVG((a.fga + 0.44 * a.fta + a.tov)
                             + (b.fga + 0.44 * b.fta + b.tov)) / 2       AS pace
                    FROM fs_team_games a
                    JOIN fs_team_games b ON b.game_id = a.game_id AND b.team_id <> a.team_id
                    WHERE a.season = $1
                    GROUP BY a.team_id
                    """,
                    season,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to aggregate team defense for {season}: {type(e).__name__}: {e}")
            return []

    async def get_recent_minutes(self) -> dict[int, tuple[float, float]]:
        """player_id -> (average minutes over his last 5 appearances, average
        over the season of his latest one). UNGATED: sub-MIN_MINUTES games
        count, because the slider default should show real playing time, unlike
        the feature windows which treat them as DNPs."""
        pool = await self._get_pool()
        if pool is None:
            return {}
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT player_id,
                           AVG(min) FILTER (WHERE rn <= 5) AS last5,
                           AVG(min) FILTER (WHERE season = latest_season) AS season_avg
                    FROM (
                        SELECT player_id, min, season,
                               ROW_NUMBER() OVER w AS rn,
                               FIRST_VALUE(season) OVER w AS latest_season
                        FROM fs_player_games
                        WINDOW w AS (PARTITION BY player_id ORDER BY game_date DESC, game_id DESC)
                    ) t
                    GROUP BY player_id
                    """
                )
                return {int(r["player_id"]): (float(r["last5"]), float(r["season_avg"])) for r in rows}
        except Exception as e:
            logger.error(f"Failed to compute recent minutes averages: {type(e).__name__}: {e}")
            return {}

    async def get_minutes_games(self, since: date) -> list[tuple]:
        """Every team's box score since ``since``, oldest first, as (game_date,
        team_id, season, player ids, minutes, positions, then one list a stat of
        minutes.VACATED_STATS, then the team's margin: its points less the
        opponent's, None when the other team's lines are missing) of who played:
        what the default-minutes model replays
        (model_stats_inference/serving/minutes.py).
        One row a team game, so a season is ~2,500 rows rather than ~30,000."""
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT game_date, team_id, season,
                           ARRAY_AGG(player_id) AS players, ARRAY_AGG(min) AS minutes, ARRAY_AGG(position) AS positions,
                           ARRAY_AGG(pts) AS pts, ARRAY_AGG(fga) AS fga, ARRAY_AGG(ast) AS ast,
                           ARRAY_AGG(reb) AS reb, ARRAY_AGG(fg3a) AS fg3a, ARRAY_AGG(fta) AS fta,
                           CASE WHEN COUNT(*) OVER (PARTITION BY game_date, game_id) = 2
                                THEN 2 * SUM(pts) - SUM(SUM(pts)) OVER (PARTITION BY game_date, game_id) END AS margin
                    FROM fs_player_games
                    WHERE game_date >= $1 AND min > 0
                    GROUP BY game_date, game_id, team_id, season
                    ORDER BY game_date, game_id, team_id
                    """,
                    since,
                )
                return [tuple(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to read box scores for the minutes model: {type(e).__name__}: {e}")
            return []

    # limit -> (box-score generation, time.monotonic() stored, dates).
    _recent_dates: dict[int, tuple[tuple, float, tuple]] = {}

    async def get_recent_game_dates(self, limit: int = 60) -> list[date]:
        """Most recent distinct game dates in the store, newest first — the
        dates the what-if slate picker can offer without guessing. Kept until
        the next box-score write (or the data generations' safety cap); an
        empty list (a failed read, or an empty store) is not kept."""
        hit = DBService._recent_dates.get(limit)
        if hit is not None and data_generation.is_fresh(hit[0], (data_generation.BOX_SCORES,), hit[1]):
            return list(hit[2])
        gen = data_generation.current(data_generation.BOX_SCORES)
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT DISTINCT game_date FROM fs_team_games "
                    "ORDER BY game_date DESC LIMIT $1",
                    limit,
                )
                dates = [r["game_date"] for r in rows]
                if dates:
                    DBService._recent_dates[limit] = (gen, time.monotonic(), tuple(dates))
                return dates
        except Exception as e:
            logger.error(f"Failed to list recent game dates: {type(e).__name__}: {e}")
            return []

    async def fs_has_date(self, game_date: date) -> Optional[bool]:
        """Whether the store already holds the night's rows. None = DB unavailable
        (the caller must NOT treat that as 'safe to predict')."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return bool(await conn.fetchval(
                    "SELECT EXISTS (SELECT 1 FROM fs_player_games WHERE game_date = $1)",
                    game_date,
                ))
        except Exception as e:
            logger.error(f"Failed to check fs rows for {game_date}: {type(e).__name__}: {e}")
            return None

    async def get_fs_rows_before(self, game_date: date) -> tuple[pl.DataFrame, pl.DataFrame]:
        """The model's only read boundary into fs_player_games. The MIN_MINUTES
        gate is enforced here (not at write time): storage keeps every played
        minute for other consumers, but sub-threshold games are DNPs to the
        feature math — same threshold research/training filters on.

        Returns pipeline-ready frames rather than dict rows: a full history is
        ~96k rows, and materializing a dict per row cost ~80 MB of transient peak
        on top of the records themselves — enough to matter on a small container
        (see fs_records_to_frame)."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame(), pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                players = await _fetch_frame_chunked(
                    conn,
                    "SELECT * FROM fs_player_games WHERE game_date < $1 AND min >= $2",
                    game_date, rconfig.MIN_MINUTES,
                )
                teams = await conn.fetch(
                    "SELECT * FROM fs_team_games WHERE game_date < $1", game_date
                )
                return players, fs_records_to_frame(teams)
        except Exception as e:
            logger.error(f"Failed to fetch fs rows before {game_date}: {type(e).__name__}: {e}")
            return pl.DataFrame(), pl.DataFrame()

    async def get_fs_rows_before_for_players(
        self, game_date: date, player_ids: list[int], with_names: bool = True
    ) -> tuple[pl.DataFrame, pl.DataFrame]:
        """Same read boundary and MIN_MINUTES gate as ``get_fs_rows_before``, but
        only the given players' history. The nightly recompute needs exactly the
        players who played tonight; everyone else's vector is already stored.
        Team rows come whole: every team's vector is rebuilt each night and they
        are small (~10k rows for four seasons).

        Only the columns the recompute reads come back. ``with_names=False``
        also leaves out PLAYER_NAME, for the nightly: its own rows carry every
        recomputed player's name. The correction sweep has no other source."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame(), pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                players = await _fetch_frame_chunked(
                    conn,
                    f"SELECT player_id, game_id, game_date, {'player_name, ' if with_names else ''}team_id, "
                    f"position, {_real_columns(_HISTORY_PLAYER_STATS)} FROM fs_player_games "
                    "WHERE game_date < $1 AND min >= $2 AND player_id = ANY($3::bigint[])",
                    game_date, rconfig.MIN_MINUTES, [int(p) for p in player_ids],
                )
                teams = await conn.fetch(
                    f"SELECT team_id, game_id, season, game_date, {_real_columns(_HISTORY_TEAM_STATS)} "
                    "FROM fs_team_games WHERE game_date < $1",
                    game_date,
                )
                return players, fs_records_to_frame(teams)
        except Exception as e:
            logger.error(f"Failed to fetch fs rows for players before {game_date}: {type(e).__name__}: {e}")
            return pl.DataFrame(), pl.DataFrame()

    async def get_vectors_as_of(self) -> Optional[date]:
        """The latest game folded into the stored player vectors (max last_game_date),
        None when there are no vectors or the DB is unavailable."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetchval("SELECT MAX(last_game_date) FROM fs_player_vectors")
        except Exception as e:
            logger.error(f"Failed to read vectors as-of date: {type(e).__name__}: {e}")
            return None

    async def get_latest_fs_date_before(self, game_date: date) -> Optional[date]:
        """Latest qualifying game night in the store strictly before ``game_date``."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetchval(
                    "SELECT MAX(game_date) FROM fs_player_games WHERE game_date < $1 AND min >= $2",
                    game_date, rconfig.MIN_MINUTES,
                )
        except Exception as e:
            logger.error(f"Failed to read latest fs date before {game_date}: {type(e).__name__}: {e}")
            return None

    async def aggregate_player_games(
        self, start: date, end: date, season: str
    ) -> tuple[pl.DataFrame, Optional[date], Optional[date]]:
        """Per-player totals over [start, end] inclusive, for the dynamic
        time-range player stats feature. Returns (df, actual_start, actual_end)
        where the actual dates are the real game_date coverage found in the
        window (None if no rows at all). Percentages are SUM(makes)/SUM(attempts),
        never a mean of per-game ratios; gp is COUNT(*).

        Coverage rides along as window aggregates over the same GROUP BY rather
        than a second query: Neon round trips cost ~60ms each here, more than the
        scan itself. MAX(ARRAY[date, name]) picks the latest name the same way an
        ORDER BY array_agg would, but hash-aggregates instead of forcing a sort
        of every row in the window (which spills to disk at season length)."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame(), None, None
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT
                        player_id,
                        (MAX(ARRAY[game_date::text, player_name]))[2] AS player_name,
                        COUNT(*) AS gp,
                        SUM(pts) AS pts,
                        SUM(reb) AS reb,
                        SUM(ast) AS ast,
                        SUM(stl) AS stl,
                        SUM(blk) AS blk,
                        SUM(fgm) AS fgm,
                        SUM(fga) AS fga,
                        SUM(ftm) AS ftm,
                        SUM(fta) AS fta,
                        SUM(fg3m) AS three_pm,
                        SUM(fg3a) AS fg3a,
                        SUM(tov) AS tov,
                        SUM(oreb) AS oreb,
                        SUM(dreb) AS dreb,
                        SUM(pf) AS pf,
                        SUM(min) AS min,
                        COALESCE(SUM(fgm) / NULLIF(SUM(fga), 0), 0.0) AS fg_pct,
                        COALESCE(SUM(ftm) / NULLIF(SUM(fta), 0), 0.0) AS ft_pct,
                        MIN(MIN(game_date)) OVER () AS _actual_start,
                        MAX(MAX(game_date)) OVER () AS _actual_end
                    FROM fs_player_games
                    WHERE season = $1 AND game_date BETWEEN $2 AND $3 AND min > 0
                    GROUP BY player_id
                    """,
                    season, start, end,
                )
                records = []
                actual_start = actual_end = None
                for r in rows:
                    row = dict(r)
                    actual_start = row.pop('_actual_start')
                    actual_end = row.pop('_actual_end')
                    records.append(row)
                return dicts_frame(records), actual_start, actual_end
        except Exception as e:
            logger.error(f"Failed to aggregate player games for {start}..{end} ({season}): {type(e).__name__}: {e}")
            return pl.DataFrame(), None, None

    async def aggregate_single_player_games(
        self, player_id: int, start: date, end: date, season: str
    ) -> tuple[Optional[dict], Optional[date], Optional[date]]:
        """Totals for one ESPN athlete over [start, end]. Returns
        (row_dict | None, actual_start, actual_end)."""
        pool = await self._get_pool()
        if pool is None:
            return None, None, None
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT
                        player_id,
                        (array_agg(player_name ORDER BY game_date DESC))[1] AS player_name,
                        COUNT(*) AS gp,
                        SUM(pts) AS pts,
                        SUM(reb) AS reb,
                        SUM(ast) AS ast,
                        SUM(stl) AS stl,
                        SUM(blk) AS blk,
                        SUM(fgm) AS fgm,
                        SUM(fga) AS fga,
                        SUM(ftm) AS ftm,
                        SUM(fta) AS fta,
                        SUM(fg3m) AS three_pm,
                        SUM(min) AS min,
                        COALESCE(SUM(fgm) / NULLIF(SUM(fga), 0), 0.0) AS fg_pct,
                        COALESCE(SUM(ftm) / NULLIF(SUM(fta), 0), 0.0) AS ft_pct,
                        MIN(game_date) AS actual_start,
                        MAX(game_date) AS actual_end
                    FROM fs_player_games
                    WHERE season = $1
                      AND player_id = $2
                      AND game_date BETWEEN $3 AND $4
                      AND min > 0
                    GROUP BY player_id
                    """,
                    season, player_id, start, end,
                )
                if row is None:
                    return None, None, None
                data = dict(row)
                actual_start = data.pop("actual_start", None)
                actual_end = data.pop("actual_end", None)
                return data, actual_start, actual_end
        except Exception as e:
            logger.error(
                f"Failed to aggregate games for player {player_id} "
                f"{start}..{end} ({season}): {e}"
            )
            return None, None, None

    async def get_player_box_logs(self, player_id: int, season: str) -> list[dict]:
        """One season of games for a player, newest first, with both teams' scores."""
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT
                        p.game_id, p.season, p.game_date, p.matchup, p.min,
                        p.pts, p.reb, p.ast, p.stl, p.blk, p.tov,
                        p.fg3m, p.fg3a, p.fgm, p.fga, p.ftm, p.fta, p.plus_minus,
                        p.oreb, p.dreb, p.pf,
                        t.pts AS team_pts,
                        t.fga AS t_fga,
                        t.fta AS t_fta,
                        t.tov AS t_tov,
                        tm.team_min AS t_min,
                        opp.pts AS opp_pts
                    FROM fs_player_games p
                    LEFT JOIN fs_team_games t
                        ON t.game_id = p.game_id AND t.team_id = p.team_id
                    LEFT JOIN (
                        SELECT team_id, game_id, SUM(min) AS team_min
                        FROM fs_player_games
                        WHERE season = $2
                        GROUP BY team_id, game_id
                    ) tm ON tm.team_id = p.team_id AND tm.game_id = p.game_id
                    LEFT JOIN LATERAL (
                        SELECT o.pts
                        FROM fs_team_games o
                        WHERE o.game_id = p.game_id AND o.team_id <> p.team_id
                        LIMIT 1
                    ) opp ON true
                    WHERE p.player_id = $1 AND p.season = $2
                    ORDER BY p.game_date DESC, p.game_id DESC
                    """,
                    player_id,
                    season,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch box log for player {player_id}: {type(e).__name__}: {e}")
            return []

    async def load_season_box_rows(
        self, season: str, since: Optional[date] = None,
    ) -> Optional[tuple[pl.DataFrame, pl.DataFrame]]:
        """One season of box scores for the in-memory store (player_box_store):
        (player rows with SEASON_BOX_PLAYER_COLS, team rows with
        SEASON_BOX_TEAM_COLS), from ``since`` on when given. Every played and
        unplayed (0 min) line is included, as get_player_box_logs lists them.

        None when the DB is unavailable or the read failed, so the caller can
        tell a failure from a season with no games yet (empty frames). Streamed
        through a cursor: the season is ~10-35k rows, and a plain fetch would
        first box every one of them as a Record (see _fetch_frame_chunked).
        The stats are whole numbers, sent as reals (_real_columns)."""
        pool = await self._get_pool()
        if pool is None:
            return None
        where = "season = $1" + (" AND game_date >= $2" if since is not None else "")
        args = (season, since) if since is not None else (season,)
        # The ids, date and text columns lead both tuples; the rest are stats.
        player_cols = f"{', '.join(SEASON_BOX_PLAYER_COLS[:7])}, {_real_columns(SEASON_BOX_PLAYER_COLS[7:])}"
        team_cols = f"{', '.join(SEASON_BOX_TEAM_COLS[:3])}, {_real_columns(SEASON_BOX_TEAM_COLS[3:])}"
        try:
            async with pool.acquire() as conn:
                players = await _fetch_frame_chunked(
                    conn,
                    f"SELECT {player_cols} FROM fs_player_games WHERE {where}",
                    *args, upper=False,
                )
                teams = await conn.fetch(
                    f"SELECT {team_cols} FROM fs_team_games WHERE {where}", *args,
                )
                return players, records_frame(teams)
        except Exception as e:
            logger.error(f"Failed to load season box rows ({season}, since {since}): {type(e).__name__}: {e}")
            return None

    async def fetch_team_player_game_dates(
        self, team_id: int, season: str, dates: list[date], *, min_minutes: float = 15,
    ) -> list[dict[str, Any]]:
        """Played rows (min >= min_minutes) for one team on specific dates — B2B rest attribution."""
        if not dates:
            return []
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT player_id, game_date, player_name
                    FROM fs_player_games
                    WHERE team_id = $1 AND season = $2 AND game_date = ANY($3::date[]) AND min >= $4
                    """,
                    team_id,
                    season,
                    dates,
                    min_minutes,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(
                f"Failed B2B rest rows for team {team_id}: {type(e).__name__}: {e}"
            )
            return []

    async def fetch_team_player_b2b_minutes(
        self, team_id: int, season: str, dates: list[date],
    ) -> list[dict[str, Any]]:
        """All box-score rows for one team on B2B dates (raw minutes, including DNPs)."""
        if not dates:
            return []
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT player_id, game_date, player_name, min
                    FROM fs_player_games
                    WHERE team_id = $1 AND season = $2 AND game_date = ANY($3::date[])
                    """,
                    team_id,
                    season,
                    dates,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(
                f"Failed B2B minutes for team {team_id}: {type(e).__name__}: {e}"
            )
            return []

    async def get_latest_game_date(self, season: str) -> Optional[date]:
        """Most recent game_date with real box scores this season, or None if
        none exist yet. Used as the anchor for last_7/15/30 instead of real
        calendar today, so those windows stay meaningful once the season ends
        (real today would otherwise land in a dead offseason stretch)."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT MAX(game_date) AS d FROM fs_player_games WHERE season = $1 AND min > 0",
                    season,
                )
                return row['d'] if row else None
        except Exception as e:
            logger.error(f"Failed to fetch latest game date for season {season}: {type(e).__name__}: {e}")
            return None

    async def aggregate_shooting_by_player(
        self, seasons: list[str], start: Optional[date] = None, end: Optional[date] = None
    ) -> pl.DataFrame:
        """Per-player FG/FT/3P makes+attempts summed across `seasons` (a single
        season for a current-season aggregate, two prior seasons for a
        regression baseline), optionally bounded to [start, end]. Percentages
        are SUM(makes)/SUM(attempts), never a mean of per-game ratios."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT
                        player_id,
                        (array_agg(player_name ORDER BY game_date DESC))[1] AS player_name,
                        COUNT(*) AS gp,
                        SUM(fgm) AS fgm,
                        SUM(fga) AS fga,
                        COALESCE(SUM(fgm) / NULLIF(SUM(fga), 0), 0.0) AS fg_pct,
                        SUM(ftm) AS ftm,
                        SUM(fta) AS fta,
                        COALESCE(SUM(ftm) / NULLIF(SUM(fta), 0), 0.0) AS ft_pct,
                        SUM(fg3m) AS fg3m,
                        SUM(fg3a) AS fg3a,
                        COALESCE(SUM(fg3m) / NULLIF(SUM(fg3a), 0), 0.0) AS fg3_pct,
                        SUM(min) AS min
                    FROM fs_player_games
                    WHERE season = ANY($1::text[]) AND min > 0
                      AND ($2::date IS NULL OR game_date >= $2)
                      AND ($3::date IS NULL OR game_date <= $3)
                    GROUP BY player_id
                    """,
                    seasons, start, end,
                )
                return records_frame(rows)
        except Exception as e:
            logger.error(f"Failed to aggregate shooting for seasons {seasons}: {type(e).__name__}: {e}")
            return pl.DataFrame()

    async def get_usage_components(self, season: str, start: date, end: date) -> pl.DataFrame:
        """Per-game rows with everything USG% needs: player FGA/FTA/TOV/MIN plus
        that game's team FGA/FTA/TOV (fs_team_games) and team total MIN
        (fs_team_games has no min column — derived via SUM(fs_player_games.min)
        grouped by team_id+game_id). USG% itself is computed per game in Python
        (never from summed totals) then averaged over whatever window the
        caller wants (season, last-5, etc) from this same row set. Also carries
        the player's counting stats, which Category Movers reads from it."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT
                        p.player_id,
                        p.player_name,
                        p.game_id,
                        p.game_date,
                        p.min AS p_min,
                        p.fga AS p_fga,
                        p.fta AS p_fta,
                        p.tov AS p_tov,
                        p.pts, p.reb, p.ast, p.stl, p.blk, p.fg3m,
                        t.fga AS t_fga,
                        t.fta AS t_fta,
                        t.tov AS t_tov,
                        tm.team_min AS t_min
                    FROM fs_player_games p
                    JOIN fs_team_games t
                        ON t.team_id = p.team_id AND t.game_id = p.game_id
                    JOIN (
                        SELECT team_id, game_id, SUM(min) AS team_min
                        FROM fs_player_games
                        WHERE season = $1 AND game_date BETWEEN $2 AND $3
                        GROUP BY team_id, game_id
                    ) tm ON tm.team_id = p.team_id AND tm.game_id = p.game_id
                    WHERE p.season = $1 AND p.game_date BETWEEN $2 AND $3 AND p.min > 0
                    """,
                    season, start, end,
                )
                return records_frame(rows)
        except Exception as e:
            logger.error(f"Failed to fetch usage components for {start}..{end} ({season}): {type(e).__name__}: {e}")
            return pl.DataFrame()

    async def get_player_game_log(self, player_id: int, season: str, start: date, end: date) -> pl.DataFrame:
        """Single player's per-game rows with the same team components
        get_usage_components returns, so USG% per game can be computed with the
        identical formula and the chart agrees with the table by construction."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT
                        p.player_name,
                        p.game_date,
                        p.matchup,
                        p.min AS p_min,
                        p.fgm, p.fga, p.ftm, p.fta, p.fg3m, p.fg3a,
                        p.pts, p.reb, p.ast, p.stl, p.blk,
                        p.fga AS p_fga,
                        p.fta AS p_fta,
                        p.tov AS p_tov,
                        t.fga AS t_fga,
                        t.fta AS t_fta,
                        t.tov AS t_tov,
                        tm.team_min AS t_min
                    FROM fs_player_games p
                    JOIN fs_team_games t
                        ON t.team_id = p.team_id AND t.game_id = p.game_id
                    JOIN (
                        SELECT team_id, game_id, SUM(min) AS team_min
                        FROM fs_player_games
                        WHERE season = $2 AND game_date BETWEEN $3 AND $4
                        GROUP BY team_id, game_id
                    ) tm ON tm.team_id = p.team_id AND tm.game_id = p.game_id
                    WHERE p.player_id = $1 AND p.season = $2
                      AND p.game_date BETWEEN $3 AND $4 AND p.min > 0
                    ORDER BY p.game_date
                    """,
                    player_id, season, start, end,
                )
                return records_frame(rows)
        except Exception as e:
            logger.error(f"Failed to fetch game log for player {player_id} ({season}): {type(e).__name__}: {e}")
            return pl.DataFrame()

    async def get_games_since(self, since_date: date) -> dict[int, int]:
        """player_id -> distinct games played with game_date >= since_date
        (any season) — trailing-window recency count (e.g. games in the last
        15 days) used to filter out currently inactive/injured players
        regardless of season-total GP."""
        pool = await self._get_pool()
        if pool is None:
            return {}
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT player_id, COUNT(DISTINCT game_id) AS g
                    FROM fs_player_games
                    WHERE game_date >= $1 AND min > 0
                    GROUP BY player_id
                    """,
                    since_date,
                )
                return {int(r["player_id"]): int(r["g"]) for r in rows}
        except Exception as e:
            logger.error(f"Failed to count games since {since_date}: {type(e).__name__}: {e}")
            return {}

    async def insert_fs_rows(
        self, player_rows: list[tuple], team_rows: list[tuple], use_copy: bool = False
    ) -> bool:
        """Append raw game rows. Tuple order must match the column lists below.
        ON CONFLICT DO NOTHING makes re-runs of the same night no-ops.

        ``use_copy`` swaps the per-row INSERT for COPY, which has no conflict
        handling — only valid when the tables are known to be empty (bootstrap,
        which truncates first). A nightly's ~200 rows don't need it; a
        bootstrap's ~95k rows take minutes as individual INSERTs.
        """
        pool = await self._get_pool()
        if pool is None:
            return False
        player_cols = (
            "player_id, game_id, season, game_date, player_name, team_id, matchup, position, "
            "min, pts, reb, oreb, dreb, ast, fg3m, fg3a, stl, blk, tov, fgm, fga, ftm, fta, pf, plus_minus"
        )
        team_cols = (
            "team_id, game_id, season, game_date, team_name, matchup, "
            "pts, reb, ast, stl, blk, fg3m, fg_pct, fga, fta, tov"
        )
        try:
            if use_copy:
                return await self._copy_fs_rows(pool, player_rows, team_rows, player_cols, team_cols)
            return await self._insert_fs_rows(pool, player_rows, team_rows, player_cols, team_cols)
        finally:
            data_generation.bump(data_generation.BOX_SCORES, dates=_row_dates(player_rows, team_rows))

    async def _insert_fs_rows(
        self, pool, player_rows: list[tuple], team_rows: list[tuple], player_cols: str, team_cols: str,
    ) -> bool:
        """The per-row INSERT path of insert_fs_rows."""
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    if player_rows:
                        await conn.executemany(
                            f"INSERT INTO fs_player_games ({player_cols}) VALUES "
                            f"({', '.join(f'${i + 1}' for i in range(25))}) "
                            "ON CONFLICT (player_id, game_id) DO NOTHING",
                            player_rows,
                        )
                    if team_rows:
                        await conn.executemany(
                            f"INSERT INTO fs_team_games ({team_cols}) VALUES "
                            f"({', '.join(f'${i + 1}' for i in range(16))}) "
                            "ON CONFLICT (team_id, game_id) DO NOTHING",
                            team_rows,
                        )
            logger.info(f"Inserted {len(player_rows)} player / {len(team_rows)} team fs rows")
            return True
        except Exception as e:
            logger.error(f"Failed to insert fs rows: {type(e).__name__}: {e}")
            return False

    async def get_fs_rows_on(self, game_date: date) -> tuple[Optional[pl.DataFrame], Optional[pl.DataFrame]]:
        """Every stored row of one night, player and team, as pipeline frames
        (no MIN_MINUTES gate: the correction sweep compares what is stored).
        (None, None) when the DB is unavailable; empty frames for a night with
        no rows."""
        pool = await self._get_pool()
        if pool is None:
            return None, None
        try:
            async with pool.acquire() as conn:
                players = await conn.fetch("SELECT * FROM fs_player_games WHERE game_date = $1", game_date)
                teams = await conn.fetch("SELECT * FROM fs_team_games WHERE game_date = $1", game_date)
                return fs_records_to_frame(players), fs_records_to_frame(teams)
        except Exception as e:
            logger.error(f"Failed to fetch fs rows on {game_date}: {type(e).__name__}: {e}")
            return None, None

    async def apply_corrections(
        self, player_rows: list[tuple], team_rows: list[tuple], eval_actuals: list[tuple],
        vectors: Optional[tuple[list, list, list]] = None,
        drop_player_vectors: Optional[list[int]] = None,
    ) -> bool:
        """Write ESPN's later corrections and everything derived from them in
        ONE transaction: all of it lands, or none of it does. A partial write
        would leave the rows matching ESPN with stale actuals or vectors next
        to them, and the next sweep, comparing rows only, would never see it.

        ``player_rows`` / ``team_rows``: insert_fs_rows' tuple order. A row
        already stored gets its stat columns replaced and keeps the rest (its
        position above all); a row not stored yet is inserted.
        ``eval_actuals``: (game_id, player_id, pts, reb, ast, fg3m, stl, blk,
        fgm, fga, ftm, fta) for model_eval_results; only actual_* change: the
        predictions, and the minutes they were made with, stay as they were.
        ``vectors``: upsert_feature_vectors' rows, or None to leave them.
        ``drop_player_vectors``: players a correction left with no game above
        the model's minutes gate; a full rebuild has no vector for them.

        Only the nightly's correction sweep calls this, for nights already
        processed: the leakage guard is about predicting a night, and those
        predictions were made before its rows existed."""
        pool = await self._get_pool()
        if pool is None:
            return False
        player_cols = [
            "player_id", "game_id", "season", "game_date", "player_name", "team_id", "matchup", "position",
            "min", "pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk", "tov",
            "fgm", "fga", "ftm", "fta", "pf", "plus_minus",
        ]
        team_cols = [
            "team_id", "game_id", "season", "game_date", "team_name", "matchup",
            "pts", "reb", "ast", "stl", "blk", "fg3m", "fg_pct", "fga", "fta", "tov",
        ]
        stats = ["pts", "reb", "ast", "fg3m", "stl", "blk", "fgm", "fga", "ftm", "fta"]

        def upsert(table: str, cols: list[str], keys: tuple[str, str], replaced: list[str]) -> str:
            return (
                f"INSERT INTO {table} ({', '.join(cols)}) VALUES "
                f"({', '.join(f'${i + 1}' for i in range(len(cols)))}) "
                f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET "
                + ", ".join(f"{c} = EXCLUDED.{c}" for c in replaced)
            )
        try:
            return await self._apply_corrections(
                pool, upsert, player_cols, team_cols, stats,
                player_rows, team_rows, eval_actuals, vectors, drop_player_vectors,
            )
        finally:
            data_generation.bump(
                data_generation.BOX_SCORES, data_generation.NIGHTLY,
                dates=_row_dates(player_rows, team_rows),
            )

    @staticmethod
    async def _apply_corrections(
        pool, upsert, player_cols, team_cols, stats,
        player_rows, team_rows, eval_actuals, vectors, drop_player_vectors,
    ) -> bool:
        """apply_corrections' transaction."""
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    if player_rows:
                        await conn.executemany(
                            upsert("fs_player_games", player_cols, ("player_id", "game_id"), player_cols[8:]),
                            player_rows,
                        )
                    if team_rows:
                        await conn.executemany(
                            upsert("fs_team_games", team_cols, ("team_id", "game_id"), team_cols[6:]),
                            team_rows,
                        )
                    if eval_actuals:
                        sets = ", ".join(f"actual_{s} = ${i + 3}" for i, s in enumerate(stats))
                        await conn.executemany(
                            f"UPDATE model_eval_results SET {sets} WHERE game_id = $1 AND player_id = $2",
                            eval_actuals,
                        )
                    if vectors is not None:
                        await _upsert_vectors(conn, *vectors)
                    if drop_player_vectors:
                        await conn.execute(
                            "DELETE FROM fs_player_vectors WHERE player_id = ANY($1::bigint[])",
                            [int(p) for p in drop_player_vectors],
                        )
            logger.info(
                f"Applied corrections: {len(player_rows)} player / {len(team_rows)} team rows, "
                f"{len(eval_actuals)} eval rows, "
                f"{'no' if vectors is None else len(vectors[0])} player vectors"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to apply corrections (nothing written): {type(e).__name__}: {e}")
            return False

    async def get_nights_with_stale_surprises(self, since: date, min_minutes: float) -> Optional[list[tuple[date, int]]]:
        """(night, player id) from ``since`` where Boom or Bust no longer
        agrees with the stored box scores: a scored line whose minutes or
        stats differ, or a line of a scored night that is long enough to be
        scored and isn't. A night with no scored rows at all never appears.
        A rescore that failed after a correction is found here again the next
        morning. None when the DB is unavailable."""
        pool = await self._get_pool()
        if pool is None:
            return None
        stats = ["pts", "reb", "ast", "fg3m", "stl", "blk", "fgm", "fga", "ftm", "fta"]
        differs = " OR ".join([f"s.{c} IS DISTINCT FROM f.{c}" for c in stats] + ["s.minutes IS DISTINCT FROM f.min"])
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    f"""
                    SELECT DISTINCT f.game_date, f.player_id
                    FROM fs_player_games f
                    LEFT JOIN model_surprise_results s USING (game_id, player_id)
                    WHERE f.game_date >= $1
                      AND f.game_date IN (SELECT DISTINCT game_date FROM model_surprise_results WHERE game_date >= $1)
                      AND ((s.player_id IS NOT NULL AND ({differs}))
                           OR (s.player_id IS NULL AND f.min >= $2))
                    ORDER BY f.game_date, f.player_id
                    """,
                    since, float(min_minutes),
                )
                return [(r["game_date"], r["player_id"]) for r in rows]
        except Exception as e:
            logger.error(f"Failed to check Boom or Bust against the box scores: {type(e).__name__}: {e}")
            return None

    async def _copy_fs_rows(
        self, pool, player_rows: list[tuple], team_rows: list[tuple],
        player_cols: str, team_cols: str,
    ) -> bool:
        """COPY path for insert_fs_rows(use_copy=True). Empty tables only."""
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    for table, cols, rows in (
                        ("fs_player_games", player_cols, player_rows),
                        ("fs_team_games", team_cols, team_rows),
                    ):
                        if not rows:
                            continue
                        t0 = time.perf_counter()
                        await conn.copy_records_to_table(
                            table,
                            records=rows,
                            columns=[c.strip() for c in cols.split(",")],
                        )
                        logger.info(
                            f"COPY {len(rows)} rows into {table} in {time.perf_counter() - t0:.1f}s"
                        )
            return True
        except Exception as e:
            logger.error(f"Failed to COPY fs rows: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.BOX_SCORES)
    async def truncate_fs_tables(self) -> bool:
        """Wipe the raw-row store AND derived vectors (forced re-bootstrap starts clean)."""
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                await conn.execute(
                    "TRUNCATE fs_player_games, fs_team_games, "
                    "fs_player_vectors, fs_team_allowed_vectors, fs_team_own_vectors"
                )
            logger.info("Truncated feature-store + vector tables")
            return True
        except Exception as e:
            logger.error(f"Failed to truncate feature-store tables: {type(e).__name__}: {e}")
            return False

    async def upsert_feature_vectors(
        self, player_rows: list[tuple], team_allowed_rows: list[tuple], team_own_rows: list[tuple]
    ) -> bool:
        """Upsert the materialized 'as of now' vectors. player_rows tuple order:
        (player_id, player_name, team_id, position, last_game_date, games_count,
         eligible, features). team rows: (team_id, features). ``features`` is a dict;
         the jsonb codec encodes it, so never pass a pre-dumped JSON string."""
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await _upsert_vectors(conn, player_rows, team_allowed_rows, team_own_rows)
            logger.info(
                f"Upserted {len(player_rows)} player + {len(team_allowed_rows)} team feature vectors"
            )
            return True
        except Exception as e:
            logger.error(f"Failed to upsert feature vectors: {type(e).__name__}: {e}")
            return False

    async def get_feature_vector_keys(self) -> Optional[set[str]]:
        """Feature names stored across **all three** vector tables, or None if unknown.

        The union matters: a model's feature row is composed from all three
        (`LiveInference._assemble_row` merges the player vector, the own-team
        `TEAM_*` vector and the opponent `OPP_ALLOWED_*` vector), so checking only
        `fs_player_vectors` would report every team feature as permanently missing.

        Sampled from one row per table — each table is written from a single column
        set in one upsert, so one row characterises it. None means "cannot tell"
        (nothing materialized yet, or the query failed); callers should skip any
        staleness comparison rather than assume everything is missing.
        """
        pool = await self._get_pool()
        if pool is None:
            return None
        keys: set[str] = set()
        try:
            async with pool.acquire() as conn:
                for table in (
                    "fs_player_vectors",
                    "fs_team_allowed_vectors",
                    "fs_team_own_vectors",
                ):
                    row = await conn.fetchval(
                        f"SELECT ARRAY(SELECT jsonb_object_keys(features)) FROM {table} LIMIT 1"
                    )
                    if row:
                        keys.update(row)
        except Exception as e:
            logger.error(f"Failed to read feature vector keys: {type(e).__name__}: {e}")
            return None
        return keys or None

    async def load_feature_vectors(
        self, player_ids: Optional[list[int]] = None
    ) -> tuple[list[dict], list[dict], list[dict]]:
        """(player_vectors, team_allowed_vectors, team_own_vectors) rows for serving.
        ``player_ids`` limits the player rows (the nightly scores only the players
        who played); team rows always come whole."""
        pool = await self._get_pool()
        if pool is None:
            return [], [], []
        try:
            async with pool.acquire() as conn:
                pv = await conn.fetch(
                    _PLAYER_VECTORS_SQL,
                    None if player_ids is None else [int(p) for p in player_ids],
                )
                tav = await conn.fetch("SELECT * FROM fs_team_allowed_vectors")
                tov = await conn.fetch("SELECT * FROM fs_team_own_vectors")
                return _decode_player_vectors(pv), [dict(r) for r in tav], [dict(r) for r in tov]
        except Exception as e:
            logger.error(f"Failed to load feature vectors: {type(e).__name__}: {e}")
            return [], [], []

    async def get_model_nightly_run(self, game_date: date) -> Optional[dict]:
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT * FROM model_nightly_runs WHERE game_date = $1", game_date
                )
                return dict(row) if row else None
        except Exception as e:
            logger.error(f"Failed to fetch model nightly run for {game_date}: {type(e).__name__}: {e}")
            return None

    async def get_latest_model_nightly_run(self) -> Optional[dict]:
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    "SELECT * FROM model_nightly_runs ORDER BY game_date DESC LIMIT 1"
                )
                return dict(row) if row else None
        except Exception as e:
            logger.error(f"Failed to fetch latest model nightly run: {type(e).__name__}: {e}")
            return None

    async def get_latest_recap_ready_run(self, require_surprises: bool,
                                         before: Optional[date] = None) -> Optional[dict]:
        """The newest ledger row whose night is finished for the daily recap:
        a night without games, or an ingested night that (with
        ``require_surprises``) has its Boom or Bust rows too. The nightly
        writes the ledger row before it scores the surprises, so between the
        two the newest ledger night is not finished yet and this is the one
        before it. ``before``: only nights before that date."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT r.*
                    FROM model_nightly_runs r
                    WHERE ($2::date IS NULL OR r.game_date < $2::date)
                      AND (r.status = 'no_games'
                           OR (r.status IN ('processed', 'store_already_ingested')
                               AND (NOT $1 OR EXISTS (
                                   SELECT 1 FROM model_surprise_results s WHERE s.game_date = r.game_date
                               ))))
                    ORDER BY r.game_date DESC
                    LIMIT 1
                    """,
                    require_surprises, before,
                )
                return dict(row) if row else None
        except Exception as e:
            logger.error(f"Failed to fetch the latest recap-ready night: {type(e).__name__}: {e}")
            return None

    @_bumps(data_generation.NIGHTLY)
    async def upsert_model_nightly_run(
        self, game_date: date, status: str, num_games: int, num_rows: int
    ) -> bool:
        pool = await self._get_pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO model_nightly_runs (game_date, status, num_games, num_rows, ran_at)
                    VALUES ($1, $2, $3, $4, NOW())
                    ON CONFLICT (game_date) DO UPDATE SET
                        status    = EXCLUDED.status,
                        num_games = EXCLUDED.num_games,
                        num_rows  = EXCLUDED.num_rows,
                        ran_at    = NOW()
                    """,
                    game_date, status, num_games, num_rows,
                )
            logger.info(f"Marked model nightly run {game_date} as '{status}'")
            return True
        except Exception as e:
            logger.error(f"Failed to upsert model nightly run for {game_date}: {type(e).__name__}: {e}")
            return False

    @_bumps(data_generation.NIGHTLY)
    async def insert_model_eval_rows(self, rows: list[tuple]) -> bool:
        """Upsert predicted-vs-actual rows. Tuple order must match the columns below."""
        pool = await self._get_pool()
        if pool is None:
            return False
        stats = ["pts", "reb", "ast", "fg3m", "stl", "blk", "fgm", "fga", "ftm", "fta"]
        cols = (
            ["game_id", "player_id", "game_date", "player_name", "team_id",
             "opponent_team_id", "is_home", "minutes", "eligible", "reason"]
            + [f"pred_{s}" for s in stats]
            + [f"actual_{s}" for s in stats]
        )
        updates = ",\n".join(f"{c} = EXCLUDED.{c}" for c in cols if c not in ("game_id", "player_id"))
        try:
            async with pool.acquire() as conn:
                await conn.executemany(
                    f"INSERT INTO model_eval_results ({', '.join(cols)}) VALUES "
                    f"({', '.join(f'${i + 1}' for i in range(len(cols)))}) "
                    f"ON CONFLICT (game_id, player_id) DO UPDATE SET {updates}",
                    rows,
                )
            logger.info(f"Upserted {len(rows)} model eval rows")
            return True
        except Exception as e:
            logger.error(f"Failed to insert model eval rows: {type(e).__name__}: {e}")
            return False

    async def get_model_eval_for_date(self, game_date: date) -> list[dict]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT * FROM model_eval_results WHERE game_date = $1 ORDER BY player_id",
                    game_date,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch model eval rows for {game_date}: {type(e).__name__}: {e}")
            return []

    # --- surprises of the night (model_surprise_results) -----------------------

    async def get_fs_player_rows_through(
        self, game_date: date, players: Optional[list[int]] = None
    ) -> Optional[pl.DataFrame]:
        """Every played row up to and including the night, for the players who
        played that night only, with no MIN_MINUTES gate: the surprise z-scores
        rank tonight among ALL of a player's games. Restricting to the night's
        players keeps a 3-game night at a few thousand rows instead of the
        whole ~100k-row history, and only the numeric columns the z-scores read
        come back: the names and matchups are needed for the night's rows alone
        (get_fs_night_rows). ``players`` narrows it to those of them. None when
        the read failed: an empty frame means nobody (of ``players``) played."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await _fetch_frame_chunked(
                    conn,
                    f"""
                    SELECT player_id, game_id, season, game_date, {_real_columns(_SURPRISE_STATS)}
                    FROM fs_player_games
                    WHERE game_date <= $1 AND min > 0
                      AND player_id IN (
                        SELECT player_id FROM fs_player_games WHERE game_date = $1
                          AND ($2::bigint[] IS NULL OR player_id = ANY($2::bigint[]))
                      )
                    """,
                    game_date, players,
                )
        except Exception as e:
            logger.error(f"Failed to fetch fs rows through {game_date}: {type(e).__name__}: {e}")
            return None

    async def get_fs_night_rows(self, game_date: date) -> pl.DataFrame:
        """The night's played rows with the display fields the scored rows carry
        (name, NBA team, matchup); a few hundred rows."""
        pool = await self._get_pool()
        if pool is None:
            return pl.DataFrame()
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT player_id, game_id, game_date, player_name, team_id, matchup "
                    "FROM fs_player_games WHERE game_date = $1 AND min > 0",
                    game_date,
                )
                return fs_records_to_frame(rows)
        except Exception as e:
            logger.error(f"Failed to fetch fs night rows for {game_date}: {type(e).__name__}: {e}")
            return pl.DataFrame()

    async def get_latest_surprise_date(self) -> Optional[date]:
        """The newest scored night: MAX over the game_date index, not a scan of
        every distinct date."""
        pool = await self._get_pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetchval("SELECT MAX(game_date) FROM model_surprise_results")
        except Exception as e:
            logger.error(f"Failed to fetch latest surprise date: {type(e).__name__}: {e}")
            return None

    async def get_unscored_processed_nights(self, since: date) -> list[date]:
        """Nights the nightly ingested on or after ``since`` that have no
        surprise rows yet: what a backfill has to score (a deploy that landed
        after the nightly ran, a night the step failed on, or a night recorded
        as store_already_ingested after a crash, which skips the step)."""
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    """
                    SELECT r.game_date
                    FROM model_nightly_runs r
                    WHERE r.status IN ('processed', 'store_already_ingested') AND r.game_date >= $1
                      AND NOT EXISTS (
                          SELECT 1 FROM model_surprise_results s WHERE s.game_date = r.game_date
                      )
                    ORDER BY r.game_date
                    """,
                    since,
                )
                return [r["game_date"] for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch unscored nights: {type(e).__name__}: {e}")
            return []

    @_bumps(data_generation.NIGHTLY)
    async def insert_model_surprise_rows(
        self, rows: list[tuple], night: Optional[date] = None, players: Optional[list[int]] = None
    ) -> bool:
        """Upsert scored player-games. Tuple order must match the columns below.

        With ``night``, the write replaces that night: its stored rows not in
        ``rows`` (a line a correction took below the minutes floor) are
        deleted in the same transaction, so the stored night is exactly what
        the scoring produced and the staleness check does not flag it again.
        ``players`` (the ones that were scored, when not the whole night)
        limits that delete to their rows: everyone else's stay as stored."""
        pool = await self._get_pool()
        if pool is None:
            return False
        cols = [
            "game_id", "player_id", "game_date", "player_name", "team_id",
            "opponent_team_id", "is_home", "minutes",
            "pts", "reb", "ast", "fg3m", "stl", "blk", "fgm", "fga", "ftm", "fta",
            "metric_z", "metric_err", "score", "has_estimate", "verdict", "reasons",
            "season_id", "fantasy_team_id", "lineup_slot",
        ]
        updates = ",\n".join(f"{c} = EXCLUDED.{c}" for c in cols if c not in ("game_id", "player_id"))
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    removed = 0
                    if night is not None:
                        only = "" if players is None else "AND s.player_id = ANY($4::bigint[])"
                        status = await conn.execute(
                            f"""
                            DELETE FROM model_surprise_results s
                            WHERE s.game_date = $1 {only}
                              AND NOT EXISTS (
                                  SELECT 1 FROM unnest($2::text[], $3::bigint[]) AS k(game_id, player_id)
                                  WHERE k.game_id = s.game_id AND k.player_id = s.player_id)
                            """,
                            night, [str(r[0]) for r in rows], [int(r[1]) for r in rows],
                            *([] if players is None else [players]),
                        )
                        removed = int(status.split()[-1]) if status else 0
                    await conn.executemany(
                        f"INSERT INTO model_surprise_results ({', '.join(cols)}) VALUES "
                        f"({', '.join(f'${i + 1}' for i in range(len(cols)))}) "
                        f"ON CONFLICT (game_id, player_id) DO UPDATE SET {updates}, updated_at = NOW()",
                        rows,
                    )
            logger.info(f"Upserted {len(rows)} model surprise rows"
                        + (f", removed {removed} no longer scored" if removed else ""))
            return True
        except Exception as e:
            logger.error(f"Failed to insert model surprise rows: {type(e).__name__}: {e}")
            return False

    async def get_surprise_dates(self) -> list[date]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT DISTINCT game_date FROM model_surprise_results ORDER BY game_date DESC"
                )
                return [r["game_date"] for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch surprise dates: {type(e).__name__}: {e}")
            return []

    async def get_surprises_for_date(self, game_date: date) -> list[dict]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT * FROM model_surprise_results WHERE game_date = $1 "
                    "ORDER BY score DESC NULLS LAST",
                    game_date,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch surprises for {game_date}: {type(e).__name__}: {e}")
            return []

    async def get_surprise_period(
        self, start: date, end: date, min_score: float
    ) -> tuple[Optional[dict], list[dict]]:
        """Every night from ``start`` to ``end``: a summary (player-nights,
        scored, games, nights, newest write), then the player-nights at least
        ``min_score`` from 0 either way, best first. (None, []) when the range
        has no rows."""
        pool = await self._get_pool()
        if pool is None:
            return None, []
        try:
            async with pool.acquire() as conn:
                summary = await conn.fetchrow(
                    """
                    SELECT count(*) AS players_played,
                           count(score) AS players_scored,
                           count(*) FILTER (WHERE has_estimate) AS players_with_estimate,
                           count(DISTINCT game_id) AS games,
                           count(DISTINCT game_date) AS nights,
                           max(updated_at) AS computed_at
                    FROM model_surprise_results
                    WHERE game_date BETWEEN $1 AND $2
                    """,
                    start, end,
                )
                if summary is None or summary["players_played"] == 0:
                    return None, []
                rows = await conn.fetch(
                    """
                    SELECT * FROM model_surprise_results
                    WHERE game_date BETWEEN $1 AND $2
                      AND (score >= $3 OR score <= -$3)
                    ORDER BY score DESC
                    """,
                    start, end, min_score,
                )
                return dict(summary), [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to fetch surprises {start}..{end}: {type(e).__name__}: {e}")
            return None, []

    # ── Roster by day (fantasy_roster_day / fantasy_roster_moves) ──────────

    async def get_saved_roster_periods(self, periods: list[int], kind: str, team_id: int = 0) -> Optional[set[int]]:
        """Which of ``periods`` are stored completely for ``kind`` ('roster', per
        team, or 'moves', league-wide with team_id 0). None when there is no
        database (or it failed): the caller then treats every period as not stored."""
        pool = await self._get_pool()
        if pool is None or not periods:
            return None if pool is None else set()
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT scoring_period_id FROM fantasy_roster_period_saved "
                    "WHERE league_id = $1 AND season_id = $2 AND kind = $3 AND team_id = $4 "
                    "AND scoring_period_id = ANY($5::int[])",
                    settings.league_id, settings.season_id, kind, team_id, periods,
                )
                return {r["scoring_period_id"] for r in rows}
        except Exception as e:
            logger.error(f"Failed to read saved roster periods: {type(e).__name__}: {e}")
            return None

    async def get_roster_day_rows(self, period: int, team_id: int) -> list[dict]:
        pool = await self._get_pool()
        if pool is None:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT player_id, player_name, positions, pro_team_id, lineup_slot, stats "
                    "FROM fantasy_roster_day "
                    "WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = $3 AND team_id = $4 "
                    "ORDER BY player_id",
                    settings.league_id, settings.season_id, period, team_id,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to read roster day {period} team {team_id}: {type(e).__name__}: {e}")
            return []

    @_bumps(data_generation.ROSTER_DAY)
    async def save_roster_day(self, period: int, team_id: int, rows: list[tuple]) -> bool:
        """Store one team's roster for one period, then mark it saved, in one
        transaction. Row tuples: (player_id, player_name, positions, pro_team_id,
        lineup_slot, stats)."""
        pool = await self._get_pool()
        if pool is None:
            return False
        lid, sid = settings.league_id, settings.season_id
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "DELETE FROM fantasy_roster_day "
                        "WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = $3 AND team_id = $4",
                        lid, sid, period, team_id,
                    )
                    await conn.executemany(
                        "INSERT INTO fantasy_roster_day (league_id, season_id, scoring_period_id, team_id, player_id, "
                        "player_name, positions, pro_team_id, lineup_slot, stats) "
                        "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
                        [(lid, sid, period, team_id, *row) for row in rows],
                    )
                    await conn.execute(
                        "INSERT INTO fantasy_roster_period_saved (league_id, season_id, scoring_period_id, kind, team_id) "
                        "VALUES ($1, $2, $3, 'roster', $4) ON CONFLICT DO NOTHING",
                        lid, sid, period, team_id,
                    )
            logger.info(f"Roster day: stored period {period} team {team_id} ({len(rows)} rows)")
            return True
        except Exception as e:
            logger.error(f"Failed to store roster day {period} team {team_id}: {type(e).__name__}: {e}")
            return False

    async def get_roster_moves(self, periods: list[int]) -> Optional[list[dict]]:
        """The stored moves of ``periods``; None when the read failed (so a
        caller caching them can tell that from periods with no moves)."""
        pool = await self._get_pool()
        if pool is None or not periods:
            return []
        try:
            async with pool.acquire() as conn:
                rows = await conn.fetch(
                    "SELECT scoring_period_id, tx_id, kind, at, items FROM fantasy_roster_moves "
                    "WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = ANY($3::int[]) "
                    "ORDER BY at",
                    settings.league_id, settings.season_id, periods,
                )
                return [dict(r) for r in rows]
        except Exception as e:
            logger.error(f"Failed to read roster moves {periods}: {type(e).__name__}: {e}")
            return None

    @_bumps(data_generation.ROSTER_DAY)
    async def save_roster_moves(self, period: int, rows: list[tuple]) -> bool:
        """Store one period's transactions, then mark them saved. Row tuples:
        (tx_id, kind, at, items)."""
        pool = await self._get_pool()
        if pool is None:
            return False
        lid, sid = settings.league_id, settings.season_id
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "DELETE FROM fantasy_roster_moves WHERE league_id = $1 AND season_id = $2 AND scoring_period_id = $3",
                        lid, sid, period,
                    )
                    if rows:
                        await conn.executemany(
                            "INSERT INTO fantasy_roster_moves (league_id, season_id, scoring_period_id, tx_id, kind, at, items) "
                            "VALUES ($1, $2, $3, $4, $5, $6, $7)",
                            [(lid, sid, period, *row) for row in rows],
                        )
                    await conn.execute(
                        "INSERT INTO fantasy_roster_period_saved (league_id, season_id, scoring_period_id, kind) "
                        "VALUES ($1, $2, $3, 'moves') ON CONFLICT DO NOTHING",
                        lid, sid, period,
                    )
            return True
        except Exception as e:
            logger.error(f"Failed to store roster moves {period}: {type(e).__name__}: {e}")
            return False

    async def close(self) -> None:
        if self._pool is not None:
            await self._pool.close()
            self._pool = None


def get_db_service() -> DBService:
    return DBService()
