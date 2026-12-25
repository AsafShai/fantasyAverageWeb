"""Write generations of the stored data, so read caches expire on writes, not on a clock.

Neon scales the compute to zero after five idle minutes and bills at least five
minutes for each wake, however small the query that caused it. A read cache that
expires on a timer wakes the database on the first page view after it expires,
even when nothing was written in between; the stored data here changes a few
times a day at most (the nightly job, the standings sync, the injury flush).

So each data family has a counter that every write to its tables bumps
(``DBService`` does it in the write methods themselves, so no writer can forget).
A cache entry remembers the counters it was read under and stays valid while they
are unchanged. ``MAX_AGE_S`` caps an entry's age anyway: the counters only see
this process's writes, so a script run in another process (a manual nightly, a
backfill) shows up within that cap, as before only sooner.

Only DB-backed reads of stored data use this. Anything that depends on the clock
or on live ESPN data keeps its own short TTL.
"""

from __future__ import annotations

import time
from datetime import date
from typing import Iterable, Optional

# fs_player_games / fs_team_games: box scores (nightly, corrections, bootstrap).
BOX_SCORES = "box_scores"
# team_rankings_averages / team_rankings_totals / team_daily_snapshot.
STANDINGS = "standings"
# model_nightly_runs, model_eval_results, model_surprise_results.
NIGHTLY = "nightly"
# estimator_* tables.
ESTIMATOR = "estimator"
# player_injury_status.
INJURIES = "injuries"
# fantasy_roster_day / fantasy_roster_moves / fantasy_roster_period_saved.
ROSTER_DAY = "roster_day"
# nba_player_catalog.
PLAYERS = "players"
# minigame_leaderboard has one family per game: app/minigames/leaderboard.py.

# The safety cap on any generation-keyed entry: about a day.
MAX_AGE_S = 24 * 60 * 60

_generations: dict[str, int] = {}
# Per family, the last writes: (generation, the game dates it wrote, or None when
# the write did not say). Lets a cache of dated rows re-read only those dates.
_HISTORY_LEN = 64
_history: dict[str, list[tuple[int, Optional[frozenset]]]] = {}


def bump(*families: str, dates: Optional[Iterable[date]] = None) -> None:
    """Record a write to ``families``: every cache read under the old counters is
    stale. ``dates``: the game dates the write touched, when it knows them."""
    written = frozenset(dates) if dates is not None else None
    for family in families:
        generation = _generations.get(family, 0) + 1
        _generations[family] = generation
        history = _history.setdefault(family, [])
        history.append((generation, written))
        del history[:-_HISTORY_LEN]


def dates_written_since(family: str, generation: int) -> Optional[frozenset]:
    """The game dates written to ``family`` after ``generation``; empty when nothing
    was. None when that is not known: a write that gave no dates (a truncate), or
    more writes since than the history keeps. The caller then reads everything."""
    latest = _generations.get(family, 0)
    if generation == latest:
        return frozenset()
    if generation > latest:
        return None
    since = [entry for entry in _history.get(family, []) if entry[0] > generation]
    if len(since) != latest - generation:
        return None
    out: set = set()
    for _, written in since:
        if written is None:
            return None
        out |= written
    return frozenset(out)


def current(*families: str) -> tuple[int, ...]:
    """The counters of ``families`` now, to store with an entry read under them."""
    return tuple(_generations.get(family, 0) for family in families)


def is_fresh(stamp: Optional[tuple[int, ...]], families: Iterable[str], stored_at: Optional[float],
             max_age_s: float = MAX_AGE_S, now: Optional[float] = None) -> bool:
    """Whether an entry read under ``stamp`` at ``stored_at`` (time.monotonic()) is still valid."""
    if stamp is None or stored_at is None:
        return False
    now = time.monotonic() if now is None else now
    return stamp == current(*families) and now - stored_at < max_age_s


def reset() -> None:
    """Tests only: forget every counter."""
    _generations.clear()
    _history.clear()
