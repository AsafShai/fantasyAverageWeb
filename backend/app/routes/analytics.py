import logging
from fastapi import APIRouter, HTTPException, Depends, Query
from app.models import HeatmapData, RankingsOverTimeResponse, TeamTimeSeriesPoint, with_live
from app.services import tonight_changes
from app.services.current_team_names import current_team_names, with_current_names
from app.services.league_service import LeagueService
from app.services.db_service import DBService
from app.services.data_provider import DataProvider
from typing import Annotated, Optional
from app.exceptions import ResourceNotFoundError, DataSourceError
from app.utils.utils import latest_client_date
from datetime import date, date as date_type
from app.config import settings

router = APIRouter()
logger = logging.getLogger(__name__)

LeagueServiceDep = Annotated[LeagueService, Depends(LeagueService)]
DBServiceDep = Annotated[DBService, Depends(DBService)]

_data_provider = DataProvider()

_SOURCE_TO_TABLE = {
    "rankings_avg": "team_rankings_averages",
    "rankings_totals": "team_rankings_totals",
}

@router.get("/heatmap", response_model=HeatmapData)
async def get_heatmap(
    league_service: LeagueServiceDep,
    start_date: Optional[date] = Query(None, description="Start date for date range filter"),
    end_date: Optional[date] = Query(None, description="End date for date range filter"),
):
    """Get heatmap data for visualization"""
    try:
        if (start_date is None) != (end_date is None):
            raise HTTPException(status_code=422, detail="Both start_date and end_date must be provided together")
        if start_date is not None and end_date is not None:
            if start_date >= end_date:
                raise HTTPException(status_code=422, detail="start_date must be before end_date")
            if start_date < settings.season_start:
                raise HTTPException(status_code=422, detail=f"start_date cannot be before season start ({settings.season_start})")
            if end_date > latest_client_date():
                raise HTTPException(status_code=422, detail="end_date cannot be in the future")

        return await league_service.get_heatmap_data(start_date=start_date, end_date=end_date)
    except HTTPException:
        raise
    except ResourceNotFoundError as e:
        logger.warning(f"Invalid request for heatmap: {e}")
        raise HTTPException(status_code=404, detail=str(e))
    except DataSourceError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception(f"Error getting heatmap data: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve heatmap data")

async def _league_categories() -> tuple[list[str], list[str]]:
    """The league's scored and reverse-scored categories, or empty lists when
    ESPN's settings can't be read -- the chart then falls back to the values
    it was sent, and treats every category as higher-is-better."""
    try:
        categories = list(await _data_provider.get_ranking_categories())
        reverse = sorted(await _data_provider.get_reverse_categories())
        return categories, reverse
    except Exception as e:
        logger.warning(f"Could not resolve league categories for over-time: {type(e).__name__}: {e}")
        return [], []


async def _with_live_point(response: RankingsOverTimeResponse, source: str,
                           team_ids: Optional[list[int]]) -> RankingsOverTimeResponse:
    """Tonight's dashed point and the ``live`` block while LIVE_STANDINGS_ENABLED
    is on; the stored days are untouched. With the flag off the response is
    exactly as before. Read at call time: the route module's provider is
    created at import."""
    provider = DataProvider()
    try:
        state = await provider.get_live_state(include_finals=source in ("rankings_avg", "averages"))
    except Exception as e:
        logger.warning(f"Over-time live state failed, serving stored days: {type(e).__name__}: {e}")
        return response
    if state is not None and state.active:
        live_points = await tonight_changes.race_points(provider, source, state.period, team_ids)
        if live_points:
            response = response.model_copy(update={'live_points': [TeamTimeSeriesPoint(**p) for p in live_points]})
    return with_live(response, state)


@router.get("/over-time", response_model=RankingsOverTimeResponse)
async def get_over_time(
    db_service: DBServiceDep,
    source: str = Query(default="rankings_avg", pattern="^(rankings_avg|rankings_totals|snapshot|averages)$"),
    team_ids: Optional[str] = Query(default=None, description="Comma-separated team IDs"),
):
    """Get team stats/rankings over time for time-series chart"""
    try:
        parsed_team_ids: Optional[list[int]] = None
        if team_ids:
            try:
                parsed_team_ids = [int(tid.strip()) for tid in team_ids.split(",") if tid.strip()]
            except ValueError:
                raise HTTPException(status_code=400, detail="Invalid team_ids format")

        if source == "snapshot":
            rows = await db_service.get_snapshot_over_time(parsed_team_ids, settings.league_id, settings.season_id)
        elif source == "averages":
            rows = await db_service.get_averages_over_time(parsed_team_ids, settings.league_id, settings.season_id)
        else:
            table = _SOURCE_TO_TABLE[source]
            rows = await db_service.get_rankings_over_time(table, parsed_team_ids, settings.league_id, settings.season_id)

        # One name per team across the season: the chart draws a line per name.
        rows = with_current_names(rows, await current_team_names(DataProvider()))
        points = [TeamTimeSeriesPoint(**{k: (v.isoformat() if isinstance(v, date_type) else v) for k, v in row.items()}) for row in rows]
        if source in ("snapshot", "averages"):
            categories, reverse = await _league_categories()
            response = RankingsOverTimeResponse(data=points, categories=categories, reverse_categories=reverse)
        else:
            response = RankingsOverTimeResponse(data=points)
        return await _with_live_point(response, source, parsed_team_ids)
    except HTTPException:
        raise
    except Exception as e:
        logger.exception(f"Error getting over-time data: {e}")
        raise HTTPException(status_code=500, detail="Failed to retrieve over-time data")