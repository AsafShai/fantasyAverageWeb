"""Back-to-back rest patterns for an NBA team (depth-chart players who play one leg only)."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from datetime import date
from typing import Any

from app.services import injury_service, player_box_store
from app.services.db_service import get_db_service
from app.services.depth_chart_service import DepthChartService
from app.services.roster_stints.service import current_season, eastern_today
from app.services.schedule_service import get_schedule
from app.services.team_results_service import get_team_results
from app.utils.name_matching import normalize_player_name
from model_stats_inference.espn.teams import TEAM_IDS

CACHE_TTL_SECONDS = 10 * 60
# A leg counts as "played" only when the player logs at least this many minutes.
B2B_PLAYED_MIN_MINUTES = 15
_cache: dict[int, tuple[float, dict[str, Any]]] = {}
_cache_lock = asyncio.Lock()
_team_build_locks: dict[int, asyncio.Lock] = {}
_team_build_locks_guard = asyncio.Lock()

_depth_charts = DepthChartService()


@dataclass(frozen=True, slots=True)
class ScheduleLeg:
    game_id: str
    game_date: date


@dataclass(frozen=True, slots=True)
class B2bPair:
    leg1: ScheduleLeg
    leg2: ScheduleLeg


def _parse_date(iso: str) -> date:
    return date.fromisoformat(iso)


def completed_b2b_pairs(games: list[dict[str, Any]], today: date) -> list[B2bPair]:
    """Consecutive scheduled games where leg2 has rest_days==0 and both dates are before today."""
    pairs: list[B2bPair] = []
    for index, game in enumerate(games):
        if game.get("rest_days") != 0:
            continue
        if index == 0:
            continue
        prev = games[index - 1]
        leg1 = ScheduleLeg(str(prev["game_id"]), _parse_date(prev["date"]))
        leg2 = ScheduleLeg(str(game["game_id"]), _parse_date(game["date"]))
        if leg1.game_date < today and leg2.game_date < today:
            pairs.append(B2bPair(leg1, leg2))
    return pairs


def next_b2b_in_days(games: list[dict[str, Any]], today: date) -> int | None:
    """Calendar days until leg1 of the next unfinished B2B; None if none remain this season."""
    next_starts: list[date] = []
    for index, game in enumerate(games):
        if game.get("rest_days") != 0:
            continue
        if index == 0:
            continue
        prev = games[index - 1]
        leg1 = _parse_date(prev["date"])
        leg2 = _parse_date(game["date"])
        if leg2 < today:
            continue
        if leg1 >= today:
            next_starts.append(leg1)
        else:
            next_starts.append(today)
    if not next_starts:
        return None
    return max(0, (min(next_starts) - today).days)


@dataclass(frozen=True, slots=True)
class DepthChartPlayerRef:
    player_id: int
    player_name: str
    injury_status: str | None = None
    # "report" or "espn": see injury_service.injury_badges.
    injury_source: str | None = None


@dataclass(frozen=True, slots=True)
class PlayerB2bRestStats:
    player_id: int
    player_name: str
    sat_once: int
    participated: int
    injury_status: str | None = None
    detail: str = ""
    # Chronological per completed B2B the player joined: True = rested one game (15+ / DNP split).
    b2b_pattern: tuple[bool, ...] = ()
    # Team B2B # for each pattern entry (same order as b2b_pattern / b2b_sets).
    b2b_team_indices: tuple[int, ...] = ()
    b2b_sets: tuple[dict[str, Any], ...] = ()
    injury_source: str | None = None


def _leg_minutes(minutes_on_date: dict[date, float], day: date) -> float | None:
    if day not in minutes_on_date:
        return None
    return minutes_on_date[day]


def _played_leg(minutes: float | None) -> bool:
    """Meaningful night for rest-split detection (load management)."""
    return minutes is not None and minutes >= B2B_PLAYED_MIN_MINUTES


def _touched_leg(minutes: float | None) -> bool:
    """Any playing time — counts toward B2B participation and “played this game”."""
    return minutes is not None and minutes > 0


def _completely_missed(minutes: float | None) -> bool:
    """DNP or zero minutes — not a sub-15 cameo."""
    return minutes is None or minutes <= 0


def _under_threshold_cameo(minutes: float | None) -> bool:
    return minutes is not None and 0 < minutes < B2B_PLAYED_MIN_MINUTES


def _subthreshold_cameo_other_dnp(min1: float | None, min2: float | None) -> bool:
    """Under 15 min on one leg and DNP on the other — ignore for the y denominator."""
    return (
        (_under_threshold_cameo(min1) and _completely_missed(min2))
        or (_under_threshold_cameo(min2) and _completely_missed(min1))
    )


def classify_b2b_leg_minutes(min1: float | None, min2: float | None) -> tuple[bool, bool]:
    """Returns (sat_once, participated).

    sat_once: 15+ on one leg and DNP on the other (rest split).
    participated: meaningful B2B involvement (excludes sub-15 cameo + DNP pairs).
    """
    if _subthreshold_cameo_other_dnp(min1, min2):
        return False, False
    played1, played2 = _played_leg(min1), _played_leg(min2)
    sat_once = (played1 and _completely_missed(min2)) or (_completely_missed(min1) and played2)
    participated = _touched_leg(min1) or _touched_leg(min2)
    return sat_once, participated


def b2b_participation_detail(
    sat_once: int,
    participated: int,
    sat_by_pair: list[bool | None],
) -> str:
    """Short streak line for the B2B rest table (chronological pair outcomes)."""
    if participated <= 0:
        return ""
    if sat_once >= participated:
        return "Missed a game in all B2Bs"

    flags = [flag for flag in sat_by_pair if flag is not None]
    if not flags:
        return ""

    last_sat = flags[-1]
    streak = 0
    for flag in reversed(flags):
        if flag == last_sat:
            streak += 1
        else:
            break

    if streak == 1:
        return "Missed last B2B" if last_sat else "Played last B2B"
    word = "B2Bs"
    if last_sat:
        return f"Missed last {streak} {word}"
    return f"Played last {streak} {word}"


def _b2b_leg_summary(
    game: dict[str, Any],
    result: dict[str, Any] | None,
    minutes: float | None,
) -> dict[str, Any]:
    return {
        "date": str(game.get("date", "")),
        "opponent_abbreviation": str(game.get("opponent_abbreviation") or "—"),
        "won": result["won"] if result else None,
        "player_played": _touched_leg(minutes),
        "player_minutes": None if minutes is None else float(minutes),
    }


def _pair_leg_summary(
    pair_leg: ScheduleLeg,
    games_by_id: dict[str, dict[str, Any]],
    results_by_id: dict[str, dict[str, Any]],
    minutes: float | None,
) -> dict[str, Any]:
    game = games_by_id.get(pair_leg.game_id, {"date": pair_leg.game_date.isoformat()})
    result = results_by_id.get(pair_leg.game_id)
    return _b2b_leg_summary(game, result, minutes)


def aggregate_team_b2b_rest(
    pairs: list[B2bPair],
    depth_players: list[DepthChartPlayerRef],
    minutes_by_player: dict[int, dict[date, float]],
    games_by_id: dict[str, dict[str, Any]],
    results_by_id: dict[str, dict[str, Any]],
) -> list[PlayerB2bRestStats]:
    out: list[PlayerB2bRestStats] = []
    for ref in depth_players:
        player_id, player_name = ref.player_id, ref.player_name
        by_date = minutes_by_player.get(player_id, {})
        sat_once = 0
        participated = 0
        sat_by_pair: list[bool | None] = []
        b2b_team_indices: list[int] = []
        b2b_sets: list[dict[str, Any]] = []
        for b2b_index, pair in enumerate(pairs, start=1):
            min1 = _leg_minutes(by_date, pair.leg1.game_date)
            min2 = _leg_minutes(by_date, pair.leg2.game_date)
            sat, y = classify_b2b_leg_minutes(min1, min2)
            if y:
                participated += 1
                sat_by_pair.append(sat)
                b2b_team_indices.append(b2b_index)
                b2b_sets.append({
                    "split": sat,
                    "b2b_index": b2b_index,
                    "legs": [
                        _pair_leg_summary(pair.leg1, games_by_id, results_by_id, min1),
                        _pair_leg_summary(pair.leg2, games_by_id, results_by_id, min2),
                    ],
                })
            else:
                sat_by_pair.append(None)
            if sat:
                sat_once += 1
        if sat_once > 0:
            detail = b2b_participation_detail(sat_once, participated, sat_by_pair)
            pattern = tuple(flag for flag in sat_by_pair if flag is not None)
            out.append(
                PlayerB2bRestStats(
                    player_id,
                    player_name,
                    sat_once,
                    participated,
                    ref.injury_status,
                    detail,
                    pattern,
                    tuple(b2b_team_indices),
                    tuple(b2b_sets),
                    injury_source=ref.injury_source,
                )
            )
    out.sort(key=lambda row: (-row.sat_once, -row.sat_once / max(row.participated, 1), row.player_name))
    return out


def _team_schedule_games(schedule_payload: dict[str, Any], team_id: int) -> list[dict[str, Any]] | None:
    for team in schedule_payload.get("teams") or []:
        if int(team["team_id"]) == team_id:
            return team.get("games") or []
    return None


async def _depth_chart_players(team_id: int) -> list[DepthChartPlayerRef]:
    try:
        raw = await _depth_charts.get_depth_chart_raw(team_id)
    except Exception:
        return []
    depthcharts = raw.get("depthchart") or []
    if not depthcharts:
        return []
    injury_lookup = await injury_service.injury_badge_lookup()
    pos_map = depthcharts[0].get("positions") or {}
    seen: set[int] = set()
    players: list[DepthChartPlayerRef] = []
    for pos_val in pos_map.values():
        for athlete in pos_val.get("athletes") or []:
            try:
                pid = int(athlete.get("id"))
            except (TypeError, ValueError):
                continue
            if pid in seen:
                continue
            seen.add(pid)
            name = str(athlete.get("displayName") or "")
            badge = injury_lookup.get(normalize_player_name(name))
            players.append(DepthChartPlayerRef(
                pid, name, badge.status if badge else None, badge.source if badge else None,
            ))
    return players


def clear_cache() -> None:
    _cache.clear()


def _cached_payload_has_team_b2b_index(payload: dict[str, Any]) -> bool:
    for player in payload.get("players") or []:
        for b2b_set in player.get("b2b_sets") or []:
            if b2b_set.get("b2b_index") is None:
                return False
    return True


def _cache_hit(team_id: int) -> dict[str, Any] | None:
    cached = _cache.get(team_id)
    if (
        cached
        and time.monotonic() - cached[0] < CACHE_TTL_SECONDS
        and _cached_payload_has_team_b2b_index(cached[1])
    ):
        return cached[1]
    return None


async def _team_build_lock(team_id: int) -> asyncio.Lock:
    async with _team_build_locks_guard:
        lock = _team_build_locks.get(team_id)
        if lock is None:
            lock = asyncio.Lock()
            _team_build_locks[team_id] = lock
        return lock


async def _build_team_b2b_rest_payload(team_id: int) -> dict[str, Any]:
    season = current_season()
    today = eastern_today()
    schedule = await get_schedule(season)
    games = _team_schedule_games(schedule, team_id) or []
    pairs = completed_b2b_pairs(games, today)
    pair_dates = sorted({pair.leg1.game_date for pair in pairs} | {pair.leg2.game_date for pair in pairs})

    depth_players = await _depth_chart_players(team_id)

    minutes_by_player: dict[int, dict[date, float]] = {}
    if pair_dates:
        # From the in-memory season (player_box_store) when it is this season:
        # the page is rebuilt every 10 minutes for ESPN's depth charts and
        # injuries, and the minutes only change when box scores are written.
        rows = await player_box_store.team_b2b_minutes(team_id, season, pair_dates, get_db_service())
        for row in rows:
            pid = int(row["player_id"])
            minutes_by_player.setdefault(pid, {})[row["game_date"]] = float(row["min"])

    games_by_id = {str(g.get("game_id", "")): g for g in games if g.get("game_id")}
    results = await get_team_results(team_id)
    results_by_id = {str(r["game_id"]): r for r in results}
    players = aggregate_team_b2b_rest(
        pairs, depth_players, minutes_by_player, games_by_id, results_by_id,
    )
    return {
        "team_id": team_id,
        "season": season,
        "team_b2b_count": len(pairs),
        "next_b2b_in_days": next_b2b_in_days(games, today),
        "players": [
            {
                "player_id": str(p.player_id),
                "player_name": p.player_name,
                "sat_once": p.sat_once,
                "participated": p.participated,
                "injury_status": p.injury_status,
                "injury_source": p.injury_source,
                "detail": p.detail,
                "b2b_pattern": list(p.b2b_pattern),
                "b2b_team_indices": list(p.b2b_team_indices),
                "b2b_sets": list(p.b2b_sets),
            }
            for p in players
        ],
    }


async def get_team_b2b_rest(team_id: int) -> dict[str, Any]:
    if team_id not in TEAM_IDS:
        raise ValueError(f"Unknown NBA team {team_id}")

    hit = _cache_hit(team_id)
    if hit is not None:
        return hit

    # Per-team lock: only one build per team; I/O stays outside the global cache lock so
    # a slow or stuck request for one team does not block every other team.
    team_lock = await _team_build_lock(team_id)
    async with team_lock:
        hit = _cache_hit(team_id)
        if hit is not None:
            return hit
        payload = await _build_team_b2b_rest_payload(team_id)
        async with _cache_lock:
            _cache[team_id] = (time.monotonic(), payload)
        return payload