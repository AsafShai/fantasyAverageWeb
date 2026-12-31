"""One season of box scores in memory, for the player profile's stats and game log.

The profile's stats used to run one fs_player_games aggregate per request, and
its game log one join per player. Each new player opened was a database read,
and a read after five idle minutes wakes the scale-to-zero compute for at least
five more: player pages were the biggest single cause of Neon wakes. The rows
only change when the nightly job (or its correction sweep) writes them.

So the season's rows are read once, lazily on first use, and the stats windows
(season, last 7/15/30, last night, custom) and game logs are computed from them
here. ``data_generation`` tells the store when box scores were written and which
nights: it then re-reads only those nights (and anything newer than what it
holds). The nightly refreshes it right after writing, while the database is
awake anyway (``refresh_in_background``), so the next page view finds it current.

The results are the SQL's own (DBService.aggregate_single_player_games and
get_player_box_logs): same rows, same filters, same column math. Sums add up in
the same naive left-to-right way Postgres's float8 SUM does, in primary-key
order, so they are bit-identical; box-score values are whole numbers anyway,
which any order adds exactly.

When the store is unavailable (the first load failed, or the season asked for
is not the current one) the callers fall back to those SQL reads, as before.
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import date, timedelta
from typing import Optional

import numpy as np
import polars as pl

from app.config import settings
from app.services.db_service import DBService, SEASON_BOX_PLAYER_COLS, SEASON_BOX_TEAM_COLS
from app.utils import background_tasks, data_generation
from app.utils.frames import records_frame
from app.utils.memory import log_memory

logger = logging.getLogger(__name__)

_FLOAT_PLAYER_COLS = [c for c in SEASON_BOX_PLAYER_COLS if c not in (
    "player_id", "game_id", "game_date", "player_name", "team_id", "matchup", "position",
)]
PLAYER_SCHEMA: dict[str, pl.DataType] = {
    "player_id": pl.Int64, "game_id": pl.String, "game_date": pl.Date, "player_name": pl.String,
    "team_id": pl.Int64, "matchup": pl.String,
    # A handful of values over the whole season: the text once, a number per row.
    "position": pl.Categorical,
    **{c: pl.Float64 for c in _FLOAT_PLAYER_COLS},
}
TEAM_SCHEMA: dict[str, pl.DataType] = {
    "team_id": pl.Int64, "game_id": pl.String, "game_date": pl.Date,
    "pts": pl.Float64, "fga": pl.Float64, "fta": pl.Float64, "tov": pl.Float64,
}
assert tuple(PLAYER_SCHEMA) == SEASON_BOX_PLAYER_COLS and tuple(TEAM_SCHEMA) == SEASON_BOX_TEAM_COLS

# aggregate_single_player_games' summed columns: (output key, fs_player_games column).
_AGG_SUMS = (
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"),
    ("fgm", "fgm"), ("fga", "fga"), ("ftm", "ftm"), ("fta", "fta"), ("three_pm", "fg3m"), ("min", "min"),
)
# get_player_box_logs' columns, in its SELECT order.
_LOG_PLAYER_COLS = (
    "min", "pts", "reb", "ast", "stl", "blk", "tov", "fg3m", "fg3a",
    "fgm", "fga", "ftm", "fta", "plus_minus", "oreb", "dreb", "pf",
)
_LOG_CONTEXT_COLS = ("team_pts", "t_fga", "t_fta", "t_tov", "t_min", "opp_pts")
# get_player_game_log's columns, in its SELECT order: (output name, source column).
_GAME_LOG_COLS = (
    ("player_name", "player_name"), ("game_date", "game_date"), ("matchup", "matchup"), ("p_min", "min"),
    ("fgm", "fgm"), ("fga", "fga"), ("ftm", "ftm"), ("fta", "fta"), ("fg3m", "fg3m"), ("fg3a", "fg3a"),
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"),
    ("p_fga", "fga"), ("p_fta", "fta"), ("p_tov", "tov"),
    ("t_fga", "t_fga"), ("t_fta", "t_fta"), ("t_tov", "t_tov"), ("t_min", "t_min"),
)
# get_usage_components' columns, in its SELECT order: (output name, source column).
_USAGE_COLS = (
    ("player_id", "player_id"), ("player_name", "player_name"), ("game_id", "game_id"),
    ("game_date", "game_date"), ("p_min", "min"), ("p_fga", "fga"), ("p_fta", "fta"), ("p_tov", "tov"),
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"), ("fg3m", "fg3m"),
    ("t_fga", "t_fga"), ("t_fta", "t_fta"), ("t_tov", "t_tov"), ("t_min", "t_min"),
)

# After a failed read, the callers use the per-player SQL for this long before
# the store is tried again, rather than every request retrying a season load.
RETRY_AFTER_FAILURE_S = 60.0


def _conform(df: Optional[pl.DataFrame], schema: dict[str, pl.DataType]) -> pl.DataFrame:
    """The loader's frame with the store's dtypes; an empty read has no columns at all."""
    if df is None or df.is_empty():
        return pl.DataFrame(schema=schema)
    return df.select([pl.col(c).cast(t) for c, t in schema.items()])


def _compact(players: pl.DataFrame) -> pl.DataFrame:
    """Stat columns holding only whole numbers that fit go to Int16: a quarter of
    the memory, and exact both ways (``_as_floats`` turns them back into the
    very same floats). A column with any fraction, NaN or -0.0 stays Float64."""
    casts = []
    for c in _FLOAT_PLAYER_COLS:
        values = players[c].to_numpy()
        if (values.size and np.isfinite(values).all() and (values == np.round(values)).all()
                and values.min() >= -32768 and values.max() <= 32767
                and not ((values == 0) & np.signbit(values)).any()):
            casts.append(pl.col(c).cast(pl.Int16))
    return players.with_columns(casts) if casts else players


def _as_floats(rows: pl.DataFrame) -> pl.DataFrame:
    """A slice of the store with every stat column back to Float64, as the DB returns them."""
    return rows.with_columns(pl.col(_FLOAT_PLAYER_COLS).cast(pl.Float64))


def _naive_sum(values: list[float]) -> float:
    """Left-to-right float addition, as Postgres's SUM(float8) (float8pl) does.
    Not ``sum()``: since Python 3.12 that compensates rounding error, so it can
    differ from the database in the last bit when values are fractional."""
    total = 0.0
    for v in values:
        total += v
    return total


class SeasonBoxStore:
    """The season's rows: players sorted by (player_id, game_id), the order of
    fs_player_games' primary key, with each player's span indexed; and per
    (team_id, game_id) the team-side columns the game log joins in."""

    def __init__(self, season: str, players: pl.DataFrame, teams: pl.DataFrame,
                 generation: int, synced_at: Optional[float] = None):
        self.season = season
        self.players = _compact(_conform(players, PLAYER_SCHEMA).sort(["player_id", "game_id"]))
        self.teams = _conform(teams, TEAM_SCHEMA)
        self.generation = generation
        self.synced_at = time.monotonic() if synced_at is None else synced_at
        self.max_date: Optional[date] = self.players["game_date"].max() if self.players.height else None
        self._index = self._build_index()
        self._context = self._build_context()

    # -- building ---------------------------------------------------------

    def _build_index(self) -> dict[int, tuple[int, int]]:
        """player_id -> (offset, length) of his rows in the sorted frame."""
        if self.players.is_empty():
            return {}
        spans = (self.players.select("player_id").with_row_index("_i")
                 .group_by("player_id", maintain_order=True)
                 .agg(pl.col("_i").first().alias("offset"), pl.len().alias("length")))
        return {int(p): (int(o), int(n)) for p, o, n in spans.iter_rows()}

    def _build_context(self) -> pl.DataFrame:
        """get_player_box_logs' three joins, per (team_id, game_id) of a player row:
        the team's own fs_team_games row (t), the team's minutes summed over all
        its players' rows of the game (tm), and the other team's points (opp).
        ``_has_team`` says whether that team row exists: get_player_game_log
        joins it with an inner join."""
        keys = self.players.select("team_id", "game_id").unique(maintain_order=True)
        if keys.is_empty():
            return pl.DataFrame(schema={"team_id": pl.Int64, "game_id": pl.String,
                                        **{c: pl.Float64 for c in _LOG_CONTEXT_COLS},
                                        "_has_team": pl.Boolean})
        own = self.teams.select(
            "team_id", "game_id",
            pl.col("pts").alias("team_pts"), pl.col("fga").alias("t_fga"),
            pl.col("fta").alias("t_fta"), pl.col("tov").alias("t_tov"),
            pl.lit(True).alias("_has_team"),
        ).unique(["team_id", "game_id"], keep="first", maintain_order=True)
        team_min = self.players.group_by("team_id", "game_id").agg(
            pl.col("min").cast(pl.Float64).sum().alias("t_min"))
        opp = (
            keys.join(self.teams.select("game_id", pl.col("team_id").alias("_opp_team"),
                                        pl.col("pts").alias("opp_pts")), on="game_id", how="inner")
            .filter(pl.col("_opp_team") != pl.col("team_id"))
            .group_by("team_id", "game_id", maintain_order=True).agg(pl.col("opp_pts").first())
        )
        return (keys.join(own, on=["team_id", "game_id"], how="left")
                .join(team_min, on=["team_id", "game_id"], how="left")
                .join(opp, on=["team_id", "game_id"], how="left")
                .select("team_id", "game_id", *_LOG_CONTEXT_COLS,
                        pl.col("_has_team").fill_null(False)))

    def merged(self, since: date, players: pl.DataFrame, teams: pl.DataFrame, generation: int) -> "SeasonBoxStore":
        """This store with every night from ``since`` on replaced by the rows just read."""
        players = pl.concat([_as_floats(self.players.filter(pl.col("game_date") < since)),
                             _conform(players, PLAYER_SCHEMA)])
        teams = pl.concat([self.teams.filter(pl.col("game_date") < since), _conform(teams, TEAM_SCHEMA)])
        return SeasonBoxStore(self.season, players, teams, generation)

    def estimated_bytes(self) -> int:
        return int(self.players.estimated_size() + self.teams.estimated_size() + self._context.estimated_size())

    # -- reading ----------------------------------------------------------

    def _rows(self, player_id: int) -> Optional[pl.DataFrame]:
        span = self._index.get(int(player_id))
        if span is None:
            return None
        return _as_floats(self.players.slice(*span))

    def aggregate(self, player_id: int, start: date, end: date
                  ) -> tuple[Optional[dict], Optional[date], Optional[date]]:
        """DBService.aggregate_single_player_games from memory: (row | None, actual_start, actual_end)."""
        rows = self._rows(player_id)
        if rows is None:
            return None, None, None
        rows = rows.filter(pl.col("game_date").is_between(start, end, closed="both") & (pl.col("min") > 0))
        if rows.is_empty():
            return None, None, None
        sums = {key: _naive_sum(rows[col].to_list()) for key, col in _AGG_SUMS}
        dates = rows["game_date"]
        # array_agg(player_name ORDER BY game_date DESC)[1]: the latest game's name.
        name = rows["player_name"][int(dates.arg_max())]
        row = {
            "player_id": int(player_id),
            "player_name": name,
            "gp": rows.height,
            **{key: sums[key] for key in ("pts", "reb", "ast", "stl", "blk", "fgm", "fga", "ftm", "fta",
                                          "three_pm", "min")},
            # COALESCE(SUM(makes) / NULLIF(SUM(attempts), 0), 0.0)
            "fg_pct": sums["fgm"] / sums["fga"] if sums["fga"] != 0 else 0.0,
            "ft_pct": sums["ftm"] / sums["fta"] if sums["fta"] != 0 else 0.0,
        }
        return row, dates.min(), dates.max()

    def box_logs(self, player_id: int) -> list[dict]:
        """DBService.get_player_box_logs from memory: every game of the season,
        newest first, with both teams' scores."""
        rows = self._rows(player_id)
        if rows is None:
            return []
        rows = (rows.join(self._context, on=["team_id", "game_id"], how="left")
                .sort(["game_date", "game_id"], descending=[True, True]))
        season = self.season
        out = []
        for r in rows.iter_rows(named=True):
            line = {"game_id": r["game_id"], "season": season, "game_date": r["game_date"], "matchup": r["matchup"]}
            line.update({c: r[c] for c in _LOG_PLAYER_COLS})
            line.update({c: r[c] for c in _LOG_CONTEXT_COLS})
            out.append(line)
        return out

    def game_log(self, player_id: int, start: date, end: date) -> pl.DataFrame:
        """DBService.get_player_game_log from memory: the games from ``start``
        to ``end`` he played minutes in, oldest first, each with its team's
        fs_team_games columns (a game without that row is left out, as the
        SQL's inner join does) and the team's minutes summed over all its
        players' rows of the game. Built the way the SQL's result is
        (records_frame), so the frame is the same, dtypes included."""
        rows = self._rows(player_id)
        if rows is None:
            return pl.DataFrame()
        rows = (rows.filter(pl.col("game_date").is_between(start, end, closed="both") & (pl.col("min") > 0))
                .join(self._context, on=["team_id", "game_id"], how="inner")
                .filter(pl.col("_has_team"))
                .sort(["game_date", "game_id"]))
        records = [{out: r[src] for out, src in _GAME_LOG_COLS} for r in rows.iter_rows(named=True)]
        return records_frame(records)

    def usage_components(self, start: date, end: date) -> pl.DataFrame:
        """DBService.get_usage_components from memory: every player's games from
        ``start`` to ``end`` with minutes, each with its team's fs_team_games
        FGA/FTA/TOV (a game without that row is left out, as the SQL's inner
        join does) and the team's minutes summed over all its players' rows of
        the game. The same rows game_log gives one player, for the whole league,
        in primary-key order (the SQL's order is unspecified; callers average)."""
        if self.players.is_empty():
            return pl.DataFrame()
        rows = (self.players
                .filter(pl.col("game_date").is_between(start, end, closed="both") & (pl.col("min") > 0))
                .join(self._context, on=["team_id", "game_id"], how="inner")
                .filter(pl.col("_has_team")))
        if rows.is_empty():
            return pl.DataFrame()
        return _as_floats(rows).select([pl.col(src).alias(out) for out, src in _USAGE_COLS])

    def nba_teams(self, player_id: int) -> list[tuple[date, int]]:
        """[(game_date, team_id)] of his box-score rows, oldest first: which NBA
        team he was on, night by night."""
        span = self._index.get(int(player_id))
        if span is None:
            return []
        return self.players.slice(*span).select("game_date", "team_id").sort("game_date").rows()

    def team_minutes(self, team_id: int, dates: list[date]) -> list[dict]:
        """DBService.fetch_team_player_b2b_minutes from memory: every row of the
        team on those dates, DNPs (0 minutes) included. Unordered, like the SQL."""
        if not dates or self.players.is_empty():
            return []
        rows = self.players.filter((pl.col("team_id") == int(team_id)) & pl.col("game_date").is_in(list(dates)))
        return [
            {"player_id": r["player_id"], "game_date": r["game_date"], "player_name": r["player_name"],
             "min": None if r["min"] is None else float(r["min"])}
            for r in rows.select("player_id", "game_date", "player_name", "min").iter_rows(named=True)
        ]

    def appearances(self) -> list[dict]:
        """Every row of the season, DNPs included, oldest first: what the roster
        stints rebuild reads (RosterStintsService._appearances)."""
        return (self.players
                .select("player_id", "player_name", "team_id", "game_date", pl.col("position").cast(pl.String))
                .sort("game_date", maintain_order=True)
                .to_dicts())

    def team_season(self, team_id: int, stat_cols: list[str]) -> tuple[list[dict], list[dict]]:
        """The With / Without page's two reads (with_without_service._query)
        from memory: the team's games with both scores, and every line its
        players have, both oldest first. A game missing either fs_team_games row
        is not listed, as the SQL's inner join does; a line whose own team row
        is missing has None for it. The matchup comes from the team's player
        lines: the store keeps no team matchup."""
        rows = self.players.filter(pl.col("team_id") == int(team_id))
        matchups = dict(rows.select("game_id", "matchup").iter_rows())
        opponents = self.teams.select("game_id", pl.col("team_id").alias("opp_id"), pl.col("pts").alias("opp_pts"))
        games = (self.teams.filter(pl.col("team_id") == int(team_id))
                 .join(opponents, on="game_id", how="inner")
                 .filter(pl.col("opp_id") != pl.col("team_id"))
                 .sort(["game_date", "game_id"])
                 .select("game_id", "game_date", "pts", "opp_pts", "opp_id"))
        lines = (_as_floats(rows)
                 .join(self._context, on=["team_id", "game_id"], how="left")
                 .sort(["game_date", "game_id", "player_id"])
                 .select("player_id", "player_name", "position", "game_id", *stat_cols, "t_fga", "t_fta", "t_tov"))
        return ([{**g, "matchup": matchups.get(g["game_id"])} for g in games.iter_rows(named=True)],
                lines.rows(named=True))


