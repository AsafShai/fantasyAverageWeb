"""Fill the ESPN shot tables (migrations/create_espn_shot_tables.sql) for past
games: one download of each game's summary, its field-goal attempts upserted
into fs_player_shots, then shot_league_cells and player_shot_quality rebuilt
inside the database. From then on the model nightly keeps them current.

Run it once after applying the migration, for last season and this season so
far (~1,550 games, ~15 minutes of ESPN calls). Run it from a developer's machine,
against a Neon branch first, then production once that looks right: not on
Render. Safe to run again: games that already have shots are skipped (use
--refresh to download them again), and a shot already stored is overwritten.

Usage (from backend/):
    uv run python scripts/backfill_espn_shots.py --database-url postgresql://...   # a Neon branch
    uv run python scripts/backfill_espn_shots.py --season 2026-27                  # one season
    uv run python scripts/backfill_espn_shots.py --season 2026-27 --month 202612   # a small slice first
    uv run python scripts/backfill_espn_shots.py --dry-run                         # parse only, no DB
    uv run python scripts/backfill_espn_shots.py --rebuild-only                    # re-score what's stored

The summary tables are always rebuilt for the two latest seasons stored, scored
together (as the nightly does), whatever --season or SEASON_ID say.
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import sys
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

logger = logging.getLogger("backfill_espn_shots")


def default_seasons() -> list[str]:
    from app.config import settings
    from app.services.player_service import espn_season_string

    return [espn_season_string(settings.season_id - 1), espn_season_string(settings.season_id)]


def rebuild_seasons(stored: list[str]) -> list[str]:
    """The seasons to rebuild the summary tables for: the two latest stored
    (last season and this one), scored together as the nightly does. Taken
    from the data, not from SEASON_ID, so a stale local .env can't split them."""
    return sorted(set(stored))[-2:]


async def stored_seasons(store) -> list[str]:
    pool = await store._pool()
    if pool is None:
        raise SystemExit("No database: set DATABASE_URL")
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT DISTINCT season FROM fs_player_shots")
    return [r["season"] for r in rows]


async def stored_games(store, season: str) -> set[str]:
    pool = await store._pool()
    if pool is None:
        raise SystemExit("No database: set DATABASE_URL")
    async with pool.acquire() as conn:
        rows = await conn.fetch("SELECT DISTINCT game_id FROM fs_player_shots WHERE season = $1", season)
    return {r["game_id"] for r in rows}


async def main(
    seasons: list[str], dry_run: bool, refresh: bool, months: list[str] | None = None, rebuild_only: bool = False
) -> None:
    from model_stats_inference.espn import client, games, shots

    store = db = None
    if not dry_run:
        from app.services.db_service import DBService
        from app.services.shot_store import ShotStore

        db = DBService()
        store = ShotStore(db)
    try:
        total = Counter()
        for season in [] if rebuild_only else seasons:
            have = set() if dry_run or refresh else await stored_games(store, season)
            today = date.today().strftime("%Y%m")
            for month in games.season_months(season):
                if month > today:
                    break
                if months and month not in months:
                    continue
                sb = await asyncio.to_thread(client.scoreboard, month)
                events = [e for e in sb.get("events", []) if games.is_countable(e) and games.is_final(e)]
                todo = [e for e in events if str(e["id"]) not in have]
                rows: list[dict] = []
                no_plays = 0
                for event in todo:
                    try:
                        summary = await asyncio.to_thread(client.game_summary, str(event["id"]))
                    except client.EspnUnavailableError as e:
                        logger.warning(f"{month}: event {event['id']} unavailable ({e}); run again later")
                        total["unavailable"] += 1
                        continue
                    game_rows = games.game_shots(event, summary)
                    no_plays += not game_rows
                    rows.extend(game_rows)
                if rows and store is not None and not await store.upsert_shots(shots.shot_tuples(rows)):
                    raise SystemExit(f"{month}: upsert failed; is the migration applied? Nothing after this month was written.")
                total["games"] += len(todo) - no_plays
                total["shots"] += len(rows)
                total["skipped"] += len(events) - len(todo)
                total["no_plays"] += no_plays
                print(f"{season} {month}: {len(events)} games, {len(todo)} fetched, {len(rows)} shots"
                      f"{f', {no_plays} without plays' if no_plays else ''}")
        if not rebuild_only:
            print(f"total: {dict(total)}")
        if store is not None:
            pooled = rebuild_seasons(await stored_seasons(store))
            ok = await store.rebuild_summaries(pooled)
            print(f"summary tables rebuilt for {', '.join(pooled)} (scored together): {ok}")
    finally:
        if db is not None:
            await db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Backfill ESPN shots for the Shooting Breakdown")
    parser.add_argument("--database-url", help="Postgres URL; falls back to DATABASE_URL / .env")
    parser.add_argument("--season", action="append", help="'2025-26' (repeatable); default: last season and this one")
    parser.add_argument("--month", action="append", help="only this month, 'YYYYMM' (repeatable), e.g. to try a small slice first")
    parser.add_argument("--refresh", action="store_true", help="download games that already have shots again")
    parser.add_argument("--dry-run", action="store_true", help="download and parse only; write nothing")
    parser.add_argument("--rebuild-only", action="store_true",
                        help="download nothing; rebuild the summary tables from the shots stored")
    args = parser.parse_args()
    if args.rebuild_only and args.dry_run:
        parser.error("--rebuild-only writes the summary tables; it can't be a dry run")
    if args.database_url:
        os.environ["DATABASE_URL"] = args.database_url
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if not args.dry_run:
        url = os.environ.get("DATABASE_URL")
        if not url:
            from app.config import settings
            url = settings.database_url
        if not url:
            parser.error("no database given: pass --database-url or set DATABASE_URL")
        target = urlparse(url)
        print(f"database: {target.hostname}:{target.port or 5432}/{target.path.lstrip('/')}")
    asyncio.run(main(args.season or default_seasons(), args.dry_run, args.refresh, args.month, args.rebuild_only))
