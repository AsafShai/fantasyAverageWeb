from fastapi import APIRouter, HTTPException, Depends, Query
from app.models import LeagueSummary, LeagueShotsData, DraftReport, LineupSlots, RankChanges, RecapNight, TodayHub
from app.models.activity_models import LeagueActivity, LatestMoves, PlayerLeagueHistory
from app.services.league_service import LeagueService
from app.services.draft_report_service import DraftReportService
from app.services.today_service import TodayService
from app.services.league_activity_service import get_league_activity_service
from app.exceptions import ResourceNotFoundError, DataSourceError
from app.utils.category_weights import WEIGHTS_MAX_LENGTH, WEIGHTS_PATTERN, parse_category_weights
from datetime import date
from typing import Annotated, Optional
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

LeagueServiceDep = Annotated[LeagueService, Depends(LeagueService)]
DraftReportServiceDep = Annotated[DraftReportService, Depends(DraftReportService)]
CategoryWeightsQuery = Annotated[Optional[str], Query(
    pattern=WEIGHTS_PATTERN, max_length=WEIGHTS_MAX_LENGTH,
    description="Category weights for the z-scores and ranks, 0 to 2, such as `AST:1.3,FT%:0`. "
                "A category left out counts once.",
)]

# One instance, so the composed-response cache and the matchup service's own
# schedule cache survive across requests.
_today_service = TodayService()


@router.get("/today", response_model=TodayHub)
async def get_today_hub() -> TodayHub:
    """Dashboard hub: rank movers vs yesterday, roster health, tonight's slate.

    Never 503s — every part of the hub is fail-open inside the service."""
    return await _today_service.get_today_hub()


@router.get("/recap-night", response_model=RecapNight)
async def get_recap_night() -> RecapNight:
    """The daily recap's night: the newest night whose games, Boom or Bust
    and standings are all in, and the newest night in the nightly ledger."""
    try:
        return await _today_service.get_recap_night()
    except Exception as e:
        logger.exception(f"Error resolving the recap night: {e}")
        raise HTTPException(status_code=500, detail="Failed to resolve the recap night") from e


@router.get("/rank-changes", response_model=RankChanges)
async def get_rank_changes(
    mode: Annotated[str, Query(pattern="^(averages|totals)$")] = "averages",
    settled: bool = Query(False, description="Stored periods only, ignoring a live slate"),
    night: Optional[date] = Query(
        None, description="With settled: that night's moves (the recap-night's night). Default: the newest ledger night"),
) -> RankChanges:
    """Each team's move since the previous stored scoring period: places,
    roto points per category and in total, and games played."""
    try:
        return await _today_service.get_rank_changes(mode, settled=settled, night=night)
    except Exception as e:
        logger.exception(f"Error building rank changes: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve rank changes") from e


@router.get("/summary", response_model=LeagueSummary)
async def get_league_summary(
    league_service: LeagueServiceDep
):
    """Get league overview and summary statistics"""
    try:
        return await league_service.get_league_summary()
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting league summary: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve league summary") from e


@router.get("/shots", response_model=LeagueShotsData)
async def get_league_shots(
    league_service: LeagueServiceDep
):
    """Get league-wide shooting statistics"""
    try:
        return await league_service.get_league_shots_data()
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting league shots data: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve league shots data") from e


@router.get("/lineup-slots", response_model=LineupSlots)
async def get_lineup_slots(
    league_service: LeagueServiceDep
):
    """Every rostered player's current lineup slot, all teams"""
    try:
        return await league_service.get_lineup_slots()
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting lineup slots: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve lineup slots") from e


@router.get("/draft-report", response_model=DraftReport)
async def get_draft_report(
    draft_report_service: DraftReportServiceDep
):
    """Get draft picks joined to player and team names for the draft report card"""
    try:
        return await draft_report_service.get_draft_report()
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting draft report: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve draft report") from e




@router.get("/activity", response_model=LeagueActivity)
async def get_league_activity(weights: CategoryWeightsQuery = None) -> LeagueActivity:
    """Every add, drop, waiver claim and trade this season, plus what each side
    of each trade got while the players were on its roster."""
    try:
        return await get_league_activity_service().get_activity(parse_category_weights(weights))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting league activity: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve league activity") from e


@router.get("/activity/latest", response_model=LatestMoves)
async def get_latest_moves(limit: int = Query(8, ge=1, le=50)) -> LatestMoves:
    """The most recent moves only, for the Today card."""
    try:
        activity = await get_league_activity_service().get_activity()
        return LatestMoves(teams=activity.teams, moves=activity.moves[:limit])
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting latest moves: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve latest moves") from e


@router.get("/players/{player_id}/history", response_model=PlayerLeagueHistory)
async def get_player_league_history(player_id: int, weights: CategoryWeightsQuery = None) -> PlayerLeagueHistory:
    """One player's drafts, adds, waiver claims, drops and trades in this league
    this season, plus which team had him when. Lineup moves are left out."""
    try:
        return await get_league_activity_service().get_player_history(player_id, parse_category_weights(weights))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting league history for player {player_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve player league history") from e