# -- the process-wide store --------------------------------------------------

_store: Optional[SeasonBoxStore] = None
_failed_at: Optional[float] = None
_lock: Optional[asyncio.Lock] = None


def current_season() -> str:
    from app.services.player_service import espn_season_string
    return espn_season_string(settings.season_id)


def _is_current(store: Optional[SeasonBoxStore], season: str) -> bool:
    return (store is not None and store.season == season
            and data_generation.is_fresh((store.generation,), (data_generation.BOX_SCORES,), store.synced_at))


def in_memory(season: str) -> bool:
    """Whether get_store would answer for ``season`` without reading the database."""
    return _is_current(_store, season)


def clear() -> None:
    """Forget the store (tests; a season change)."""
    global _store, _failed_at, _lock
    _store = None
    _failed_at = None
    _lock = None


async def get_store(season: str, db: Optional[DBService] = None) -> Optional[SeasonBoxStore]:
    """The current season's store, read or brought up to date first when box
    scores were written since (or it is past data_generation.MAX_AGE_S). None
    when ``season`` is not the current one or the read failed: callers then use
    the per-player SQL."""
    global _lock
    if season != current_season():
        return None
    store = _store
    if _is_current(store, season):
        return store
    if _failed_at is not None and time.monotonic() - _failed_at < RETRY_AFTER_FAILURE_S:
        return None
    if _lock is None:
        _lock = asyncio.Lock()
    async with _lock:
        store = _store
        if _is_current(store, season):
            return store
        return await _sync(season, db or DBService())


