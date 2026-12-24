import json
import logging
import re
import time
from collections import deque

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError
from slowapi import Limiter
from slowapi.util import get_remote_address

logger = logging.getLogger(__name__)

router = APIRouter()
_limiter = Limiter(key_func=get_remote_address)

MAX_BODY_BYTES = 2048
# All browsers together: a broken release must not flood the log.
MAX_REPORTS_PER_MINUTE = 60
_WINDOW_S = 60.0

_recent: deque[float] = deque()

# Control characters, line separators and bidi marks: anything that could start
# a second log line or disguise this one.
_UNPRINTABLE = re.compile(r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+")


class ClientErrorReport(BaseModel):
    message: str = Field(min_length=1, max_length=300)
    path: str = Field(default="", max_length=200)
    version: str = Field(default="", max_length=40)
    browser: str = Field(default="", max_length=60)


def _one_line(text: str) -> str:
    return _UNPRINTABLE.sub(" ", text).strip()


def _over_total_limit(now: float) -> bool:
    while _recent and _recent[0] <= now - _WINDOW_S:
        _recent.popleft()
    if len(_recent) >= MAX_REPORTS_PER_MINUTE:
        return True
    _recent.append(now)
    return False


async def _read_body(request: Request) -> bytes:
    """The body, given up on as soon as it passes the limit."""
    body = b""
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise HTTPException(status_code=413, detail="Report too large")
    return body


@router.post("", status_code=204, response_class=Response)
@_limiter.limit("10/minute")
async def report_client_error(request: Request) -> Response:
    """One log line per crash seen in a browser. The body is read by hand
    because the page sends it as text/plain, which needs no CORS preflight."""
    body = await _read_body(request)
    try:
        report = ClientErrorReport.model_validate(json.loads(body))
    except (ValidationError, ValueError, RecursionError):
        # Not the validation text: it would repeat the body into the access log.
        raise HTTPException(status_code=422, detail="Invalid report") from None
    if _over_total_limit(time.monotonic()):
        raise HTTPException(status_code=429, detail="Too many reports")
    # The query is dropped here too: it is not needed to find the page.
    path = re.split(r"[?#]", report.path, maxsplit=1)[0]
    logger.warning(
        "client error: %r path=%r version=%r browser=%r",
        _one_line(report.message), _one_line(path), _one_line(report.version), _one_line(report.browser),
    )
    return Response(status_code=204)
