from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse, Response

from model_stats_inference.espn.client import EspnUnavailableError
from app.models.schedule_models import NextGames, ScheduleResponse
from app.services.schedule_service import get_next_games, get_schedule
from app.utils.openapi_docs import documented

router = APIRouter()

# The schedule payload is ~460 KB of JSON and the service hands back the same
# cached object for 24h, so encode it once per payload instead of running
# jsonable_encoder + json.dumps over it on every request. The bytes are exactly
# what returning the dict would produce (same encoder, same JSONResponse render).
_rendered: tuple[Any, bytes] | None = None


def _render(payload: Any) -> bytes:
    global _rendered
    if _rendered is None or _rendered[0] is not payload:
        _rendered = (payload, JSONResponse(jsonable_encoder(payload)).body)
    return _rendered[1]


@router.get("/schedule", responses=documented(ScheduleResponse))
async def season_schedule():
    try:
        payload = await get_schedule()
    except EspnUnavailableError as exc:
        raise HTTPException(status_code=503, detail="NBA schedule is temporarily unavailable") from exc
    return Response(content=_render(payload), media_type="application/json")


@router.get("/next-games", response_model=NextGames)
async def next_games() -> NextGames:
    """Every NBA team's next game: the season schedule is too heavy to load just for that."""
    try:
        return NextGames(teams=await get_next_games())
    except EspnUnavailableError as exc:
        raise HTTPException(status_code=503, detail="NBA schedule is temporarily unavailable") from exc
