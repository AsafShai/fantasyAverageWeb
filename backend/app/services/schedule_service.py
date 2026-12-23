"""Forward NBA schedule data used by the schedule views.

Built from ESPN's fantasy `proTeamSchedules_wl` view in a single request, with
the seven-month scoreboard scan kept as a fallback. Either way the result is an
in-process cache rather than another database dataset.
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from app.config import settings
from app.models.schedule_models import NextGame
from app.services.data_provider import get_data_provider
from app.utils.ssl_context import shared_ssl_context
from model_stats_inference.espn import client as espn_client
from model_stats_inference.espn.games import event_game_date, is_countable, season_months
from model_stats_inference.espn.teams import TEAM_ID_TO_ABBR, TEAM_ID_TO_NAME, TEAM_IDS

logger = logging.getLogger(__name__)

HIGH_VOLUME_THRESHOLD = 10
CACHE_TTL_SECONDS = 24 * 60 * 60
EASTERN = ZoneInfo("America/New_York")
FIRST_SCORING_PERIOD = 1
# A game this long after tip-off is over, so the team's next one takes its place.
GAME_LENGTH = timedelta(hours=3)


@dataclass(frozen=True)
class ScheduledGame:
    game_id: str
    game_date: date
    opponent_id: int
    is_home: bool
    tip_off: datetime | None = None  # None until ESPN announces the time


@dataclass(frozen=True)
class ScheduleCacheEntry:
    season: str
    fetched_at: float
    payload: dict[str, Any]
    games_by_team: dict[int, list[ScheduledGame]]


_cache: dict[str, ScheduleCacheEntry] = {}
_cache_lock = asyncio.Lock()


def season_label(season_id: int | None = None) -> str:
    configured_id = settings.season_id if season_id is None else season_id
    start_year = configured_id - 1
    return f"{start_year}-{str(start_year + 1)[-2:]}"


def invalidate_schedule_cache(season: str | None = None) -> None:
    """Force the next request to rebuild one season or all cached seasons."""
    if season is None:
        _cache.clear()
    else:
        _cache.pop(season, None)


def _event_teams(event: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]] | None:
    try:
        competitors = event["competitions"][0]["competitors"]
        if len(competitors) != 2:
            return None
        first, second = competitors
        first_id = int(first["team"]["id"])
        second_id = int(second["team"]["id"])
    except (KeyError, TypeError, ValueError):
        return None
    if first_id not in TEAM_IDS or second_id not in TEAM_IDS:
        return None
    return first, second


def _event_tip_off(event: dict[str, Any]) -> datetime | None:
    if event["competitions"][0].get("timeValid") is False:
        return None
    try:
        tip_off = datetime.fromisoformat(str(event["date"]).replace("Z", "+00:00"))
    except (KeyError, ValueError):
        return None
    return tip_off if tip_off.tzinfo else tip_off.replace(tzinfo=timezone.utc)


def _extract_games(scoreboards: list[dict[str, Any]]) -> dict[int, list[ScheduledGame]]:
    games_by_team: dict[int, list[ScheduledGame]] = {team_id: [] for team_id in TEAM_IDS}
    seen_game_ids: set[str] = set()

    for scoreboard in scoreboards:
        for event in scoreboard.get("events", []):
            game_id = str(event.get("id", ""))
            if not game_id or game_id in seen_game_ids or not is_countable(event):
                continue
            teams = _event_teams(event)
            if teams is None:
                continue
            first, second = teams
            try:
                first_id = int(first["team"]["id"])
                second_id = int(second["team"]["id"])
                game_date = event_game_date(event)
            except (KeyError, TypeError, ValueError):
                continue

            seen_game_ids.add(game_id)
            first_home = first.get("homeAway") == "home"
            second_home = second.get("homeAway") == "home"
            tip_off = _event_tip_off(event)
            games_by_team[first_id].append(ScheduledGame(game_id, game_date, second_id, first_home, tip_off))
            games_by_team[second_id].append(ScheduledGame(game_id, game_date, first_id, second_home, tip_off))

    for games in games_by_team.values():
        games.sort(key=lambda game: (game.game_date, game.game_id))
    return games_by_team


def _pro_games(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Every regular-season game in a `proTeamSchedules_wl` payload, deduped —
    ESPN lists each game under both participating teams."""
    games: dict[int, dict[str, Any]] = {}
    pro_teams = (payload or {}).get("settings", {}).get("proTeams") or []
    for pro_team in pro_teams:
        for period_games in (pro_team.get("proGamesByScoringPeriod") or {}).values():
            for game in period_games or []:
                try:
                    period = int(game["scoringPeriodId"])
                    game_id = int(game["id"])
                except (KeyError, TypeError, ValueError):
                    continue
                if period < FIRST_SCORING_PERIOD:
                    continue
                games.setdefault(game_id, game)
    return list(games.values())


