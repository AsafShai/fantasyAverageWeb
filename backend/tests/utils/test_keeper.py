"""serve_saved as the keep-warm job calls it (single_flight.keeping)."""
import asyncio

import pytest

from app.services import freshness
from app.utils import single_flight
from app.utils.single_flight import BackingOff, Keeper, Saved, keeping, serve_saved
from tests.utils.test_serve_saved import Cache, drain

HOUR = 3600


@pytest.fixture
def clock(monkeypatch):
    now = {"s": 1000.0}
    monkeypatch.setattr(single_flight.time, "monotonic", lambda: now["s"])
    return now


def keeper():
    return Keeper(ahead_s=60, floor_s=300, retry_s=30, max_retry_s=HOUR)


class Entry(Cache):
    """Cache with its own limits."""

    def __init__(self, age_s=None, fresh_s=300, max_age_s=HOUR, new_max_age_s=None):
        super().__init__(age_s)
        self.limits = (fresh_s, max_age_s, new_max_age_s)
        self.gate.set()

    async def get(self, name="test-refresh"):
        saved = None if self.age_s is None else Saved(self.value, self.age_s, *self.limits)
        return await serve_saved(self.inflight, "k", saved, self.compute, name)


@pytest.mark.asyncio
@pytest.mark.parametrize("age_s, fetched", [
    (10, False),           # a visitor refreshed it a moment ago
    (HOUR - 61, False),    # still servable at the next round
    (HOUR - 60, True),     # would be too old by then
    (10 * HOUR, True),     # the container slept for hours: one fetch, no catching up
    (None, True),
])
async def test_fetches_only_what_would_be_too_old_next_round(age_s, fetched):
    entry, job = Entry(age_s), keeper()
    with keeping(job):
        assert await entry.get() == ("new" if fetched else "old")
        assert await entry.get() == ("new" if fetched else "old")
    assert entry.calls == int(fetched)


@pytest.mark.asyncio
async def test_a_copy_that_lives_seconds_is_left_to_visitors():
    entry = Entry(age_s=200, fresh_s=30, max_age_s=75)
    with keeping(keeper()):
        assert await entry.get() == "old"
    assert entry.calls == 0


@pytest.mark.asyncio
async def test_a_copy_saved_during_games_is_refreshed_once_they_are_over(monkeypatch):
    """Its own maximum age stays the short one; a new copy's would not."""
    limits = freshness.Limits(30, 900, 75)
    monkeypatch.setattr(freshness, "games_on_since", lambda age_s: age_s > 0)
    saved = limits.saved("old", 200)
    assert (saved.max_age_s, saved.new_max_age_s) == (75, 900)
    assert not keeper().lasts(saved)
    monkeypatch.setattr(freshness, "games_on_since", lambda age_s: True)
    assert keeper().lasts(limits.saved("old", 200))   # still on: left to visitors


@pytest.mark.asyncio
async def test_visitors_are_served_as_before():
    entry, job = Entry(age_s=HOUR - 30), keeper()
    with keeping(job):
        pass
    assert await entry.get() == "old"      # stale, served at once
    await drain()
    assert entry.calls == 1


@pytest.mark.asyncio
async def test_a_visitor_joins_the_fetch_the_job_is_making():
    entry = Entry(age_s=2 * HOUR)
    entry.gate.clear()
    with keeping(keeper()):
        job = asyncio.create_task(entry.get())
    await asyncio.sleep(0)
    visitor = asyncio.create_task(entry.get())
    await asyncio.sleep(0)
    entry.gate.set()
    assert await job == await visitor == "new" and entry.calls == 1


@pytest.mark.asyncio
async def test_what_the_job_builds_from_lasts_as_long_as_what_it_builds():
    """A fresh input about to expire would leave the result about to expire."""
    inner = Entry(age_s=250, fresh_s=300, max_age_s=300)
    built = []

    async def build():
        built.append(await inner.get("inner"))

    with keeping(keeper()):
        await serve_saved({}, "outer", Saved("old", 250, 300, 300), build, "outer")
    assert built == ["new"]


@pytest.mark.asyncio
@pytest.mark.parametrize("raises", [True, False])
async def test_a_failing_fetch_waits_longer_each_time(clock, raises):
    """Some caches raise when ESPN fails, others hand back the old copy."""
    entry, job = Entry(age_s=2 * HOUR), keeper()

    async def compute():
        entry.calls += 1
        if raises:
            raise RuntimeError("ESPN down")
        return entry.value

    entry.compute = compute
    tried_at = []
    for _ in range(12 * 60 * 2):           # twelve hours of 30 s rounds
        clock["s"] += 30
        before = entry.calls
        with keeping(job):
            try:
                assert await entry.get() == "old"
            except RuntimeError:
                pass
        if entry.calls > before:
            tried_at.append(clock["s"])
    waits = [b - a for a, b in zip(tried_at, tried_at[1:])]
    assert waits[:7] == [30, 60, 120, 240, 480, 960, 1920]
    assert set(waits[7:]) == {HOUR} and len(tried_at) == 18


@pytest.mark.asyncio
async def test_nothing_saved_and_backing_off_raises_instead_of_asking_again():
    entry, job = Entry(), keeper()
    entry.error = RuntimeError("ESPN down")
    with keeping(job):
        with pytest.raises(RuntimeError):
            await entry.get()
        with pytest.raises(BackingOff):
            await entry.get()
    assert entry.calls == 1


@pytest.mark.asyncio
async def test_a_success_forgets_the_failures(clock):
    entry, job = Entry(age_s=2 * HOUR), keeper()
    for _ in range(2):
        with keeping(job):
            await entry.get()              # fetched: age 0
            await entry.get()              # seen to last
        entry.age_s = 2 * HOUR             # due again at once
    assert entry.calls == 2
