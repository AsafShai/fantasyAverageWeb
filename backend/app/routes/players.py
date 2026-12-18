from fastapi import APIRouter, HTTPException, Depends, Query, Request, Response
from app.models import PaginatedPlayers, PlayerAvailability, StatTimePeriod
from app.exceptions import ResourceNotFoundError, DataSourceError
from app.services.player_service import PlayerService, players_etag, players_stale, refresh_players_in_background
from typing import Annotated, Optional
from app.utils.utils import latest_client_date
from datetime import date
from app.config import settings
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

PlayerServiceDep = Annotated[PlayerService, Depends(PlayerService)]

PLAYERS_CACHE_CONTROL = "private, max-age=0, must-revalidate"


@router.get("/", response_model=PaginatedPlayers)
async def get_all_players(
    request: Request,
    response: Response,
    player_service: PlayerServiceDep,
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(500, ge=10, le=1200, description="Players per page"),
    time_period: StatTimePeriod = Query(
        StatTimePeriod.SEASON,
        description="Time period for stats: season, last_night, last_7, last_15, last_30, custom"
    ),
    start: Optional[date] = Query(None, description="Start date, required when time_period=custom"),
    end: Optional[date] = Query(None, description="End date, required when time_period=custom"),
    availability: PlayerAvailability = Query(
        PlayerAvailability.ALL,
        description="all, free_agents (status FREEAGENT) or waivers (status WAIVERS, soonest waiver_clears_at first)"
    ),
):
    """Get all players including free agents and waivers with pagination"""
    try:
        if time_period == StatTimePeriod.CUSTOM:
            if start is None or end is None:
                raise HTTPException(status_code=422, detail="custom time_period requires both start and end")
            if start >= end:
                raise HTTPException(status_code=422, detail="start must be before end")
            if start < settings.season_start:
                raise HTTPException(status_code=422, detail=f"start cannot be before season start ({settings.season_start})")
            if end > latest_client_date():
                raise HTTPException(status_code=422, detail="end cannot be in the future")

        etag = players_etag(time_period, page, limit, availability)
        if etag is not None and request.headers.get("if-none-match") == etag:
            # A browser revalidating a stale list gets its 304 now; the rebuild
            # runs behind it, as it would for a full request.
            if players_stale(time_period):
                refresh_players_in_background(time_period, player_service)
            return Response(
                status_code=304,
                headers={"ETag": etag, "Cache-Control": PLAYERS_CACHE_CONTROL},
            )

        result = await player_service.get_all_players(page, limit, time_period, start, end, availability)

        if etag is None:
            # A rebuild check that found nothing changed keeps the old ETag,
            # so a browser holding that version still gets a 304.
            etag = players_etag(time_period, page, limit, availability)
            if etag is not None and request.headers.get("if-none-match") == etag:
                return Response(
                    status_code=304,
                    headers={"ETag": etag, "Cache-Control": PLAYERS_CACHE_CONTROL},
                )
        if etag is not None:
            response.headers["ETag"] = etag
            response.headers["Cache-Control"] = PLAYERS_CACHE_CONTROL
        return result
    except HTTPException:
        raise
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting all players: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve players")
