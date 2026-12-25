from datetime import date

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic_core import to_json

from app.config import settings

from app.models.box_score_models import BoxScoreboard, CurrentNight, GameBoxScore, NbaSeasonWindow, SlateValues
from app.services.box_score_service import (
    BoxScoreNotFound,
    BoxScoreUnavailable,
    boxscore_for,
    current_night,
    scoreboard_for,
)
from app.services.box_score_value_service import slate_values
from app.utils.openapi_docs import documented

router = APIRouter()


@router.get("/season", response_model=NbaSeasonWindow)
async def season_window():
    """Regular-season first and last game dates, for the box-score calendar."""
    return {
        "start": settings.season_start.isoformat(),
        "end": settings.season_end.isoformat(),
    }


@router.get("/scoreboard", responses=documented(CurrentNight | BoxScoreboard))
async def scoreboard(game_date: date | None = Query(None, alias="date")):
    """One night's games. With no date, the current night: the latest one a
    counting game has tipped off on, with `next_tip`, the next night's first tip."""
    try:
        if game_date is None:
            return await current_night(settings.season_start, settings.season_end)
        return await scoreboard_for(game_date)
    except BoxScoreUnavailable as exc:
        raise HTTPException(status_code=503, detail="Box scores are temporarily unavailable") from exc


@router.get("/scoreboard/values", responses=documented(SlateValues))
async def scoreboard_values(game_date: date = Query(..., alias="date")):
    try:
        # Straight to JSON: a night is ~250 plain rows, and FastAPI's generic
        # encoder spends about ten times the CPU walking them.
        return Response(to_json(await slate_values(game_date)), media_type="application/json")
    except BoxScoreUnavailable as exc:
        raise HTTPException(status_code=503, detail="Box scores are temporarily unavailable") from exc


@router.get("/games/{game_id}/boxscore", responses=documented(GameBoxScore))
async def boxscore(game_id: str):
    if not game_id.isdigit():
        raise HTTPException(status_code=404, detail="Game not found")
    try:
        return await boxscore_for(game_id)
    except BoxScoreNotFound as exc:
        raise HTTPException(status_code=404, detail="Game not found") from exc
    except BoxScoreUnavailable as exc:
        raise HTTPException(status_code=503, detail="Box scores are temporarily unavailable") from exc
