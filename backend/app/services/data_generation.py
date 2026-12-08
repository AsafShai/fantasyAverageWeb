"""Write generations: when a cached database read goes stale.

Neon scales the compute to zero after 5 idle minutes, and the first query
after that wakes it for at least 5 billed minutes. A read cache that expires on
a timer wakes the database on the first page view after expiry even when
nothing has changed. These counters let a cache stay valid until the data it
read was actually written.

Each family of tables has a counter. The writers bump it (DBService does
it in its write methods, for a failed write too, since an executemany outside
a transaction can land in part). A cache stamps an entry with
``current(family, ...)`` when it reads and reuses it while ``current`` returns
the same value. Entries still expire after ``SAFETY_TTL_S``, which only
matters for a write this process cannot see (a manual run of a job from
another process against the same database).

For the box-score tables the writers also say which game dates they wrote, so
the in-memory season store (box_score_store) can re-read just those nights.
"""

from __future__ import annotations

import time
import weakref
from collections import OrderedDict, deque
from datetime import date
from typing import Any, Awaitable, Callable, Iterable, Optional

# The tables behind each family.
BOX_SCORES = "box_scores"        # fs_player_games, fs_team_games
RANKINGS = "rankings"            # team_rankings_averages / _totals, team_daily_snapshot
NIGHTLY_RUNS = "nightly_runs"    # model_nightly_runs, model_eval_results
ESTIMATOR = "estimator"          # estimator_* tables
INJURIES = "injuries"            # player_injury_status
ROSTER_DAY = "roster_day"        # fantasy_roster_day, fantasy_roster_moves
ROSTER_STINTS = "roster_stints"  # nba_roster_stints

# Upper bound on how long a generation-stamped entry is trusted.
SAFETY_TTL_S = 24 * 60 * 60

_generations: dict[str, int] = {}

# (generation after the write, dates written or None for "unknown / all"), per
# family that reports dates. Bounded: a reader further behind than this
# re-reads everything.
_DATE_LOG_SIZE = 64
_date_log: dict[str, deque[tuple[int, Optional[frozenset[date]]]]] = {}


def current(*families: str) -> tuple[int, ...]:
    """The generations of ``families``, as one value to stamp a cache entry with."""
    return tuple(_generations.get(f, 0) for f in families)


def bump(family: str, dates: Optional[Iterable[date]] = None) -> int:
    """Record a write to ``family``. ``dates``: the game dates the write
    touched, when the family tracks them; None means "could be any"."""
    generation = _generations.get(family, 0) + 1
    _generations[family] = generation
    log = _date_log.setdefault(family, deque(maxlen=_DATE_LOG_SIZE))
    log.append((generation, None if dates is None else frozenset(dates)))
    return generation


def dates_written_since(family: str, generation: int) -> Optional[frozenset[date]]:
    """Every date written to ``family`` after ``generation``: empty when
    nothing was, None when a write since then did not say which dates or the
    log no longer reaches back that far."""
    now = _generations.get(family, 0)
    if generation == now:
        return frozenset()
    if generation > now:
        return None
    log = _date_log.get(family) or ()
    entries = [(g, d) for g, d in log if g > generation]
    if len(entries) != now - generation:
        return None
    dates: set[date] = set()
    for _, written in entries:
        if written is None:
            return None
        dates |= written
    return frozenset(dates)


class GenerationCache:
    """Results of DB reads, kept until one of ``families`` is written or
    ``ttl_s`` passes; least recently used first out past ``maxsize``.

    ``await cache.read(key, read)`` returns the stored value or awaits
    ``read()``. A value ``keep`` rejects is not stored: the DB helpers return
    an empty value on failure, and that must not stick."""

    def __init__(self, *families: str, maxsize: int = 256, ttl_s: float = SAFETY_TTL_S):
        self.families = families
        self.maxsize = maxsize
        self.ttl_s = ttl_s
        self._data: OrderedDict[Any, tuple[float, tuple[int, ...], Any]] = OrderedDict()
        _caches.add(self)

    def get(self, key, default=None):
        hit = self._data.get(key)
        if hit is None:
            return default
        stored_at, generation, value = hit
        if generation != current(*self.families) or time.monotonic() - stored_at >= self.ttl_s:
            del self._data[key]
            return default
        self._data.move_to_end(key)
        return value

    def put(self, key, value, generation: Optional[tuple[int, ...]] = None) -> None:
        """``generation``: as read before the value was (a write landing during
        the read then makes the entry stale at once); now by default."""
        self._data[key] = (time.monotonic(), current(*self.families) if generation is None else generation, value)
        self._data.move_to_end(key)
        while len(self._data) > self.maxsize:
            self._data.popitem(last=False)

    async def read(self, key, read: Callable[[], Awaitable[Any]], keep: Callable[[Any], bool] = bool):
        missing = object()
        value = self.get(key, missing)
        if value is not missing:
            return value
        generation = current(*self.families)
        value = await read()
        if keep(value):
            self.put(key, value, generation)
        return value

    def clear(self) -> None:
        self._data.clear()

    def __len__(self) -> int:
        return len(self._data)


_caches: "weakref.WeakSet[GenerationCache]" = weakref.WeakSet()


def reset() -> None:
    """Tests only: generations back to 0, and every GenerationCache emptied
    (an entry stamped before the reset could match a generation after it)."""
    _generations.clear()
    _date_log.clear()
    for cache in list(_caches):
        cache.clear()
