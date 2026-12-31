from fastapi import APIRouter, HTTPException, Depends, Query
from app.models import TeamDetail, TeamPlayers, Team, StatTimePeriod
from app.exceptions import InvalidParameterError, ResourceNotFoundError, DataSourceError
from app.services.team_service import TeamService
from app.services.roster_day_service import get_roster_day_service
from app.services.roster_nights_service import get_roster_nights
from app.models.roster_day_models import RosterDay, RosterNights
from typing import Annotated, List, Optional
from app.utils.single_flight import served_stale
from app.utils.utils import latest_client_date
from datetime import date
from app.config import settings
import logging
import time

router = APIRouter()
logger = logging.getLogger(__name__)

TeamServiceDep = Annotated[TeamService, Depends(TeamService)]

# Team detail has no other cache, so every request re-fetched ESPN and
# re-ran the windowed-stats aggregation — ~570ms each, paid again for every
# team a user clicks through. Only preset windows are cached: their key space
# is bounded by construction (12 teams x 4 presets), while a custom range is
# caller-supplied and would let the dict grow without bound. _MAX_ENTRIES is a
# backstop, not the real bound.
_RESPONSE_CACHE_TTL_S = 60
# While tonight's games are being counted the header changes minute by minute
# and the frontend polls every 60 s, so a 60 s entry would show numbers up to
# two minutes old. A shorter entry still absorbs a burst of requests.
_LIVE_RESPONSE_CACHE_TTL_S = 20
_MAX_ENTRIES = 64
_response_cache: dict[tuple[int, str], tuple[float, TeamDetail]] = {}


def _cache_ttl(detail: TeamDetail) -> int:
    live = detail.live
    return _LIVE_RESPONSE_CACHE_TTL_S if live is not None and live.active else _RESPONSE_CACHE_TTL_S


def clear_team_detail_cache() -> None:
    _response_cache.clear()


@router.get("/", response_model=List[Team])
async def get_teams_list(
    team_service: TeamServiceDep
):
    """Get list of all teams"""
    try:
        return await team_service.get_teams_list()
    except InvalidParameterError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting teams list: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve teams list")


@router.get("/{team_id}", response_model=TeamDetail)
async def get_team_detail(
    team_id: int,
    team_service: TeamServiceDep,
    time_period: StatTimePeriod = Query(
        StatTimePeriod.SEASON,
        description="Time period for player stats: season, last_7, last_15, last_30, custom"
    ),
    start: Optional[date] = Query(None, description="Start date, required when time_period=custom"),
    end: Optional[date] = Query(None, description="End date, required when time_period=custom"),
):
    """Get detailed stats for a specific team"""
    if team_id is None or team_id <= 0:
        raise HTTPException(status_code=400, detail="Team ID must be positive")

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

        if time_period == StatTimePeriod.CUSTOM:
            return await team_service.get_team_detail(team_id, time_period, start, end)

        key = (team_id, time_period.value)
        hit = _response_cache.get(key)
        if hit is not None and time.monotonic() - hit[0] < _cache_ttl(hit[1]):
            return hit[1]

        detail = await team_service.get_team_detail(team_id, time_period, start, end)
        if served_stale():
            return detail   # built on a copy being refreshed: the next request builds on the new one
        if len(_response_cache) >= _MAX_ENTRIES:
            _response_cache.clear()
        _response_cache[key] = (time.monotonic(), detail)
        return detail
    except HTTPException:
        raise
    except InvalidParameterError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting team stats for {team_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve team statistics")


@router.get("/{team_id}/players", response_model=TeamPlayers)
async def get_team_players(
    team_id: int,
    team_service: TeamServiceDep
):
    """Get list of players for a specific team by team ID"""
    if team_id is None or team_id <= 0:
        raise HTTPException(status_code=400, detail="Team ID must be positive")
    
    try: 
        return await team_service.get_team_players(team_id)
    except InvalidParameterError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting players for team ID {team_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve team players")

@router.get("/{team_id}/roster-day", response_model=RosterDay)
async def get_team_roster_day(
    team_id: int,
    day: Optional[date] = Query(None, alias="date", description="Day to show (YYYY-MM-DD, US Eastern); default today"),
):
    """The team's lineup at that day's lock, each player's stat line that day,
    and the adds/drops/trades that took effect on it. Past days are read from
    the database (fetched from ESPN and stored the first time); today is live."""
    if team_id <= 0:
        raise HTTPException(status_code=400, detail="Team ID must be positive")
    try:
        return await get_roster_day_service().get_roster_day(team_id, day)
    except InvalidParameterError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting roster day for team {team_id} on {day}: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve the roster for that day")


@router.get("/{team_id}/roster-nights", response_model=RosterNights)
async def get_team_roster_nights(team_id: int):
    """For every past night of the season: how many players on the team's roster
    that night had an NBA game, and how many of them were on a back-to-back.
    `loading` says that missing nights are being read: ask again in a few seconds."""
    if team_id <= 0:
        raise HTTPException(status_code=400, detail="Team ID must be positive")
    try:
        return await get_roster_nights(team_id)
    except ResourceNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting roster nights for team {team_id}: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve the roster's nights")
