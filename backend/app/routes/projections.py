import logging

import polars as pl
from fastapi import APIRouter, HTTPException, Request

from app.models.projection_models import (
    PlayerNextGameProjection,
    PredictProjectionRequest,
    PredictProjectionResponse,
)
from app.services.data_provider import get_data_provider
from app.services.depth_chart_service import DepthChartService, without_inactive
from app.services.live_projection_service import LiveProjectionService
from app.utils.name_matching import normalize_player_name
from app.utils.rate_limit import everyone, limiter
from app.services.player_next_game_service import PlayerNextGameService

router = APIRouter()
logger = logging.getLogger(__name__)

_projection_service = LiveProjectionService()
_next_game_service = PlayerNextGameService()


@router.get('/player/{player_id}', response_model=PlayerNextGameProjection)
async def player_next_game_projection(player_id: str) -> PlayerNextGameProjection:
    result = await _next_game_service.next_game_projection(player_id)
    if result is None:
        raise HTTPException(status_code=404, detail='no upcoming projection for this player')
    return result


@router.post('/predict', response_model=PredictProjectionResponse)
@limiter.limit('300/minute')
@limiter.limit('3000/minute', key_func=everyone)
async def predict_projection(request: Request, body: PredictProjectionRequest) -> PredictProjectionResponse:
    roster, out_names = None, None
    if body.team is not None:
        # The team's roster as the slate projects it, so the line is told who is out as the slate's was.
        # The saved players, however old: a slider move must not wait for ESPN. Without a roster there
        # is no honest line, and the slider keeps the one it shows.
        try:
            provider = get_data_provider()
            players_df = provider.saved_players_df()
            if players_df is None:
                players_df = await provider.get_players_df(stat_split_type_id=0)
            charts = await DepthChartService().get_on_depth_chart_names({body.team})
            roster = without_inactive(players_df.filter(pl.col('Pro Team') == body.team), charts)
        except Exception as exc:
            logger.warning(f"Re-predict for {body.player_name}: no roster: {type(exc).__name__}: {exc}")
            raise HTTPException(status_code=503, detail='the roster is not available') from exc
        out_names = frozenset(normalize_player_name(n) for n in body.out_teammates)
    result = await _projection_service.project_one(
        body.player_name, body.opponent, body.is_home, body.minutes,
        team=body.team, players_df=roster, out_names=out_names,
    )
    if result is None:
        raise HTTPException(status_code=404, detail='no projection available for this player')
    return PredictProjectionResponse(stats=result['stats'])
