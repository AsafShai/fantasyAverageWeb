from fastapi import APIRouter, HTTPException, Depends, Query, Request, Response
from app.models import PaginatedPlayers, PlayerAvailability, StatTimePeriod
from app.exceptions import ResourceNotFoundError, DataSourceError
from app.services.player_service import PlayerService, players_etag, players_stale, refresh_players_in_background
from typing import Annotated, Optional
from app.utils.single_flight import served_stale
from app.utils.utils import latest_client_date
from datetime import date
from app.config import settings
import gzip
import logging

router = APIRouter()
logger = logging.getLogger(__name__)

PlayerServiceDep = Annotated[PlayerService, Depends(PlayerService)]

# The last full pages sent, compressed: building, serializing and compressing
# 1,100 players is most of what a request for a saved list costs. Keyed by the
# page's ETag, which changes with every new list; ~100 KB each.
_MAX_PAGES = 8
_pages: dict[tuple, bytes] = {}

PLAYERS_CACHE_CONTROL = "private, max-age=0, must-revalidate"


async def _page_key(player_service: PlayerService, etag: str) -> tuple:
    # The league's categories are part of the body but not of the ETag.
    provider = player_service.data_provider
    return etag, tuple(await provider.get_ranking_categories()), frozenset(await provider.get_reverse_categories())


def _gzip_page(body: bytes, etag: str) -> Response:
    return Response(content=body, media_type="application/json", headers={
        "Content-Encoding": "gzip", "Vary": "Accept-Encoding",
        "ETag": etag, "Cache-Control": PLAYERS_CACHE_CONTROL,
    })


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
        # A list being refreshed is sent in full, never as a 304: the browser
        # must not keep it (HttpCacheMiddleware adds no-store).
        stale = players_stale(time_period)
        if etag is not None and not stale and request.headers.get("if-none-match") == etag:
            return Response(
                status_code=304,
                headers={"ETag": etag, "Cache-Control": PLAYERS_CACHE_CONTROL},
            )

        gzipped = "gzip" in request.headers.get("accept-encoding", "")
        if gzipped and etag is not None:
            body = _pages.get(await _page_key(player_service, etag))
            if body is not None:
                if stale:
                    refresh_players_in_background(time_period, player_service)
                return _gzip_page(body, etag)

        result = await player_service.get_all_players(page, limit, time_period, start, end, availability)

        if etag is None:
            # A rebuild check that found nothing changed keeps the old ETag,
            # so a browser holding that version still gets a 304.
            etag = players_etag(time_period, page, limit, availability)
            if etag is not None and not served_stale() and request.headers.get("if-none-match") == etag:
                return Response(
                    status_code=304,
                    headers={"ETag": etag, "Cache-Control": PLAYERS_CACHE_CONTROL},
                )
        if etag is not None:
            if gzipped:
                body = gzip.compress(result.model_dump_json(by_alias=True).encode(), compresslevel=6)
                while len(_pages) >= _MAX_PAGES:
                    del _pages[next(iter(_pages))]
                _pages[await _page_key(player_service, etag)] = body
                return _gzip_page(body, etag)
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
