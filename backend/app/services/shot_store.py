"""Reads and writes of the ESPN shot tables (migrations/create_espn_shot_tables.sql).

Every method degrades instead of raising: with the tables missing (migration not
applied yet), a read-only connection or a database error, writes return False /
None and reads return None, and the caller carries on without shots. A missing
table is logged once per process, naming the migration to apply.

The two summary tables are rebuilt with INSERT ... SELECT inside the database,
so shot rows never leave Neon (data sent out stays near zero).
"""
from __future__ import annotations

import logging
from datetime import date
from typing import Optional

import asyncpg
import polars as pl

from app.services.db_service import DBService
from app.utils.frames import records_frame
from model_stats_inference.espn.shots import SHOT_COLUMNS

logger = logging.getLogger(__name__)

MIGRATION = "migrations/create_espn_shot_tables.sql"
_missing_logged = False

# Expected eFG% model, as validated (plan section 1): the league's make rate in
# the shot's area, then in its (area, points, distance band) cell shrunk toward
# the area rate with K pseudo-shots, the player's own shots left out of both.
XEFG_SHRINK_K = 30

# Distance bands inside an area: every foot up to 4 ft, 3-ft bands for longer
# twos, 2-ft bands for threes (capped at 30 ft).
_BAND = (
    "CASE WHEN points = 2 AND distance <= 4 THEN distance "
    "WHEN points = 2 THEN 4 + distance / 3 "
    "ELSE LEAST(distance, 30) / 2 END"
)

_REBUILD_LEAGUE = """
DELETE FROM shot_league_cells WHERE season = ANY($1::text[]);
"""
_INSERT_LEAGUE = """
INSERT INTO shot_league_cells (season, zone, points, distance, type_group, fga, fgm)
SELECT season, zone, points, distance, type_group, COUNT(*), COUNT(*) FILTER (WHERE made)
FROM fs_player_shots
WHERE season = ANY($1::text[])
GROUP BY season, zone, points, distance, type_group
"""
_INSERT_QUALITY = f"""
WITH s AS (
    SELECT season, espn_player_id AS pid, zone, points, {_BAND} AS band, made
    FROM fs_player_shots
    WHERE season = ANY($1::text[])
),
own_cell AS (
    SELECT pid, zone, points, band, COUNT(*)::float8 AS a, COUNT(*) FILTER (WHERE made)::float8 AS m
    FROM s GROUP BY pid, zone, points, band
),
own_zone AS (SELECT pid, zone, SUM(a) AS a, SUM(m) AS m FROM own_cell GROUP BY pid, zone),
lg_cell AS (SELECT zone, points, band, SUM(a) AS a, SUM(m) AS m FROM own_cell GROUP BY zone, points, band),
lg_zone AS (SELECT zone, SUM(a) AS a, SUM(m) AS m FROM own_zone GROUP BY zone),
zone_rate AS (
    SELECT oz.pid, oz.zone,
           CASE WHEN lz.a - oz.a > 0 THEN (lz.m - oz.m) / (lz.a - oz.a) ELSE 0.5 END AS p1
    FROM own_zone oz JOIN lg_zone lz USING (zone)
),
cell_rate AS (
    SELECT oc.pid, oc.zone, oc.points, oc.band,
           ((lc.m - oc.m) + $2 * zr.p1) / ((lc.a - oc.a) + $2) AS p
    FROM own_cell oc
    JOIN lg_cell lc USING (zone, points, band)
    JOIN zone_rate zr USING (pid, zone)
),
season_cell AS (
    SELECT season, pid, zone, points, band, COUNT(*)::float8 AS a, COUNT(*) FILTER (WHERE made)::float8 AS m
    FROM s GROUP BY season, pid, zone, points, band
)
INSERT INTO player_shot_quality (season, espn_player_id, fga, fgm, fg3a, fg3m, xefg, xefg_var, updated_at)
SELECT sc.season, sc.pid,
       SUM(sc.a)::int, SUM(sc.m)::int,
       COALESCE(SUM(sc.a) FILTER (WHERE sc.points = 3), 0)::int,
       COALESCE(SUM(sc.m) FILTER (WHERE sc.points = 3), 0)::int,
       SUM(sc.a * cr.p * CASE WHEN sc.points = 3 THEN 1.5 ELSE 1 END) / SUM(sc.a) * 100,
       SUM(sc.a * cr.p * (1 - cr.p) * CASE WHEN sc.points = 3 THEN 2.25 ELSE 1 END) / (SUM(sc.a) * SUM(sc.a)) * 10000,
       NOW()
FROM season_cell sc
JOIN cell_rate cr USING (pid, zone, points, band)
GROUP BY sc.season, sc.pid
"""


def _note_missing(e: Exception) -> None:
    global _missing_logged
    if not _missing_logged:
        logger.warning(f"Shot tables are missing ({e}); apply {MIGRATION} to turn on the shot layer")
        _missing_logged = True


