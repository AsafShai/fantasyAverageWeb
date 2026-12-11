from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.models.trend_models import (
    CategoryResponse,
    GameLogResponse,
    MinutesResponse,
    RegressionMode,
    RegressionResponse,
    ShootingBreakdownResponse,
    UsageResponse,
)
from app.models.player import StatTimePeriod
from app.routes.nba_players import _validate_custom_range
from app.services.data_provider import DataProvider
from app.services.trend_service import (
    DEFAULT_BASELINE_SEASONS,
    DEFAULT_RECENCY_WINDOW_DAYS,
    DEFAULT_REGRESSION_MODE,
    MAX_RECENCY_WINDOW_DAYS,
    MIN_RECENCY_WINDOW_DAYS,
    get_shared_trend_service,
)

router = APIRouter()

_trend_service = get_shared_trend_service()
_data_provider = DataProvider()


@router.get('/regression', response_model=RegressionResponse)
async def get_shooting_regression(
    window_days: int = Query(DEFAULT_RECENCY_WINDOW_DAYS, ge=MIN_RECENCY_WINDOW_DAYS, le=MAX_RECENCY_WINDOW_DAYS),
    baseline_seasons: int = DEFAULT_BASELINE_SEASONS,
    mode: RegressionMode = DEFAULT_REGRESSION_MODE,
) -> RegressionResponse:
    players_df = await _data_provider.get_players_df()
    return await _trend_service.get_shooting_regression(players_df, window_days, baseline_seasons, mode)


@router.get('/minutes', response_model=MinutesResponse)
async def get_minutes_movers(
    window_days: int = Query(DEFAULT_RECENCY_WINDOW_DAYS, ge=MIN_RECENCY_WINDOW_DAYS, le=MAX_RECENCY_WINDOW_DAYS),
) -> MinutesResponse:
    players_df = await _data_provider.get_players_df()
    return await _trend_service.get_minutes_movers(players_df, window_days)


@router.get('/usage', response_model=UsageResponse)
async def get_usage_role(
    window_days: int = Query(DEFAULT_RECENCY_WINDOW_DAYS, ge=MIN_RECENCY_WINDOW_DAYS, le=MAX_RECENCY_WINDOW_DAYS),
) -> UsageResponse:
    players_df = await _data_provider.get_players_df()
    return await _trend_service.get_usage_role(players_df, window_days)


@router.get('/categories', response_model=CategoryResponse)
async def get_category_movers(
    window_days: int = Query(DEFAULT_RECENCY_WINDOW_DAYS, ge=MIN_RECENCY_WINDOW_DAYS, le=MAX_RECENCY_WINDOW_DAYS),
) -> CategoryResponse:
    players_df = await _data_provider.get_players_df()
    league_categories = await _data_provider.get_ranking_categories()
    reverse_categories = await _data_provider.get_reverse_categories()
    return await _trend_service.get_category_movers(
        players_df, window_days, list(league_categories), sorted(reverse_categories)
    )


@router.get('/player/{player_id}/gamelog', response_model=GameLogResponse)
async def get_player_game_log(
    player_id: int,
    window_days: int = Query(DEFAULT_RECENCY_WINDOW_DAYS, ge=MIN_RECENCY_WINDOW_DAYS, le=MAX_RECENCY_WINDOW_DAYS),
    baseline_seasons: int = DEFAULT_BASELINE_SEASONS,
    mode: RegressionMode = DEFAULT_REGRESSION_MODE,
) -> GameLogResponse:
    response = await _trend_service.get_player_game_log(player_id, window_days, baseline_seasons, mode)
    if response is None:
        raise HTTPException(status_code=404, detail=f'No game log for player {player_id} this season')
    return response


@router.get('/player/{player_id}/shooting-breakdown', response_model=ShootingBreakdownResponse)
async def get_player_shooting_breakdown(
    player_id: int,
    time_period: StatTimePeriod = Query(
        StatTimePeriod.SEASON,
        description="The player page's time frame: season, last_night, last_7, last_15, last_30, custom",
    ),
    start: Optional[date] = Query(None, description="Start date, required when time_period=custom"),
    end: Optional[date] = Query(None, description="End date, required when time_period=custom"),
) -> ShootingBreakdownResponse:
    """The player page's Shooting tab: the time frame (this season by default)
    against both Baseline choices, with the luck test; areas, shot types and
    shot quality once ESPN shots are stored, compared with last season."""
    _validate_custom_range(time_period, start, end)
    response = await _trend_service.get_shooting_breakdown(player_id, time_period, start, end)
    if response is None:
        raise HTTPException(status_code=404, detail=f'No games for player {player_id} this season')
    return response
