"""Top-5 leaderboard per minigame (Postgres + in-memory fallback)."""

from __future__ import annotations

import logging
import re
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

from app.exceptions import DataSourceError
from app.minigames import GAME_SLUGS, HINTS_GAMES
from app.services.db_service import DBService
from app.utils import data_generation

logger = logging.getLogger(__name__)

MAX_NAME_LEN = 24
TOP_N = 5

UNAVAILABLE = "The leaderboard can't be reached right now. Please try again in a moment."
NOT_TOP = "score does not qualify for top 5"

_NAME_RE = re.compile(r"\s+")


@dataclass
class LeaderboardEntry:
    id: int
    game_slug: str
    display_name: str
    best_streak: int
    hints_used: Optional[int]
    achieved_at: datetime


# In-memory store for a server without a database.
_mem_lock = threading.Lock()
_mem_rows: list[LeaderboardEntry] = []
_mem_next_id = 1

# Each game's top as last read from the database, kept until a submit to that
# game: game -> (generation, time.monotonic() stored, rows). Without it a page
# view after five idle minutes wakes the scale-to-zero database for five rows.
# At most one entry per game. A row deleted by hand is not seen by the
# generation: refresh_cache (every nightly) and data_generation.MAX_AGE_S cover it.
_top_cache: dict[str, tuple[tuple[int, ...], float, list[LeaderboardEntry]]] = {}


def clear_cache() -> None:
    _top_cache.clear()


def _family(game_slug: str) -> str:
    return f"leaderboard:{game_slug}"


def normalize_display_name(raw: str) -> str:
    name = _NAME_RE.sub(" ", (raw or "").strip())
    if not name or len(name) > MAX_NAME_LEN:
        raise ValueError(f"displayName must be 1–{MAX_NAME_LEN} characters")
    return name


def sort_key(row: LeaderboardEntry, game_slug: str):
    """Higher rank first when sorting ascending with this key's reverse… use for sorted(..., reverse=False) with inverted streak."""
    # We sort with custom key that ranks best first when using sorted(..., key=..., reverse=False)
    # Actually: use tuple where smaller = better rank for sorted ascending.
    if game_slug in HINTS_GAMES:
        hints = row.hints_used if row.hints_used is not None else 10**9
        return (-row.best_streak, hints, row.id)
    # Newer achieved_at wins ties → sort by -timestamp
    ts = row.achieved_at.timestamp() if row.achieved_at else 0.0
    return (-row.best_streak, -ts, row.id)


def rank_rows(rows: list[LeaderboardEntry], game_slug: str) -> list[LeaderboardEntry]:
    return sorted(rows, key=lambda r: sort_key(r, game_slug))


def qualifies(
    game_slug: str,
    best_streak: int,
    hints_used: Optional[int],
    current_top: list[LeaderboardEntry],
) -> bool:
    if best_streak <= 0:
        return False
    if len(current_top) < TOP_N:
        return True
    candidate = LeaderboardEntry(
        id=10**12,
        game_slug=game_slug,
        display_name="__candidate__",
        best_streak=best_streak,
        hints_used=hints_used,
        achieved_at=datetime.now(timezone.utc),
    )
    ranked = rank_rows(current_top + [candidate], game_slug)
    # Qualifies if candidate is in top N
    top_ids = {r.id for r in ranked[:TOP_N]}
    return candidate.id in top_ids


def _row_to_api(rank: int, row: LeaderboardEntry, include_hints: bool) -> dict[str, Any]:
    out: dict[str, Any] = {
        "rank": rank,
        "displayName": row.display_name,
        "bestStreak": row.best_streak,
    }
    if include_hints:
        out["hintsUsed"] = row.hints_used
    return out


async def _db_pool():
    """The pool, or None when this server has no database (scores then live in
    memory). Raises when there should be one but it can't be reached: falling
    back to memory would accept a score and lose it on the next restart."""
    pool = await DBService()._get_pool()
    if pool is None and DBService.is_configured():
        raise DataSourceError(UNAVAILABLE)
    return pool


async def _select_top(conn, game_slug: str) -> list[LeaderboardEntry]:
    """The game's top rows, best first: the same order as sort_key."""
    tie_break = "hints_used ASC NULLS LAST" if game_slug in HINTS_GAMES else "achieved_at DESC"
    rows = await conn.fetch(
        f"""
        SELECT id, game_slug, display_name, best_streak, hints_used, achieved_at
        FROM minigame_leaderboard
        WHERE game_slug = $1
        ORDER BY best_streak DESC, {tie_break}, id
        LIMIT {TOP_N}
        """,
        game_slug,
    )
    return [LeaderboardEntry(**dict(r)) for r in rows]


async def _fetch_top(game_slug: str) -> list[LeaderboardEntry]:
    family = _family(game_slug)
    hit = _top_cache.get(game_slug)
    if hit is not None and data_generation.is_fresh(hit[0], (family,), hit[1]):
        return hit[2]
    # Taken before the read: a submit that overlaps it makes it stale.
    generation = data_generation.current(family)
    pool = await _db_pool()
    if pool is None:
        return _fetch_from_mem(game_slug)[:TOP_N]
    try:
        async with pool.acquire() as conn:
            rows = await _select_top(conn, game_slug)
    except Exception as e:
        logger.error("Failed to fetch leaderboard for %s: %s: %s", game_slug, type(e).__name__, e)
        raise DataSourceError(UNAVAILABLE) from e
    if generation == data_generation.current(family):
        _top_cache[game_slug] = (generation, time.monotonic(), rows)
    return rows


