"""Share running calls, and serve saved results while they are refreshed.

``coalesced`` joins identical calls that are already running instead of
repeating them. ``serve_saved`` adds the one rule every cache of ESPN data
follows (how old each kind of data may be is in app/services/freshness.py):

- a fresh saved result is returned as it is;
- one past its fresh time but younger than its maximum age is returned at
  once and refreshed in the background, one refresh per key at a time. A
  failed refresh is logged and leaves the saved result where it was;
- with nothing saved, or only something too old, the caller waits. A refresh
  that is already running is joined, not repeated.

While a request is served, handing out a copy that is being refreshed is noted
(``track_stale``): HttpCacheMiddleware then keeps the response out of the
browser's cache, and no other cache may store what was built from it.

Neither stores anything: ``compute`` writes its result into the caller's own
cache. ``inflight`` is the caller's own dict of running calls.
"""

from __future__ import annotations

import asyncio
import logging
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Generic, Hashable, Optional, TypeVar

from app.utils import background_tasks

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Set while a result is computed to be saved. What it is built from must be
# fresh: built on another cache's stale copy, it would look newer than it is.
_refreshing: ContextVar[bool] = ContextVar("refreshing_saved_result", default=False)
# One flag per request, shared by the tasks it starts.
_stale: ContextVar[Optional[list[bool]]] = ContextVar("served_stale_copy", default=None)


def track_stale() -> None:
    """Start noting, for this request, whether a stale copy is handed out."""
    _stale.set([False])


def served_stale() -> bool:
    """Whether this request was handed a saved copy that is being refreshed."""
    flag = _stale.get()
    return flag is not None and flag[0]


def note_stale() -> None:
    flag = _stale.get()
    if flag is not None:
        flag[0] = True


@dataclass(frozen=True)
class Saved(Generic[T]):
    """A saved result, its age, and how long it stays fresh and servable."""
    value: T
    age_s: float
    fresh_s: float
    max_age_s: float


def _running(inflight: dict[Hashable, Any], key: Hashable) -> Optional[asyncio.Future]:
    future = inflight.get(key)
    # A call left behind by a closed event loop will never finish.
    if future is None or future.get_loop() is not asyncio.get_running_loop():
        return None
    return future


async def _run(inflight: dict[Hashable, Any], key: Hashable, future: asyncio.Future,
               compute: Callable[[], Awaitable[T]]) -> T:
    try:
        result = await compute()
    except BaseException as exc:
        if not future.done():
            future.set_exception(exc)
            future.exception()  # mark retrieved: no "never retrieved" warning when nobody joined
        raise
    else:
        if not future.done():
            future.set_result(result)
        return result
    finally:
        if inflight.get(key) is future:
            del inflight[key]


def _claim(inflight: dict[Hashable, Any], key: Hashable) -> asyncio.Future:
    future: asyncio.Future = asyncio.get_running_loop().create_future()
    inflight[key] = future
    return future


async def coalesced(inflight: dict[Hashable, Any], key: Hashable, compute: Callable[[], Awaitable[T]]) -> T:
    """Run ``compute`` unless a call on ``key`` is already running, in which
    case await that one. The entry is removed when the call ends, failed ones
    included, so a failure is never handed to a later caller."""
    existing = _running(inflight, key)
    if existing is not None:
        # Shielded: a caller that goes away must not cancel the call for the others.
        return await asyncio.shield(existing)
    return await _run(inflight, key, _claim(inflight, key), compute)


def refresh_in_background(inflight: dict[Hashable, Any], key: Hashable,
                          compute: Callable[[], Awaitable[Any]], name: str) -> None:
    """Start ``compute`` as a background task unless a call on ``key`` is
    already running. A failure is logged and changes nothing."""
    if _running(inflight, key) is not None:
        return
    future = _claim(inflight, key)

    async def run() -> None:
        _refreshing.set(True)
        try:
            await _run(inflight, key, future, compute)
        except Exception as e:
            logger.warning(f"Background refresh {name} failed, keeping the saved result: {type(e).__name__}: {e}")

    def release(_task: asyncio.Task) -> None:
        # Cancelled before it started (shutdown): nothing else would clear the entry.
        if not future.done():
            future.cancel()
        if inflight.get(key) is future:
            del inflight[key]

    background_tasks.spawn(run(), name=name).add_done_callback(release)


async def serve_saved(inflight: dict[Hashable, Any], key: Hashable, saved: Optional[Saved[T]],
                      compute: Callable[[], Awaitable[T]], name: str) -> T:
    """The saved result or a new one, by the rule in the module docstring."""
    if saved is not None:
        if saved.age_s < saved.fresh_s:
            return saved.value
        if saved.age_s < saved.max_age_s and not _refreshing.get():
            refresh_in_background(inflight, key, compute, name)
            note_stale()
            return saved.value

    async def from_fresh() -> T:
        token = _refreshing.set(True)
        try:
            return await compute()
        finally:
            _refreshing.reset(token)

    return await coalesced(inflight, key, from_fresh)