async def _sync(season: str, db: DBService) -> Optional[SeasonBoxStore]:
    global _store, _failed_at
    # Read before the rows: a write landing mid-read leaves the store one
    # generation behind, so the next use reads that night again.
    generation = data_generation.current(data_generation.BOX_SCORES)[0]
    old = _store if _store is not None and _store.season == season else None
    since: Optional[date] = None
    if old is not None and old.max_date is not None:
        written = data_generation.dates_written_since(data_generation.BOX_SCORES, old.generation)
        if written is not None:
            # The nights written since, and any newer than the store holds
            # (a night recorded by another process, e.g. a manual nightly run).
            since = min([old.max_date + timedelta(days=1), *written])
    started = time.perf_counter()
    store = None
    try:
        loaded = await db.load_season_box_rows(season, since)
        if loaded is not None:
            players, teams = loaded
            store = (old.merged(since, players, teams, generation) if since is not None and old is not None
                     else SeasonBoxStore(season, players, teams, generation))
    except Exception as e:
        # load_season_box_rows logs and returns None on a database error; anything
        # else (reading or building) must not fail the page either, now that the
        # players list reads through here: the callers use the SQL instead.
        logger.warning(f"Box-score store: building {season} raised {type(e).__name__}: {e}")
    if store is None:
        _failed_at = time.monotonic()
        logger.warning(f"Box-score store: reading {season} failed; per-player SQL for {RETRY_AFTER_FAILURE_S:.0f}s")
        return None
    _store, _failed_at = store, None
    what = f"nights from {since}" if since is not None else "full season"
    logger.info(
        f"Box-score store {season}: read {len(players)} player rows ({what}) in "
        f"{time.perf_counter() - started:.2f}s; holds {store.players.height} rows, "
        f"{store.estimated_bytes() / 1e6:.1f} MB"
    )
    if since is None:
        log_memory(f"box-score store loaded ({store.players.height} rows)", logger)
    return store


