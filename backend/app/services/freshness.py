"""How old saved ESPN data may be, per kind of data.

Every kind has a fresh time (served as it is) and a maximum age (served at
once while a background refresh runs, see app/utils/single_flight.py). Past
the maximum age the visitor waits for ESPN.

A page shows what it got until it is loaded again, so a visitor can see a copy
of the maximum age once: keep these short enough for that to be acceptable.

The maximum depends on whether an NBA game was on at any time since the copy
was saved: with games on, the numbers move by the minute and a copy taken
mid-game must not stand in for the final one. "On" is generous, from tip-off
to four hours after it. The tips come from the season schedule that is
already in memory; until it is loaded, games are assumed to be on.
"""

from __future__ import annotations

import time
from bisect import bisect_right
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional, TypeVar

from app.services.cache_manager import CacheManager
from app.utils.single_flight import Saved

T = TypeVar("T")

MINUTE = 60
HOUR = 60 * MINUTE
DAY = 24 * HOUR
GAME_ON_S = 4 * HOUR


@dataclass(frozen=True)
class Limits:
    fresh_s: float
    quiet_s: float    # maximum age when no game was on since the copy was saved
    games_s: float    # maximum age when one was

    def saved(self, value: T, age_s: float) -> Saved[T]:
        return Saved(value, age_s, self.fresh_s, self.max_age_s(age_s), self.max_age_s(0))

    def max_age_s(self, age_s: float) -> float:
        if self.quiet_s == self.games_s:
            return self.quiet_s
        return self.games_s if games_on_since(age_s) else self.quiet_s


# Season standings and the live box lines that come with them. A page polls
# every 60 s, so 75 s lets it be served from the copy its last poll refreshed;
# ``live.as_of`` says how old the numbers are. quiet_s only applies once ESPN's
# overnight run has counted every finished night (standings_limits).
STANDINGS = Limits(30, 6 * HOUR, 75)
STANDINGS_PENDING = Limits(30, 15 * MINUTE, 75)
# The players frame (ownership, ESPN injury status, split stats), and the
# players list and matchups slate built on it. While games are on, no copy older
# than its fresh time is served: a late scratch must show within 5 minutes, as
# it did before saved copies were served at once.
PLAYERS = Limits(5 * MINUTE, HOUR, 5 * MINUTE)
PLAYERS_LIST = Limits(5 * MINUTE, HOUR, 5 * MINUTE)
MATCHUPS = Limits(5 * MINUTE, HOUR, 5 * MINUTE)
# Which games a day has. Today's also say which are final, which moves the
# default slate on to the next day.
SLATE_TODAY = Limits(5 * MINUTE, 6 * HOUR, 15 * MINUTE)
SLATE_FUTURE = Limits(30 * MINUTE, DAY, DAY)
# A manager who just changed his lineup expects to see it. Past 30 s the request
# is an ETag check, and ESPN answers an unchanged roster with an empty 304.
LINEUPS = Limits(30, 15 * MINUTE, 75)
ROSTER_TODAY = Limits(60, 15 * MINUTE, 75)
ROSTER_TODAY_LIVE = Limits(20, 75, 75)
ROSTER_YESTERDAY = Limits(60, 15 * MINUTE, 60)   # its tags depend on today's moves
ROSTER_PAST = Limits(6 * HOUR, DAY, DAY)
# Moves and what traded players did since; stamped with ``last_updated``.
ACTIVITY_QUIET_S = 2 * HOUR
ACTIVITY_GAMES_S = HOUR
# Fixed once published, or moving once a day at most.
SCHEDULE = Limits(DAY, 7 * DAY, 7 * DAY)
DEPTH_CHARTS = Limits(2 * HOUR, DAY, DAY)
NBA_PACE = Limits(30 * MINUTE, 6 * HOUR, 6 * HOUR)

_tips: tuple[Any, list[int]] = (None, [])


def _now_ms() -> float:
    return datetime.now(timezone.utc).timestamp() * 1000


def _tip_times() -> Optional[list[int]]:
    """Every tip-off of the season in epoch ms, sorted; None before the
    schedule is loaded. Built once per schedule payload."""
    global _tips
    payload = CacheManager().pro_team_schedules_cache.get("data")
    if not isinstance(payload, dict) or not payload:
        return None
    if _tips[0] is not payload:
        tips = {
            int(game["date"])
            for team in (payload.get("settings") or {}).get("proTeams") or []
            for games in (team.get("proGamesByScoringPeriod") or {}).values()
            for game in games or [] if game.get("date") is not None
        }
        _tips = (payload, sorted(tips))
    return _tips[1] or None


def games_on_since(age_s: float) -> bool:
    """Whether a game was, or may have been, on at any time in the last ``age_s`` seconds."""
    tips = _tip_times()
    if tips is None:
        return True
    now = _now_ms()
    last = bisect_right(tips, now) - 1
    return last >= 0 and tips[last] + GAME_ON_S * 1000 > now - age_s * 1000


def games_on_now() -> bool:
    """Whether the loaded schedule has a game on; False until it is loaded."""
    return _tip_times() is not None and games_on_since(0)


def standings_limits(standings_updated_ms: Optional[int]) -> Limits:
    """STANDINGS once ESPN's overnight run has counted every game played so
    far: the official totals then stay put until the next tip-off. Between a
    night's last game and that run, STANDINGS_PENDING."""
    tips = _tip_times()
    if tips is None or not standings_updated_ms:
        return STANDINGS_PENDING
    last = bisect_right(tips, _now_ms()) - 1
    return STANDINGS if last < 0 or tips[last] < standings_updated_ms else STANDINGS_PENDING


def standings_as_of() -> datetime:
    """For a response's ``last_updated``: now while the saved standings are
    fresh, and when ESPN was last asked while a stale copy is being served."""
    cache = CacheManager().totals_cache
    checked, fetched = cache.get("espn_checked_at"), cache.get("fetched_at")
    if checked is None or fetched is None or time.monotonic() - checked < STANDINGS.fresh_s:
        return datetime.now()
    return fetched


def players_frame_age_s(frame: Any) -> float:
    """How long ago ESPN last confirmed this players frame; 0 for a frame that
    is not one of the saved ones."""
    cached = CacheManager()
    for split in range(4):
        cache = getattr(cached, f"players_{split}", None)
        if cache and cache.get("data") is frame and cache.get("timestamp"):
            return max(0.0, (datetime.now() - cache["timestamp"]).total_seconds())
    return 0.0