class ShotStore:
    def __init__(self, db: Optional[DBService] = None):
        self._db = db or DBService()

    async def _pool(self):
        """The DB pool, or None (no database configured, or it can't be reached)."""
        try:
            return await self._db._get_pool()
        except Exception as e:
            logger.error(f"Shot store: no database pool ({type(e).__name__}: {e})")
            return None

    # --- writes (nightly, backfill) -----------------------------------------

    async def upsert_shots(self, rows: list[tuple]) -> bool:
        """Insert or refresh shots (tuples in SHOT_COLUMNS order). A play ESPN
        corrected later (made, coordinates, type) is overwritten."""
        if not rows:
            return True
        pool = await self._pool()
        if pool is None:
            return False
        cols = ", ".join(SHOT_COLUMNS)
        updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in SHOT_COLUMNS if c not in ("game_id", "play_id"))
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "CREATE TEMP TABLE _shots_in (LIKE fs_player_shots) ON COMMIT DROP"
                    )
                    await conn.copy_records_to_table("_shots_in", records=rows, columns=SHOT_COLUMNS)
                    await conn.execute(
                        f"INSERT INTO fs_player_shots ({cols}) "
                        f"SELECT DISTINCT ON (game_id, play_id) {cols} FROM _shots_in ORDER BY game_id, play_id "
                        f"ON CONFLICT (game_id, play_id) DO UPDATE SET {updates}"
                    )
            return True
        except asyncpg.exceptions.UndefinedTableError as e:
            _note_missing(e)
            return False
        except Exception as e:
            logger.error(f"Shots upsert failed ({len(rows)} rows): {type(e).__name__}: {e}")
            return False

    async def rebuild_summaries(self, seasons: list[str]) -> bool:
        """Rebuild shot_league_cells and player_shot_quality for `seasons`
        (this season and last: the expected-eFG rates pool both) in one
        transaction, entirely inside the database."""
        pool = await self._pool()
        if pool is None:
            return False
        try:
            async with pool.acquire() as conn:
                async with conn.transaction():
                    await conn.execute(_REBUILD_LEAGUE, seasons)
                    await conn.execute(_INSERT_LEAGUE, seasons)
                    await conn.execute("DELETE FROM player_shot_quality WHERE season = ANY($1::text[])", seasons)
                    await conn.execute(_INSERT_QUALITY, seasons, float(XEFG_SHRINK_K))
            return True
        except asyncpg.exceptions.UndefinedTableError as e:
            _note_missing(e)
            return False
        except Exception as e:
            logger.error(f"Shot summaries rebuild failed for {seasons}: {type(e).__name__}: {e}")
            return False

    # --- reads (card, board) --------------------------------------------------

    async def _fetch(self, sql: str, *args) -> Optional[list]:
        pool = await self._pool()
        if pool is None:
            return None
        try:
            async with pool.acquire() as conn:
                return await conn.fetch(sql, *args)
        except asyncpg.exceptions.UndefinedTableError as e:
            _note_missing(e)
            return None
        except Exception as e:
            logger.error(f"Shot read failed: {type(e).__name__}: {e}")
            return None

    async def player_counts(self, player_id: int, seasons: list[str]) -> Optional[pl.DataFrame]:
        """One player's attempts and makes per season, area and shot type."""
        rows = await self._fetch(
            """
            SELECT season, zone, type_group, COUNT(*)::int AS fga, COUNT(*) FILTER (WHERE made)::int AS fgm
            FROM fs_player_shots
            WHERE espn_player_id = $1 AND season = ANY($2::text[])
            GROUP BY season, zone, type_group
            """,
            player_id, seasons,
        )
        return None if rows is None else records_frame(rows)

    async def player_points(self, player_id: int, season: str) -> Optional[list[tuple[int, int, int, int]]]:
        """One player's shots of the season as (x, y, made, three) for the chart."""
        rows = await self._fetch(
            "SELECT x, y, made, points FROM fs_player_shots WHERE espn_player_id = $1 AND season = $2 "
            "ORDER BY game_date, game_id, play_id",
            player_id, season,
        )
        return None if rows is None else [
            (int(r["x"]), int(r["y"]), int(bool(r["made"])), int(r["points"] == 3)) for r in rows
        ]

    async def league_counts(self, season: str) -> Optional[pl.DataFrame]:
        """League attempts and makes per area and shot type for the season."""
        rows = await self._fetch(
            """
            SELECT zone, type_group, SUM(fga)::int AS fga, SUM(fgm)::int AS fgm
            FROM shot_league_cells WHERE season = $1
            GROUP BY zone, type_group
            """,
            season,
        )
        return None if rows is None else records_frame(rows)

    async def quality(self, seasons: list[str]) -> Optional[pl.DataFrame]:
        """player_shot_quality rows for `seasons` (the board reads ~1,000 rows)."""
        rows = await self._fetch(
            "SELECT season, espn_player_id, fga, fgm, fg3a, fg3m, xefg, xefg_var "
            "FROM player_shot_quality WHERE season = ANY($1::text[])",
            seasons,
        )
        return None if rows is None else records_frame(rows)

    async def shots_on(self, game_date: date) -> Optional[int]:
        """How many shots are stored for a night (the backfill skips nights it has)."""
        rows = await self._fetch("SELECT COUNT(*)::int AS n FROM fs_player_shots WHERE game_date = $1", game_date)
        return None if rows is None else int(rows[0]["n"])
