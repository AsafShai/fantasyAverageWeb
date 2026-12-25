"""Refill the pages' read caches right after a job wrote what they show.

Each read cache is kept until a write to the tables it reads (its data
generation, see data_generation). The first page view after that write read
the database again, often long enough after the job that the scale-to-zero
compute had suspended: that view woke it for at least five more minutes. The
jobs that write (the nightly with its correction sweep, the standings sync)
leave the database awake, so the reads are done here, at the end of the job,
and the next page view finds them cached.

Only what a page would read anyway, with the same calls and keys as the page:
the responses are the same, only read earlier. Every step is best effort: a
failure is logged and leaves that cache to fill on the next view, as before.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from datetime import timedelta

from app.utils import background_tasks

logger = logging.getLogger(__name__)

_lock: asyncio.Lock | None = None


async def _run(what: str, steps: list[tuple[str, Callable[[], Awaitable[object]]]]) -> list[str]:
    """Run the steps one after another (gentle on memory and the database).
    Returns the names of those that failed."""
    global _lock
    if _lock is None:
        _lock = asyncio.Lock()
    failed = []
    async with _lock:
        started = time.perf_counter()
        for name, step in steps:
            try:
                await step()
            except Exception as e:
                failed.append(name)
                logger.warning(f"Refilling the {name} read cache after {what} failed: {type(e).__name__}: {e}")
        done = [name for name, _ in steps if name not in failed]
        logger.info(f"Read caches refilled after {what} in {time.perf_counter() - started:.2f}s: "
                    f"{', '.join(done) or 'none'}" + (f"; failed: {', '.join(failed)}" if failed else ""))
    return failed


def _startup_steps() -> list[tuple[str, Callable[[], Awaitable[object]]]]:
    from app.config import settings
    from app.services.db_service import get_db_service

    db = get_db_service()
    # Every date range of the standings and the heatmap is answered from these rows.
    return [("season snapshots", lambda: db.get_season_snapshots(settings.league_id, settings.season_id))]


def _standings_steps() -> list[tuple[str, Callable[[], Awaitable[object]]]]:
    # Deferred imports: these services sit above the jobs that call this.
    from app.config import settings
    from app.services.db_service import get_db_service
    from app.services.today_service import TodayService

    today = TodayService()
    db = get_db_service()

    async def over_time() -> None:
        # The over-time chart's default source.
        await db.get_rankings_over_time("team_rankings_averages", None, settings.league_id, settings.season_id)

    async def rank_changes() -> None:
        for mode in ("averages", "totals"):
            await today._stored_rank_changes(mode)

    return [("today movers", today._get_movers), ("rank changes", rank_changes),
            ("over time", over_time), *_startup_steps()]


def _nightly_steps() -> list[tuple[str, Callable[[], Awaitable[object]]]]:
    from app.minigames import leaderboard
    from app.models import StatTimePeriod
    from app.services import box_score_value_service, player_box_store
    from app.services.db_service import get_db_service
    from app.services.nba_matchup_service import get_shared_matchup_service
    from app.services.player_service import compute_windowed_agg
    from app.services.surprise_service import SurpriseService
    from app.services.today_service import TodayService
    from app.services.trend_service import get_shared_trend_service

    db = get_db_service()

    async def players() -> None:
        # The players lists' database half, for every preset (the lists
        # themselves also need ESPN's, fetched when a page asks).
        for period in (StatTimePeriod.SEASON, StatTimePeriod.LAST_NIGHT, StatTimePeriod.LAST_7,
                       StatTimePeriod.LAST_15, StatTimePeriod.LAST_30):
            await compute_windowed_agg(period, db)

    async def surprises() -> None:
        service = SurpriseService(db=db)
        await service.dates()
        latest = await service.latest_date()
        if latest is not None:
            await service.night(latest)

    async def box_scores() -> None:
        await player_box_store.get_store(player_box_store.current_season(), db)

    async def roster_night() -> None:
        # Last night's fantasy rosters, which every game log then asks for.
        await box_score_value_service._roster_on(box_score_value_service._eastern_today() - timedelta(days=1))

    return [
        ("players lists", players),
        ("last night's rosters", roster_night),
        ("player profiles", box_scores),
        ("matchups defense", get_shared_matchup_service().get_all_def_data),
        ("surprises", surprises),
        ("trends game logs", get_shared_trend_service().prewarm_game_log_inputs),
        ("today nightly run", TodayService()._latest_nightly_run),
        ("recap night", TodayService()._recap_night_run),
        # Read again even when cached: a score deleted by hand is not seen otherwise.
        ("minigame leaderboards", leaderboard.refresh_cache),
        *_standings_steps(),
    ]


async def after_startup() -> list[str]:
    """After startup, whose own reads have just woken the database."""
    return await _run("startup", _startup_steps())


async def after_nightly() -> list[str]:
    """After the nightly's run (and its correction sweep): box scores, Boom or
    Bust and the ledger may have been written, and the nightly cleared the
    Today reads. Apart from the minigame leaderboards it reads only what is
    not cached already, so a run that wrote nothing reads (almost) nothing."""
    return await _run("the nightly", _nightly_steps())


async def after_standings() -> list[str]:
    """After the standings sync wrote a new scoring period."""
    return await _run("the standings sync", _standings_steps())


def after_standings_in_background() -> None:
    """after_standings without holding up the caller (a page request may have
    run the sync). Without a running event loop it does nothing."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return
    background_tasks.spawn(after_standings(), name="read-prewarm-standings")


def reset() -> None:
    """Forget the lock (tests: each has its own event loop)."""
    global _lock
    _lock = None
