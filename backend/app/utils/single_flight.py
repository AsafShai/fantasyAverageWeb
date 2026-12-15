"""Join identical calls that are already running instead of repeating them.

Nothing is stored: once the running call finishes, the next caller starts a
fresh one. Only callers that arrive while it runs share its result (or its
error), so each of them gets an answer exactly as fresh as the first one's.
"""

from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable, Hashable, TypeVar

T = TypeVar("T")


async def coalesced(inflight: dict[Hashable, Any], key: Hashable, compute: Callable[[], Awaitable[T]]) -> T:
    """Run ``compute`` unless a call on ``key`` is already running, in which
    case await that one. ``inflight`` is the caller's own dict of running
    calls. The entry is removed when the call ends, failed ones included, so a
    failure is never handed to a later caller."""
    existing = inflight.get(key)
    if existing is not None:
        return await existing

    future: asyncio.Future = asyncio.get_running_loop().create_future()
    inflight[key] = future
    try:
        result = await compute()
    except BaseException as exc:
        future.set_exception(exc)
        future.exception()  # mark retrieved: no "never retrieved" warning when nobody joined
        raise
    else:
        future.set_result(result)
        return result
    finally:
        inflight.pop(key, None)
