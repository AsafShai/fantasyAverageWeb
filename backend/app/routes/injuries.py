import asyncio
import logging
from datetime import date as date_cls
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse

from app.models.injury_models import InjuryBadgesResponse, InjuryRecord, InjuryNotification, InjuryStatus
from app.services import injury_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/", response_model=list[InjuryRecord])
async def get_injuries():
    """Return the current in-memory injury report."""
    return list(injury_service.injury_store.values())


@router.get("/badges", response_model=InjuryBadgesResponse)
async def get_injury_badges(
    date: Optional[str] = Query(None, description="YYYY-MM-DD (ET); default today"),
    include_available: bool = Query(False, description="Include explicit Available entries from the NBA report"),
):
    """Every player's injury badge for one day: the NBA report's status when his
    team has submitted it for that day's game, otherwise ESPN's status (marked
    source="espn"). Days before today have no badges, except last night's report
    until 09:00 ET: its late games are still on after midnight."""
    today = injury_service.today_et()
    if date is None:
        day = today
    else:
        try:
            day = date_cls.fromisoformat(date)
        except ValueError:
            raise HTTPException(status_code=400, detail="date must be YYYY-MM-DD")
    badges = await injury_service.injury_badges(day, include_available=include_available)
    return InjuryBadgesResponse(date=day.isoformat(), badges=badges)


@router.get("/notifications", response_model=list[InjuryNotification])
async def get_notifications():
    """Return the last 50 stored notifications."""
    return injury_service.notification_history


@router.get("/status", response_model=InjuryStatus)
async def get_injury_status():
    return {
        "last_report_time": injury_service.last_report_time,
        "version": injury_service.report_version(),
    }


@router.get(
    "/stream",
    response_class=StreamingResponse,
    responses={200: {
        "description": "Server-sent events. An unnamed event's data is an InjuryNotification; "
                       "a fetch_update event's data is {report_time}: a report was just read.",
        "content": {"text/event-stream": {"schema": {"type": "string"}}},
    }},
)
async def injury_stream(request: Request):
    """SSE endpoint — pushes InjuryNotification events to connected clients."""
    queue: asyncio.Queue = asyncio.Queue()
    injury_service.sse_subscribers.append(queue)
    logger.info(
        f"SSE client connected. Subscribers: {len(injury_service.sse_subscribers)}"
    )

    async def event_generator():
        try:
            # GZipMiddleware holds the response headers until the first body
            # chunk; without this the client waits up to 30s for the first ping.
            yield ": connected\n\n"
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=30.0)
                    if isinstance(item, dict) and "_event" in item:
                        yield f"event: {item['_event']}\ndata: {item['data']}\n\n"
                    else:
                        yield f"data: {item.model_dump_json()}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            if queue in injury_service.sse_subscribers:
                injury_service.sse_subscribers.remove(queue)
            logger.info(
                f"SSE client disconnected. Subscribers: {len(injury_service.sse_subscribers)}"
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
