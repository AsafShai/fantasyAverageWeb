"""Keep the saved ESPN data the pages share from getting too old to serve.

The site gets a few visitors an hour, so most visits arrived after the saved
data had passed its maximum age (freshness.py) and waited for ESPN. This job
makes the pages' own calls, one after another, and each cache fetches only what
would be past its maximum age before the next round (single_flight.Keeper): a
copy a visitor just refreshed is left alone.

It pauses while games are on. Saved copies then last only minutes, so keeping
them ready takes many ESPN requests and saves a visitor little; the first round
after the games catches up.

It never reads the database, which is billed by the time it is awake: a step
whose stored rows are not in memory is skipped until a page or a job has read
them.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

from app.config import settings
from app.models import StatTimePeriod
from app.services import freshness
from app.services.data_provider import DataProvider
from app.services.league_activity_service import get_league_activity_service
from app.services.model_nightly_service import ModelNightlyService
from app.services.nba_matchup_service import get_shared_matchup_service
from app.services.nba_stats_service import NBAStatsService
from app.services.player_service import PlayerService, preset_rows_in_memory
from app.utils.request_context import start_job_run
from app.utils.single_flight import BackingOff, Keeper, keeping

logger = logging.getLogger(__name__)

# How often the caches are looked at; a look that finds nothing due costs about a
# millisecond. The data's own ages decide when something is fetched.
ROUND_S = freshness.STANDINGS.fresh_s


def new_keeper() -> Keeper:
    return Keeper(
        ahead_s=2 * ROUND_S,                  # one round, plus the time a round takes
        floor_s=freshness.PLAYERS.games_s,
        retry_s=ROUND_S,
        max_retry_s=freshness.PLAYERS.quiet_s,
    )


def _steps() -> list[tuple[str, Callable[[], Awaitable[object]]]]:
    from app.routes import matchups

    provider = DataProvider()
    matchup = get_shared_matchup_service()
    nba = NBAStatsService()
    players = PlayerService()

    steps = [
        ("schedule", provider.get_pro_team_schedules),
        ("standings", provider.get_totals_df),
        ("NBA pace", lambda: nba.get_nba_average_pace(settings.season_id)),
        ("NBA calendar", lambda: nba.get_nba_game_days_remaining(settings.season_id)),
        ("slate", matchup.get_games_today),
        ("upcoming dates", matchup.get_upcoming_game_dates),
        # The frames first: the lists and the slate below are built from them.
        *((f"players {split}", lambda split=split: provider.get_players_df(split)) for split in range(4)),
        ("lineups", provider.get_lineup_slots),
        ("activity", get_league_activity_service().get_activity),
    ]
    for period in (StatTimePeriod.SEASON, StatTimePeriod.LAST_7, StatTimePeriod.LAST_15, StatTimePeriod.LAST_30):
        if preset_rows_in_memory(period):
            steps.append((f"{period.value} list", lambda period=period: players.get_all_players(1, 1, period)))
    if matchup.defense_in_memory() and ModelNightlyService().inference_store_in_memory():
        steps.append(("matchups", lambda: matchups.get_matchups_today(None)))
    return steps


async def run_round(keeper: Keeper) -> None:
    """Fetch what is due. A failed step leaves the saved copy and does not stop
    the others."""
    # Until a page or the startup has fetched the standings there is nothing to
    # keep, and a failed first fetch would read the database instead.
    if not DataProvider().has_espn_standings():
        return
    if freshness.games_on_now():
        return
    keeper.fetched.clear()
    started = time.perf_counter()
    with keeping(keeper):
        for name, step in _steps():
            try:
                await step()
            except BackingOff:
                pass
            except Exception as e:
                logger.warning(f"Keep-warm step {name} failed: {type(e).__name__}: {e}")
            await asyncio.sleep(0)   # requests run between the steps
    if keeper.fetched:
        logger.info(f"Keep-warm fetched {', '.join(keeper.fetched)} in {time.perf_counter() - started:.2f}s")


async def start() -> None:
    keeper = new_keeper()
    logger.info("Keep-warm started")
    # Startup has its own reads to do, and everything it fetches starts fresh.
    delay = freshness.PLAYERS.fresh_s
    while True:
        await asyncio.sleep(delay)
        delay = ROUND_S
        start_job_run("keep-warm")
        try:
            await run_round(keeper)
        except Exception as e:
            logger.error(f"Keep-warm round failed: {type(e).__name__}: {e}", exc_info=True)
