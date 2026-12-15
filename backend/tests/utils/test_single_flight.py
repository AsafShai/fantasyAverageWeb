import asyncio

import pytest

from app.utils.single_flight import coalesced


@pytest.mark.asyncio
async def test_callers_arriving_together_share_one_call():
    calls = 0

    async def compute():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return calls

    inflight: dict = {}
    results = await asyncio.gather(*(coalesced(inflight, "k", compute) for _ in range(3)))

    assert results == [1, 1, 1]
    assert calls == 1
    assert inflight == {}


@pytest.mark.asyncio
async def test_nothing_is_kept_after_the_call_ends():
    calls = 0

    async def compute():
        nonlocal calls
        calls += 1
        return calls

    inflight: dict = {}
    assert await coalesced(inflight, "k", compute) == 1
    assert await coalesced(inflight, "k", compute) == 2


@pytest.mark.asyncio
async def test_a_failure_reaches_joined_callers_but_not_later_ones():
    attempts = 0

    async def compute():
        nonlocal attempts
        attempts += 1
        await asyncio.sleep(0.01)
        if attempts == 1:
            raise RuntimeError("down")
        return "ok"

    inflight: dict = {}
    results = await asyncio.gather(
        coalesced(inflight, "k", compute), coalesced(inflight, "k", compute), return_exceptions=True,
    )
    assert all(isinstance(r, RuntimeError) for r in results)
    assert await coalesced(inflight, "k", compute) == "ok"