async def refresh_cache() -> None:
    """Read every game's top again whatever is cached, so a row deleted by hand
    is gone from the site by the morning after."""
    data_generation.bump(*map(_family, GAME_SLUGS))
    for game_slug in GAME_SLUGS:
        await _fetch_top(game_slug)


def _fetch_from_mem(game_slug: str) -> list[LeaderboardEntry]:
    with _mem_lock:
        rows = [r for r in _mem_rows if r.game_slug == game_slug]
    return rank_rows(rows, game_slug)


def _to_api(game_slug: str, rows: list[LeaderboardEntry]) -> list[dict[str, Any]]:
    return [_row_to_api(i + 1, r, game_slug in HINTS_GAMES) for i, r in enumerate(rows)]


async def get_top5(game_slug: str) -> list[dict[str, Any]]:
    if game_slug not in GAME_SLUGS:
        raise ValueError("invalid game_slug")
    return _to_api(game_slug, await _fetch_top(game_slug))


async def check_qualifies(
    game_slug: str, best_streak: int, hints_used: Optional[int] = None
) -> bool:
    if game_slug not in GAME_SLUGS:
        raise ValueError("invalid game_slug")
    try:
        top = await _fetch_top(game_slug)
    except DataSourceError:
        # Let the player enter a name anyway: the submit checks again, and until
        # it succeeds the form stays open for another try. A "no" loses the score.
        return best_streak > 0
    return qualifies(game_slug, best_streak, hints_used, top)


async def submit_score(
    game_slug: str,
    display_name: str,
    best_streak: int,
    hints_used: Optional[int] = None,
) -> list[dict[str, Any]]:
    if game_slug not in GAME_SLUGS:
        raise ValueError("invalid game_slug")
    if best_streak <= 0:
        raise ValueError("bestStreak must be positive")
    name = normalize_display_name(display_name)
    if game_slug in HINTS_GAMES:
        if hints_used is None:
            hints_used = 0
        hints_used = max(0, int(hints_used))
    else:
        hints_used = None

    pool = await _db_pool()
    if pool is not None:
        top = await _submit_to_db(pool, game_slug, name, best_streak, hints_used)
        if top is None:
            raise ValueError(NOT_TOP)
        return _to_api(game_slug, top)

    if not qualifies(game_slug, best_streak, hints_used, _fetch_from_mem(game_slug)[:TOP_N]):
        raise ValueError(NOT_TOP)
    _insert_and_trim_mem(game_slug, name, best_streak, hints_used)
    return _to_api(game_slug, _fetch_from_mem(game_slug)[:TOP_N])


async def _submit_to_db(
    pool, game_slug: str, name: str, best_streak: int, hints_used: Optional[int]
) -> Optional[list[LeaderboardEntry]]:
    """Save the score and return the new top, or None when it doesn't qualify.
    Rows that drop out of the top are kept, so deleting a made-up score brings
    the real one below it back: after the next nightly at the latest (see
    _top_cache), or at once with a restart.

    The check reads the database, never the cache, and the rows returned are not
    cached: an overlapping submit may have saved a score they don't have."""
    try:
        async with pool.acquire() as conn, conn.transaction():
            if not qualifies(game_slug, best_streak, hints_used, await _select_top(conn, game_slug)):
                return None
            await conn.execute(
                """
                INSERT INTO minigame_leaderboard (game_slug, display_name, best_streak, hints_used)
                VALUES ($1, $2, $3, $4)
                """,
                game_slug,
                name,
                best_streak,
                hints_used,
            )
            return await _select_top(conn, game_slug)
    except Exception as e:
        logger.error("Failed to save a %s score: %s: %s", game_slug, type(e).__name__, e)
        raise DataSourceError(UNAVAILABLE) from e
    finally:
        # Also when refused, failed or cancelled: the score may have been saved
        # all the same, and a refusal can mean the cached top is out of date.
        data_generation.bump(_family(game_slug))


def _insert_and_trim_mem(
    game_slug: str, name: str, best_streak: int, hints_used: Optional[int]
) -> None:
    global _mem_next_id
    with _mem_lock:
        entry = LeaderboardEntry(
            id=_mem_next_id,
            game_slug=game_slug,
            display_name=name,
            best_streak=best_streak,
            hints_used=hints_used,
            achieved_at=datetime.now(timezone.utc),
        )
        _mem_next_id += 1
        _mem_rows.append(entry)
        keep_ids = {r.id for r in rank_rows(
            [r for r in _mem_rows if r.game_slug == game_slug], game_slug
        )[:TOP_N]}
        _mem_rows[:] = [
            r for r in _mem_rows
            if r.game_slug != game_slug or r.id in keep_ids
        ]