def refresh_in_background() -> None:
    """Bring the store up to date right after box scores were written, while
    the database is awake anyway, so the next page view does not wake it.
    Loads it in full when nothing has asked for it yet. Without a running
    event loop (a command-line run) it does nothing: the first read loads it."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return

    async def run() -> None:
        try:
            await get_store(current_season())
        except Exception as e:
            logger.warning(f"Box-score store refresh failed: {type(e).__name__}: {e}")

    background_tasks.spawn(run(), name="player-box-store-refresh")


async def aggregate_player(
    player_id: int, start: date, end: date, season: str, db: DBService,
) -> tuple[Optional[dict], Optional[date], Optional[date]]:
    """aggregate_single_player_games, from the store when it can be."""
    store = await get_store(season, db)
    if store is not None:
        return store.aggregate(player_id, start, end)
    return await db.aggregate_single_player_games(player_id, start, end, season)


async def player_box_logs(player_id: int, season: str, db: DBService) -> list[dict]:
    """get_player_box_logs, from the store when it can be."""
    store = await get_store(season, db)
    if store is not None:
        return store.box_logs(player_id)
    return await db.get_player_box_logs(player_id, season)


async def player_game_log(player_id: int, season: str, start: date, end: date, db: DBService) -> pl.DataFrame:
    """get_player_game_log, from the store when it can be."""
    store = await get_store(season, db)
    if store is not None:
        return store.game_log(player_id, start, end)
    return await db.get_player_game_log(player_id, season, start, end)


async def usage_components(season: str, start: date, end: date, db: DBService) -> pl.DataFrame:
    """get_usage_components, from the store when it can be. The players list
    reads this on every rebuild (each time ESPN's player data is refreshed, about
    every 15 minutes while someone browses), so from the database each rebuild
    after a quiet stretch woke the compute although no box score had changed."""
    store = await get_store(season, db)
    if store is not None:
        return store.usage_components(start, end)
    return await db.get_usage_components(season, start, end)


async def team_b2b_minutes(team_id: int, season: str, dates: list[date], db: DBService) -> list[dict]:
    """fetch_team_player_b2b_minutes, from the store when it can be."""
    if not dates:
        return []
    store = await get_store(season, db)
    if store is not None:
        return store.team_minutes(team_id, dates)
    return await db.fetch_team_player_b2b_minutes(team_id, season, dates)
