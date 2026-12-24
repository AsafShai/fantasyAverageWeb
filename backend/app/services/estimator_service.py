import asyncio
import logging
import polars as pl
from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.config import settings
from app.services.db_service import DBService
from app.services.nba_stats_service import NBAStatsService
from app.services.team_slot_pace import get_team_slot_pace_df
from app.utils.frames import records_frame
from app.services.slot_games_estimator import SlotGamesEstimator

logger = logging.getLogger(__name__)

_NBA_AVG_PACE_FALLBACK = 65.9

# The scheduler fires on Israel time.
ISRAEL_TZ = ZoneInfo("Asia/Jerusalem")


def _known_snapshot_period() -> int:
    """DataProvider.known_snapshot_period(), or 0 when unknown."""
    from app.services.data_provider import DataProvider
    known = getattr(DataProvider(), 'known_snapshot_period', None)
    try:
        return int(known()) if callable(known) else 0
    except (TypeError, ValueError):
        return 0


class EstimatorService:
    _instance = None
    _initialized = False

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        if not EstimatorService._initialized:
            self.db_service = DBService()
            self._cache: dict | None = None
            # Snapshot date the current results were computed from. Runs are
            # gated on this rather than on the calendar: a run before ESPN rolls
            # the scoring period over must not block the run on the new snapshot.
            self._cache_date: date | None = None
            # Whether the last run left results for the latest snapshot in place;
            # what a caller that waited on an in-flight run is told.
            self._results_current = False
            # _cache_date is only set once the Monte Carlo finishes, so without
            # this every caller arriving mid-run would start its own run.
            self._run_lock = asyncio.Lock()
            # DataProvider.known_snapshot_period() when results were last found
            # (or made) current. While it has not moved there is no new
            # snapshot, so a run skips its DB reads: the morning's eleven
            # scheduler slots would otherwise wake the scale-to-zero database
            # eleven times to learn there is nothing to do.
            self._current_through_period: int | None = None
            EstimatorService._initialized = True

    async def _get_snapshot_df(self) -> pl.DataFrame:
        pool = await self.db_service._get_pool()
        if pool is None:
            raise RuntimeError("DB pool unavailable")
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                SELECT scoring_period_id, date, team_id, team_name,
                       gp, fgm, fga, fg_pct, ftm, fta, ft_pct,
                       three_pm, reb, ast, stl, blk, pts
                FROM team_daily_snapshot
                WHERE league_id = $1 AND season_id = $2
                ORDER BY team_id, scoring_period_id
                """,
                settings.league_id, settings.season_id,
            )
        if not rows:
            raise RuntimeError("No snapshot data in DB")
        df = records_frame(rows)
        return df.select(pl.Series('id', range(df.height), dtype=pl.Int64), pl.all()).with_columns(
            pl.lit(datetime.now()).alias('created_at'))

    async def _get_nba_avg_pace(self) -> float:
        try:
            nba_service = NBAStatsService()
            # NBAStatsService is a shared singleton (closed once at app
            # shutdown) — this runs concurrently with get_team_slot_pace_df's
            # own use of it via the same asyncio.gather, so closing here would
            # break whichever call is still in flight.
            pace = await nba_service.get_nba_average_pace(settings.season_id)
            if pace is not None:
                return pace
        except Exception as e:
            logger.warning(f"Failed to fetch NBA avg pace, using fallback: {e}")
        return _NBA_AVG_PACE_FALLBACK

    async def run_and_store(self, *, wait: bool = False, force: bool = False) -> bool:
        """Run the estimator once per new snapshot. If a run is already in
        flight, skip it (returns False) — or with wait=True, wait for that run
        and return whether it left results for the latest snapshot in place.

        force=True recomputes even when results already cover the latest
        snapshot (after a model change), waiting for any run in flight first."""
        if force:
            async with self._run_lock:
                return await self._run_and_store_locked(force=True)
        if self._run_lock.locked():
            if not wait:
                logger.info("Estimator run already in progress, skipping")
                return False
            async with self._run_lock:
                return self._results_current
        async with self._run_lock:
            return await self._run_and_store_locked()

    async def _run_and_store_locked(self, force: bool = False) -> bool:
        known_period = _known_snapshot_period()
        if (not force and known_period and self._current_through_period is not None
                and known_period <= self._current_through_period):
            logger.info(f"Estimator: no snapshot newer than period {known_period}, skipping")
            self._results_current = True
            return False
        result = await self._run_and_store_checked(force)
        if self._results_current and known_period:
            self._current_through_period = known_period
        return result

    async def _run_and_store_checked(self, force: bool = False) -> bool:
        latest = await self.db_service.get_latest_snapshot_date(settings.league_id, settings.season_id)
        if latest is None:
            logger.info("No snapshot data yet, skipping estimator run")
            self._results_current = False
            return False

        if not force and self._cache_date is not None and self._cache_date >= latest:
            logger.info(f"Estimator already ran on snapshot {latest}, skipping")
            self._results_current = True
            return False

        stored_as_of = await self.db_service.get_estimator_as_of(settings.league_id, settings.season_id)
        if not force and stored_as_of is not None and stored_as_of >= latest:
            logger.info(f"Stored estimator results already cover snapshot {latest}, skipping")
            self._cache_date = stored_as_of
            self._results_current = True
            return False

        try:
            df, nba_avg_pace, slot_pace_df = await asyncio.gather(
                self._get_snapshot_df(),
                self._get_nba_avg_pace(),
                get_team_slot_pace_df(),
            )
            slot_proj_df = SlotGamesEstimator().estimate(slot_pace_df)

            from app.fantsy_estimator import FantasyEstimator
            prediction_df, ranking_df, rank_prob_df = await asyncio.to_thread(
                FantasyEstimator().estimate, df, nba_avg_pace, slot_proj_df
            )

            # The predictions last: their as_of_date is what marks a snapshot
            # as done, so it must not be stored without the rest.
            written = await asyncio.gather(
                self.db_service.upsert_estimator_ranking(ranking_df, settings.league_id, settings.season_id),
                self.db_service.upsert_estimator_rank_probability(rank_prob_df, settings.league_id, settings.season_id),
            )
            if False not in written:
                written = [await self.db_service.upsert_estimator_prediction(
                    prediction_df, settings.league_id, settings.season_id)]

            self._cache = {
                "predictions": prediction_df.to_dicts(),
                "rankings": ranking_df.to_dicts(),
                "rank_probabilities": rank_prob_df.to_dicts(),
            }
            if False in written and not settings.db_read_only:
                logger.error(f"Estimator results for snapshot {latest} not fully stored; the next run does them again")
                self._cache_date = None
                self._results_current = False
                return True
            self._cache_date = latest
            self._results_current = True
            logger.info(
                f"Estimator run complete: {len(df)} snapshot rows in, {len(prediction_df)} predictions, "
                f"{len(ranking_df)} rankings out (nba_avg_pace={nba_avg_pace:.1f})"
            )
            return True

        except Exception as e:
            logger.error(f"Estimator run failed: {type(e).__name__}: {e}", exc_info=True)
            self._results_current = False
            return False

    async def warmup_status(self) -> tuple[int, int] | None:
        """(the fewest game days any team has, game days needed) while some
        team doesn't have enough yet, so nothing is estimated; None once every
        team has, or if the snapshot can't be read (the caller then keeps its
        generic message)."""
        from app.fantsy_estimator import FantasyEstimator
        estimator = FantasyEstimator()
        try:
            df = await self._get_snapshot_df()
        except RuntimeError:
            return 0, estimator.periods_needed      # no snapshot yet: nobody has played
        except Exception as e:
            logger.warning(f"Could not read the snapshot for the estimator warm-up: {type(e).__name__}: {e}")
            return None
        try:
            played = await asyncio.to_thread(estimator.periods_played, df)
        except Exception as e:
            logger.warning(f"Could not count estimator game days: {type(e).__name__}: {e}")
            return None
        return (played, estimator.periods_needed) if played < estimator.periods_needed else None

    async def get_latest(self) -> dict | None:
        if self._cache:
            return self._cache

        result = await self.db_service.get_estimator_latest(settings.league_id, settings.season_id)
        if result.get("rankings"):
            self._cache = result
            predictions = result.get("predictions", [])
            as_of = predictions[0].get("as_of_date") if predictions else None
            if isinstance(as_of, date):
                self._cache_date = as_of
            return result

        return None


def get_estimator_service() -> EstimatorService:
    return EstimatorService()
