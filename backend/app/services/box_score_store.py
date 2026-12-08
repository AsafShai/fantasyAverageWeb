"""This season's box scores, in memory.

The player profile opens with the player's windowed totals and game log. Both
were a query per request, so every player someone opened could wake the
scale-to-zero database (at least five billed minutes). The rows only change
when the nightly job records a night or its correction sweep rewrites one, so
the season's rows (~27k player lines at season end, a few MB) are read once,
on first use, and the reads are answered from memory:

  * ``player_totals``     <- DBService.aggregate_single_player_games
  * ``player_box_logs``   <- DBService.get_player_box_logs
  * ``aggregate_players`` <- DBService.aggregate_player_games
  * ``latest_game_date``  <- DBService.get_latest_game_date
  * ``shooting_by_player``, ``usage_components``, ``player_game_log`` and
    ``games_since`` <- the trends' DBService reads of the same names (for this
    season)

Each returns what its SQL returns: the same keys, types and values. The sums
match exactly because box scores are whole numbers (final ESPN lines carry
whole minutes): a float sum of whole numbers is exact in any order. The
percentages are the same SUM(makes) / SUM(attempts) with 0.0 for no attempts.

Freshness: DBService's box-score writes bump data_generation.BOX_SCORES with
the game dates they wrote. The next read re-reads just those nights; the
nightly job does that right after it writes, while the database is awake
(refresh_after_write). The whole season is read again at most once a day as a
safety net, preferably after the nightly. Callers fall back to the SQL when
the store has nothing (no database, or a failed read).
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import date
from typing import Any, Optional

import polars as pl

from app.config import settings
from app.services import data_generation
from app.utils.memory import log_memory

logger = logging.getLogger(__name__)

# The whole season is read again when the last full read is older than this.
FULL_RELOAD_S = data_generation.SAFETY_TTL_S
# ...or, right after a write (the database is awake), older than this.
EAGER_FULL_RELOAD_S = 20 * 60 * 60
# After a failed read, callers use the SQL path for this long before the
# store tries again.
RETRY_AFTER_FAILURE_S = 60.0

_FLOAT_COLUMNS = (
    "min", "pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk",
    "tov", "fgm", "fga", "ftm", "fta", "pf", "plus_minus",
)
PLAYER_SCHEMA: dict[str, Any] = {
    "player_id": pl.Int64, "game_id": pl.String, "game_date": pl.Date,
    "player_name": pl.String, "team_id": pl.Int64, "matchup": pl.String,
    **{c: pl.Float64 for c in _FLOAT_COLUMNS},
}
TEAM_SCHEMA: dict[str, Any] = {
    "team_id": pl.Int64, "game_id": pl.String, "game_date": pl.Date,
    "pts": pl.Float64, "fga": pl.Float64, "fta": pl.Float64, "tov": pl.Float64,
}

# aggregate_single_player_games: summed columns, output key -> stored column.
_SINGLE_SUMS = (
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"),
    ("fgm", "fgm"), ("fga", "fga"), ("ftm", "ftm"), ("fta", "fta"),
    ("three_pm", "fg3m"), ("min", "min"),
)
# aggregate_player_games: the same, plus the extra counting stats, in its column order.
_LEAGUE_SUMS = (
    ("pts", "pts"), ("reb", "reb"), ("ast", "ast"), ("stl", "stl"), ("blk", "blk"),
    ("fgm", "fgm"), ("fga", "fga"), ("ftm", "ftm"), ("fta", "fta"),
    ("three_pm", "fg3m"), ("fg3a", "fg3a"), ("tov", "tov"), ("oreb", "oreb"),
    ("dreb", "dreb"), ("pf", "pf"), ("min", "min"),
)
# get_player_box_logs: the player's own columns, in its column order.
_LOG_COLUMNS = (
    "game_id", "season", "game_date", "matchup", "min", "pts", "reb", "ast", "stl",
    "blk", "tov", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "plus_minus", "oreb",
    "dreb", "pf",
)


def current_season() -> str:
    """The season the store holds (player_service.espn_season_string, not
    imported: player_service imports this module)."""
    season_id = settings.season_id
    return f"{season_id - 1}-{str(season_id)[-2:]}"


def _conform(frame: pl.DataFrame, schema: dict[str, Any]) -> pl.DataFrame:
    if frame is None or frame.is_empty():
        return pl.DataFrame(schema=schema)
    return frame.select([pl.col(name).cast(dtype) for name, dtype in schema.items()])


def _ratio(makes: float, attempts: float) -> float:
    """COALESCE(SUM(makes) / NULLIF(SUM(attempts), 0), 0.0)."""
    return makes / attempts if attempts != 0 else 0.0


def _sum(values: list[float]) -> float:
    """Left to right, as Postgres adds float8 (exact for whole numbers anyway)."""
    total = 0.0
    for value in values:
        total += value
    return total


class SeasonBoxScores:
    """One season's rows; read-only once built (a refresh builds a new one)."""

    def __init__(self, season: str, players: pl.DataFrame, teams: pl.DataFrame):
        self.season = season
        self.players = _conform(players, PLAYER_SCHEMA).sort(["game_date", "game_id", "player_id"])
        self.teams = _conform(teams, TEAM_SCHEMA).sort(["game_date", "game_id", "team_id"])

    def size_bytes(self) -> int:
        return int(self.players.estimated_size() + self.teams.estimated_size())

    def latest_game_date(self) -> Optional[date]:
        """SELECT MAX(game_date) ... WHERE season = $1 AND min > 0"""
        return self.players.filter(pl.col("min") > 0)["game_date"].max()

    def _window(self, start: date, end: date) -> pl.DataFrame:
        """The games played (min > 0) in [start, end]. Filtered per call, not
        kept: a second copy of the season would double the store."""
        return self.players.filter(
            (pl.col("min") > 0) & pl.col("game_date").is_between(start, end, closed="both")
        )

    def player_totals(
        self, player_id: int, start: date, end: date,
    ) -> tuple[Optional[dict], Optional[date], Optional[date]]:
        """aggregate_single_player_games: (row | None, actual_start, actual_end)."""
        rows = self._window(start, end).filter(pl.col("player_id") == int(player_id))
        if rows.is_empty():
            return None, None, None
        sums = {key: _sum(rows[col].to_list()) for key, col in _SINGLE_SUMS}
        data = {
            "player_id": int(rows["player_id"][0]),
            # (array_agg(player_name ORDER BY game_date DESC))[1]
            "player_name": rows["player_name"][-1],
            "gp": rows.height,
            **{key: sums[key] for key, _ in _SINGLE_SUMS},
            "fg_pct": _ratio(sums["fgm"], sums["fga"]),
            "ft_pct": _ratio(sums["ftm"], sums["fta"]),
        }
        return data, rows["game_date"].min(), rows["game_date"].max()

    def aggregate_players(
        self, start: date, end: date,
    ) -> tuple[pl.DataFrame, Optional[date], Optional[date]]:
        """aggregate_player_games: per-player totals over [start, end], same
        columns and dtypes as the frame dicts_frame builds from the SQL rows,
        ordered by player_id (the SQL's hash aggregate has no order)."""
        rows = self._window(start, end)
        if rows.is_empty():
            return pl.DataFrame(), None, None
        sums = [pl.col(col).sum().alias(key) for key, col in _LEAGUE_SUMS]
        agg = (
            rows.sort(["player_id", "game_date", "player_name"])
            .group_by("player_id", maintain_order=True)
            .agg(
                # (MAX(ARRAY[game_date::text, player_name]))[2]: the latest game's name
                pl.col("player_name").last().alias("player_name"),
                pl.len().cast(pl.Int64).alias("gp"),
                *sums,
            )
            .with_columns(
                pl.when(pl.col("fga") != 0).then(pl.col("fgm") / pl.col("fga")).otherwise(0.0).alias("fg_pct"),
                pl.when(pl.col("fta") != 0).then(pl.col("ftm") / pl.col("fta")).otherwise(0.0).alias("ft_pct"),
            )
        )
        return agg, rows["game_date"].min(), rows["game_date"].max()

    def shooting_by_player(self, start: date, end: date) -> pl.DataFrame:
        """aggregate_shooting_by_player([season], start, end): per-player
        makes, attempts and percentages over the games played in [start, end],
        same columns and dtypes as records_frame builds from the SQL rows,
        ordered by player_id (the SQL's GROUP BY has no order)."""
        rows = self._window(start, end)
        if rows.is_empty():
            return pl.DataFrame()
        pct = lambda makes, attempts, name: (  # noqa: E731
            pl.when(pl.col(attempts) != 0).then(pl.col(makes) / pl.col(attempts)).otherwise(0.0).alias(name))
        return (
            rows.sort(["player_id", "game_date", "player_name"])
            .group_by("player_id", maintain_order=True)
            .agg(
                # (array_agg(player_name ORDER BY game_date DESC))[1]
                pl.col("player_name").last(),
                pl.len().cast(pl.Int64).alias("gp"),
                *(pl.col(c).sum() for c in ("fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "min")),
            )
            .with_columns(pct("fgm", "fga", "fg_pct"), pct("ftm", "fta", "ft_pct"), pct("fg3m", "fg3a", "fg3_pct"))
            .select("player_id", "player_name", "gp", "fgm", "fga", "fg_pct", "ftm", "fta", "ft_pct",
                    "fg3m", "fg3a", "fg3_pct", "min")
        )

    def _with_team_side(self, rows: pl.DataFrame, start: date, end: date) -> pl.DataFrame:
        """``rows`` (played games) joined to their team's FGA / FTA / TOV and the
        team's minutes summed over every line of that game in [start, end].
        Inner joins, like the SQL: a game without its team row drops out."""
        window = self.players.filter(pl.col("game_date").is_between(start, end, closed="both"))
        team_min = window.group_by(["team_id", "game_id"]).agg(pl.col("min").sum().alias("t_min"))
        teams = self.teams.select(
            "team_id", "game_id",
            pl.col("fga").alias("t_fga"), pl.col("fta").alias("t_fta"), pl.col("tov").alias("t_tov"),
        )
        return (
            rows.join(teams, on=["team_id", "game_id"], how="inner")
            .join(team_min, on=["team_id", "game_id"], how="inner")
            .sort(["game_date", "game_id", "player_id"])
        )

    def usage_components(self, start: date, end: date) -> pl.DataFrame:
        """get_usage_components(season, start, end): every line played in
        [start, end] with its team's side, same columns and dtypes, in date
        order (the SQL has no ORDER BY)."""
        rows = self._with_team_side(self._window(start, end), start, end)
        if rows.is_empty():
            return pl.DataFrame()
        return rows.select(
            "player_id", "player_name", "game_id", "game_date",
            pl.col("min").alias("p_min"), pl.col("fga").alias("p_fga"),
            pl.col("fta").alias("p_fta"), pl.col("tov").alias("p_tov"),
            "pts", "reb", "ast", "stl", "blk", "fg3m", "t_fga", "t_fta", "t_tov", "t_min",
        )

    def player_game_log(self, player_id: int, start: date, end: date) -> pl.DataFrame:
        """get_player_game_log(player_id, season, start, end): one player's
        lines played in [start, end] with the team side, oldest first."""
        rows = self._window(start, end).filter(pl.col("player_id") == int(player_id))
        rows = self._with_team_side(rows, start, end)
        if rows.is_empty():
            return pl.DataFrame()
        return rows.select(
            "player_name", "game_date", "matchup", pl.col("min").alias("p_min"),
            "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "pts", "reb", "ast", "stl", "blk",
            pl.col("fga").alias("p_fga"), pl.col("fta").alias("p_fta"), pl.col("tov").alias("p_tov"),
            "t_fga", "t_fta", "t_tov", "t_min",
        )

    def games_since(self, since: date) -> Optional[dict[int, int]]:
        """get_games_since(since): games played per player on or after
        ``since``. That query spans every season, so it is answered here only
        when ``since`` is on or after this season's first game (no other
        season's rows can fall in the range); None otherwise."""
        first = self.players["game_date"].min()
        if first is None or since < first:
            return None
        counts = (
            self.players.filter((pl.col("min") > 0) & (pl.col("game_date") >= since))
            .group_by("player_id").agg(pl.col("game_id").n_unique())
        )
        return {int(player_id): int(games) for player_id, games in counts.iter_rows()}

    def player_box_logs(self, player_id: int) -> list[dict]:
        """get_player_box_logs: every game of the season (DNPs included), newest
        first, with his team's box (LEFT JOIN: None when missing), the team's
        summed minutes and the opponent's points. The team side is worked out
        from just his games' rows, so nothing extra is kept in memory."""
        rows = (
            self.players.filter(pl.col("player_id") == int(player_id))
            .sort(["game_date", "game_id"], descending=True)
        )
        if rows.is_empty():
            return []
        games = rows["game_id"].unique()
        minutes = {
            (team_id, game_id): total
            for team_id, game_id, total in (
                self.players.filter(pl.col("game_id").is_in(games.implode()))
                .group_by(["team_id", "game_id"]).agg(pl.col("min").sum())
                .iter_rows()
            )
        }
        box: dict[tuple[int, str], tuple] = {}
        by_game: dict[str, list[tuple[int, float]]] = {}
        for team_id, game_id, _, pts, fga, fta, tov in self.teams.filter(
                pl.col("game_id").is_in(games.implode())).iter_rows():
            box[(team_id, game_id)] = (pts, fga, fta, tov)
            by_game.setdefault(game_id, []).append((team_id, pts))
        out = []
        for row in rows.iter_rows(named=True):
            row["season"] = self.season
            key = (row["team_id"], row["game_id"])
            team = box.get(key)
            opponent = next((pts for team_id, pts in by_game.get(row["game_id"], ()) if team_id != row["team_id"]), None)
            line = {col: row[col] for col in _LOG_COLUMNS}
            line.update({
                "team_pts": team[0] if team else None,
                "t_fga": team[1] if team else None,
                "t_fta": team[2] if team else None,
                "t_tov": team[3] if team else None,
                "t_min": minutes.get(key),
                "opp_pts": opponent,
            })
            out.append(line)
        return out

    def with_nights(self, dates: frozenset[date], players: pl.DataFrame, teams: pl.DataFrame) -> "SeasonBoxScores":
        """A new snapshot with ``dates``' rows replaced by the ones given."""
        keep = ~pl.col("game_date").is_in(sorted(dates))
        return SeasonBoxScores(
            self.season,
            pl.concat([self.players.filter(keep), _conform(players, PLAYER_SCHEMA)], how="vertical"),
            pl.concat([self.teams.filter(keep), _conform(teams, TEAM_SCHEMA)], how="vertical"),
        )


class BoxScoreStore:
    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self._snapshot: Optional[SeasonBoxScores] = None
        self._generation: Optional[int] = None
        self._full_loaded_at: Optional[float] = None
        self._failed_at: Optional[float] = None
        self._lock: Optional[asyncio.Lock] = None

    def _db(self):
        from app.services.db_service import DBService
        return DBService()

    def _current(self, now: float) -> Optional[SeasonBoxScores]:
        """The snapshot, if nothing was written since it was read and its last
        full read is within FULL_RELOAD_S."""
        if self._snapshot is None or self._full_loaded_at is None:
            return None
        if self._generation != data_generation.current(data_generation.BOX_SCORES)[0]:
            return None
        if now - self._full_loaded_at >= FULL_RELOAD_S:
            return None
        return self._snapshot

    def peek(self, season: str) -> Optional[SeasonBoxScores]:
        """The current snapshot without reading the database, else None."""
        snapshot = self._current(time.monotonic())
        return snapshot if snapshot is not None and snapshot.season == season else None

    async def get(self, season: str) -> Optional[SeasonBoxScores]:
        """The season's snapshot, read or refreshed as needed; None for another
        season, or when the database cannot be read (callers use the SQL)."""
        if season != current_season():
            return None
        snapshot = self._current(time.monotonic())
        if snapshot is not None:
            return snapshot
        if self._failed_at is not None and time.monotonic() - self._failed_at < RETRY_AFTER_FAILURE_S:
            return None
        if self._lock is None:
            self._lock = asyncio.Lock()
        async with self._lock:
            now = time.monotonic()
            snapshot = self._current(now)
            if snapshot is not None:
                return snapshot
            full = self._snapshot is None or self._full_loaded_at is None or now - self._full_loaded_at >= FULL_RELOAD_S
            await self._sync(season, full)
            return self._current(time.monotonic())

    async def refresh_after_write(self) -> None:
        """Bring a loaded store up to date right after a box-score write, while
        the database is awake: the nights written, or the whole season when its
        last full read is older than EAGER_FULL_RELOAD_S. Nothing when the store
        was never loaded (it loads on first use)."""
        if self._snapshot is None:
            return
        if self._lock is None:
            self._lock = asyncio.Lock()
        async with self._lock:
            now = time.monotonic()
            full = self._full_loaded_at is None or now - self._full_loaded_at >= EAGER_FULL_RELOAD_S
            if not full and self._current(now) is not None:
                return
            await self._sync(self._snapshot.season, full)

    async def _sync(self, season: str, full: bool) -> None:
        # Read before the rows: a write that lands during the read bumps it
        # again, so the next get re-reads those nights.
        generation = data_generation.current(data_generation.BOX_SCORES)[0]
        dates = None
        if not full and self._snapshot is not None and self._generation is not None:
            dates = data_generation.dates_written_since(data_generation.BOX_SCORES, self._generation)
        if dates is not None and not dates:
            self._generation = generation
            return
        started = time.perf_counter()
        try:
            result = await self._db().get_season_box_rows(season, None if dates is None else sorted(dates))
        except Exception as e:
            logger.warning(f"Box score store: read failed: {type(e).__name__}: {e}")
            result = None
        if not (isinstance(result, tuple) and len(result) == 2
                and all(isinstance(frame, pl.DataFrame) for frame in result)):
            self._failed_at = time.monotonic()
            return
        players, teams = result
        if dates is None:
            snapshot = SeasonBoxScores(season, players, teams)
            self._full_loaded_at = time.monotonic()
            what = f"season {season}"
        else:
            snapshot = self._snapshot.with_nights(dates, players, teams)
            what = f"{len(dates)} night(s) {', '.join(str(d) for d in sorted(dates)[:5])}"
        self._snapshot = snapshot
        self._generation = generation
        self._failed_at = None
        logger.info(
            f"Box score store: read {what} ({players.height} player / {teams.height} team rows) in "
            f"{(time.perf_counter() - started) * 1000:.0f} ms; holds {snapshot.players.height} player rows, "
            f"{snapshot.size_bytes() / (1024 * 1024):.1f} MB"
        )
        if dates is None:
            log_memory(f"box score store: loaded {season}", logger)


store = BoxScoreStore()


async def snapshot(season: str) -> Optional[SeasonBoxScores]:
    """store.get, never raising: a failure means "use the SQL"."""
    try:
        return await store.get(season)
    except Exception as e:
        logger.warning(f"Box score store unavailable: {type(e).__name__}: {e}")
        return None


async def refresh_after_write() -> None:
    try:
        await store.refresh_after_write()
    except Exception as e:
        logger.warning(f"Box score store refresh after a write failed: {type(e).__name__}: {e}")


async def player_box_logs(player_id: int, season: str, db) -> list[dict]:
    """get_player_box_logs from memory, else from the database."""
    season_rows = await snapshot(season)
    if season_rows is not None:
        return season_rows.player_box_logs(player_id)
    return await db.get_player_box_logs(player_id, season)