def _pro_game_date(game: dict[str, Any]) -> date:
    return datetime.fromtimestamp(int(game["date"]) / 1000, EASTERN).date()


def _pro_game_tip_off(game: dict[str, Any]) -> datetime | None:
    if game.get("startTimeTBD"):
        return None
    return datetime.fromtimestamp(int(game["date"]) / 1000, timezone.utc)


def _games_from_pro_team_schedules(payload: dict[str, Any]) -> dict[int, list[ScheduledGame]]:
    games_by_team: dict[int, list[ScheduledGame]] = {team_id: [] for team_id in TEAM_IDS}

    for game in _pro_games(payload):
        try:
            home_id = int(game["homeProTeamId"])
            away_id = int(game["awayProTeamId"])
            game_date = _pro_game_date(game)
            tip_off = _pro_game_tip_off(game)
            game_id = str(game["id"])
        except (KeyError, TypeError, ValueError, OSError, OverflowError):
            continue
        if home_id not in TEAM_IDS or away_id not in TEAM_IDS:
            continue
        games_by_team[home_id].append(ScheduledGame(game_id, game_date, away_id, True, tip_off))
        games_by_team[away_id].append(ScheduledGame(game_id, game_date, home_id, False, tip_off))

    for games in games_by_team.values():
        games.sort(key=lambda game: (game.game_date, game.game_id))
    return games_by_team


def games_by_team_from_pro_team_schedules(payload: dict[str, Any]) -> dict[int, list[ScheduledGame]]:
    """Every team's regular-season games (sorted by date) from a
    `proTeamSchedules_wl` payload, keyed by ESPN pro team id."""
    return _games_from_pro_team_schedules(payload)


def season_start_from_pro_team_schedules(payload: dict[str, Any]) -> date | None:
    """First regular-season game date, i.e. the earliest scoring period 1 game."""
    opening_dates = [
        _pro_game_date(game)
        for game in _pro_games(payload)
        if int(game["scoringPeriodId"]) == FIRST_SCORING_PERIOD
    ]
    return min(opening_dates) if opening_dates else None


def season_end_from_pro_team_schedules(payload: dict[str, Any]) -> date | None:
    """Last regular-season game date across every scoring period."""
    dates = [_pro_game_date(game) for game in _pro_games(payload)]
    return max(dates) if dates else None


async def get_season_start_date() -> date | None:
    try:
        payload = await get_data_provider().get_pro_team_schedules()
        return season_start_from_pro_team_schedules(payload)
    except Exception as e:
        logger.warning(f"Could not derive season start from pro-team schedules: {type(e).__name__}: {e}")
        return None


async def get_season_end_date() -> date | None:
    try:
        payload = await get_data_provider().get_pro_team_schedules()
        return season_end_from_pro_team_schedules(payload)
    except Exception as e:
        logger.warning(f"Could not derive season end from pro-team schedules: {type(e).__name__}: {e}")
        return None


def _date_bounds(games_by_team: dict[int, list[ScheduledGame]]) -> tuple[date, date] | None:
    dates = [game.game_date for games in games_by_team.values() for game in games]
    if not dates:
        return None
    return min(dates), max(dates)


