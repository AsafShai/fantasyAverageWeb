"""serve_saved: the one rule every cache of ESPN data follows."""
import asyncio

import pytest

from app.utils import background_tasks, single_flight
from app.utils.single_flight import Saved, coalesced, serve_saved


class Cache:
    """A one-entry cache, the way the services use serve_saved."""

    def __init__(self, age_s=None):
        self.value, self.age_s = "old", age_s
        self.inflight: dict = {}
        self.calls = 0
        self.gate = asyncio.Event()
        self.error = None

    async def compute(self):
        self.calls += 1
        await self.gate.wait()
        if self.error:
            raise self.error
        self.value, self.age_s = "new", 0
        return self.value

    async def get(self):
        saved = None if self.age_s is None else Saved(self.value, self.age_s, fresh_s=30, max_age_s=60)
        return await serve_saved(self.inflight, "k", saved, self.compute, "test-refresh")


async def drain():
    await asyncio.gather(*list(background_tasks._tasks), return_exceptions=True)
    await asyncio.sleep(0)


@pytest.mark.asyncio
async def test_a_fresh_copy_is_returned_without_a_refresh():
    cache = Cache(age_s=29)
    assert await cache.get() == "old"
    await drain()
    assert cache.calls == 0


@pytest.mark.asyncio
async def test_a_stale_copy_is_returned_at_once_and_one_refresh_runs():
    cache = Cache(age_s=31)
    assert await asyncio.gather(*(cache.get() for _ in range(5))) == ["old"] * 5   # the gate is still shut
    await asyncio.sleep(0)
    assert await cache.get() == "old"
    assert cache.calls == 1
    cache.gate.set()
    await drain()
    assert cache.calls == 1 and await cache.get() == "new"


@pytest.mark.asyncio
async def test_a_failed_refresh_keeps_the_old_copy_and_the_next_request_tries_again():
    cache = Cache(age_s=31)
    cache.error = RuntimeError("ESPN down")
    cache.gate.set()
    assert await cache.get() == "old"
    await drain()
    assert cache.inflight == {}
    assert await cache.get() == "old"
    await drain()
    assert cache.calls == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("age_s", [None, 60, 1000])
async def test_nothing_saved_or_too_old_waits(age_s):
    cache = Cache(age_s=age_s)
    request = asyncio.create_task(cache.get())
    await asyncio.sleep(0.01)
    assert not request.done()
    cache.gate.set()
    assert await request == "new"


@pytest.mark.asyncio
async def test_a_request_past_the_maximum_age_joins_the_running_refresh():
    cache = Cache(age_s=31)
    await cache.get()
    cache.age_s = 61
    request = asyncio.create_task(cache.get())
    await asyncio.sleep(0.01)
    cache.gate.set()
    assert await request == "new" and cache.calls == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("outer_age", [31, None])
async def test_what_gets_saved_is_never_built_on_another_stale_copy(outer_age):
    inner = Cache(age_s=31)
    inner.gate.set()
    built = []

    async def build():
        built.append(await inner.get())
        return "outer"

    saved = None if outer_age is None else Saved("old outer", outer_age, 30, 60)
    await serve_saved({}, "outer", saved, build, "outer-refresh")
    await drain()
    assert built == ["new"]
    assert not single_flight._refreshing.get()


@pytest.mark.asyncio
async def test_a_caller_that_gives_up_does_not_cancel_the_call_for_the_others():
    cache = Cache()
    first = asyncio.create_task(cache.get())
    await asyncio.sleep(0)
    quitter, stayer = asyncio.create_task(cache.get()), asyncio.create_task(cache.get())
    await asyncio.sleep(0)
    quitter.cancel()
    await asyncio.sleep(0)
    cache.gate.set()
    assert await first == await stayer == "new"


@pytest.mark.asyncio
async def test_a_refresh_cancelled_before_it_starts_leaves_nothing_behind():
    cache = Cache(age_s=31)
    await cache.get()
    await background_tasks.cancel_all()
    await asyncio.sleep(0)
    assert cache.inflight == {}


def test_a_call_left_by_a_closed_loop_is_ignored():
    inflight: dict = {}

    async def abandon():
        inflight["k"] = asyncio.get_running_loop().create_future()

    async def answer():
        return "ok"

    asyncio.run(abandon())
    assert asyncio.run(coalesced(inflight, "k", answer)) == "ok"