def _build_payload(season: str, games_by_team: dict[int, list[ScheduledGame]]) -> dict[str, Any]:
    all_game_dates = sorted({game.game_date for games in games_by_team.values() for game in games})
    slate_sizes = {game_date: 0 for game_date in all_game_dates}
    for games in games_by_team.values():
        for game in games:
            slate_sizes[game.game_date] += 1
    slate_sizes = {game_date: count // 2 for game_date, count in slate_sizes.items()}

    bounds = _date_bounds(games_by_team)
    calendar_days: list[dict[str, Any]] = []
    if bounds is not None:
        current = bounds[0]
        while current <= bounds[1]:
            slate_size = slate_sizes.get(current, 0)
            calendar_days.append({
                "date": current.isoformat(),
                "slate_size": slate_size,
                "high_volume": slate_size >= HIGH_VOLUME_THRESHOLD,
            })
            current += timedelta(days=1)

    months = [10, 11, 12, 1, 2, 3, 4]
    month_labels = ["October", "November", "December", "January", "February", "March", "April"]
    teams: list[dict[str, Any]] = []

    for team_id in sorted(TEAM_IDS):
        games = games_by_team[team_id]
        rest_days: list[int] = []
        game_rows: list[dict[str, Any]] = []
        previous_date: date | None = None
        for game in games:
            rest = None if previous_date is None else max(0, (game.game_date - previous_date).days - 1)
            if rest is not None:
                rest_days.append(rest)
            slate_size = slate_sizes[game.game_date]
            game_rows.append({
                "game_id": game.game_id,
                "date": game.game_date.isoformat(),
                "opponent_id": game.opponent_id,
                "opponent": TEAM_ID_TO_NAME[game.opponent_id],
                "opponent_abbreviation": TEAM_ID_TO_ABBR[game.opponent_id],
                "is_home": game.is_home,
                "rest_days": rest,
                "slate_size": slate_size,
                "high_volume": slate_size >= HIGH_VOLUME_THRESHOLD,
            })
            previous_date = game.game_date

        monthly_games = {
            label: sum(1 for game in games if game.game_date.month == month)
            for month, label in zip(months, month_labels)
        }
        high_volume_games = sum(1 for game in games if slate_sizes[game.game_date] >= HIGH_VOLUME_THRESHOLD)
        teams.append({
            "team_id": team_id,
            "abbreviation": TEAM_ID_TO_ABBR[team_id],
            "team_name": TEAM_ID_TO_NAME[team_id],
            "games": game_rows,
            "monthly_games": monthly_games,
            "total_games": len(games),
            "b2b_count": sum(rest == 0 for rest in rest_days),
            "high_volume_games": high_volume_games,
            "avg_rest_days": round(sum(rest_days) / len(rest_days), 2) if rest_days else None,
        })

    published_counts = [team["total_games"] for team in teams]
    return {
        "season": season,
        "high_volume_threshold": HIGH_VOLUME_THRESHOLD,
        "calendar_days": calendar_days,
        "teams": teams,
        "published_games_min": min(published_counts) if published_counts else 0,
        "published_games_max": max(published_counts) if published_counts else 0,
    }


async def _fetch_from_scoreboards(season: str) -> dict[int, list[ScheduledGame]]:
    async with httpx.AsyncClient(verify=shared_ssl_context()) as client:
        scoreboards = await asyncio.gather(*(
            espn_client.scoreboard_async(client, month)
            for month in season_months(season)
        ))
    return _extract_games(scoreboards)


async def _fetch_games(season: str) -> dict[int, list[ScheduledGame]]:
    # The fantasy endpoint only serves the configured SEASON_ID, so any other
    # season still has to go through the scoreboard scan.
    if season == season_label():
        try:
            payload = await get_data_provider().get_pro_team_schedules()
            games_by_team = _games_from_pro_team_schedules(payload)
            if any(games_by_team.values()):
                return games_by_team
            logger.warning("Pro-team schedules returned no games; falling back to scoreboard scan")
        except Exception as e:
            logger.warning(
                f"Pro-team schedules unavailable, falling back to scoreboard scan: {type(e).__name__}: {e}"
            )
    return await _fetch_from_scoreboards(season)


async def _get_entry(season: str) -> ScheduleCacheEntry:
    now = time.monotonic()
    cached = _cache.get(season)
    if cached is not None and now - cached.fetched_at < CACHE_TTL_SECONDS:
        return cached

    async with _cache_lock:
        now = time.monotonic()
        cached = _cache.get(season)
        if cached is not None and now - cached.fetched_at < CACHE_TTL_SECONDS:
            return cached
        games_by_team = await _fetch_games(season)
        entry = ScheduleCacheEntry(season, time.monotonic(), _build_payload(season, games_by_team), games_by_team)
        _cache[season] = entry
        return entry


async def get_schedule(season: str | None = None) -> dict[str, Any]:
    return (await _get_entry(season or season_label())).payload


def _is_over(game: ScheduledGame, now: datetime) -> bool:
    if game.tip_off is None:
        return game.game_date < now.astimezone(EASTERN).date()
    return game.tip_off + GAME_LENGTH <= now


def next_games(games_by_team: dict[int, list[ScheduledGame]], now: datetime) -> dict[str, NextGame]:
    """Each team's current or next game, keyed by team abbreviation. A team with
    no games left is not in the map."""
    out: dict[str, NextGame] = {}
    for team_id, games in games_by_team.items():
        game = next((g for g in games if not _is_over(g, now)), None)
        if game is not None:
            out[TEAM_ID_TO_ABBR[team_id]] = NextGame(
                game_id=game.game_id,
                date=game.game_date,
                start_time=game.tip_off,
                opponent_abbreviation=TEAM_ID_TO_ABBR[game.opponent_id],
                is_home=game.is_home,
            )
    return out


async def get_next_games() -> dict[str, NextGame]:
    entry = await _get_entry(season_label())
    return next_games(entry.games_by_team, datetime.now(timezone.utc))
