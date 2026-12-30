"""How many of a fantasy team's players had an NBA game each past night, and how
many of those were on a back-to-back: the numbers under the dates on the team
page's date strip.

Everything comes from memory: who was on the team that night from the past
nights' rosters (box_score_value_service, read after a restart), his NBA team
from the season's box scores, the games from ESPN's schedule. A night that is not
in memory is left out and read in the background, so the page's next request has it.
"""
from __future__ import annotations

import logging
from bisect import bisect_right
from datetime import date, timedelta
from typing import Optional

from app.config import settings
from app.exceptions import ResourceNotFoundError
from app.models.roster_day_models import RosterNight, RosterNights
from app.services import player_box_store, schedule_service
from app.services.box_score_value_service import cached_roster, read_missing_nights
from app.services.data_provider import get_data_provider
from app.services.roster_day_service import eastern_today
from app.utils.constants import PRO_TEAM_MAP

logger = logging.getLogger(__name__)

_PRO_TEAM_IDS = {abbr: team_id for team_id, abbr in PRO_TEAM_MAP.items()}


def game_periods(schedule_payload: dict) -> dict[int, set[int]]:
    """{pro_team_id: scoring periods (season days) with a game}."""
    out: dict[int, set[int]] = {}
    for team in (schedule_payload or {}).get("settings", {}).get("proTeams") or []:
        games = team.get("proGamesByScoringPeriod") or {}
        out[int(team.get("id") or 0)] = {int(period) for period, on in games.items() if on}
    return out


def nba_team_on(day: date, rows: list[tuple[date, int]], current: Optional[int]) -> Optional[int]:
    """The team of his last box score up to ``day``, else of his first one after
    it, else the one he is on now. ``rows``: (game date, team id), oldest first."""
    if not rows:
        return current
    at = bisect_right([row[0] for row in rows], day)
    return rows[at - 1][1] if at else rows[0][1]


def night_counts(teams: list[Optional[int]], period: int, periods: dict[int, set[int]]) -> tuple[int, int]:
    """(players with a game, of those on a back-to-back) for one season day."""
    play = b2b = 0
    for team_id in teams:
        games = periods.get(team_id or 0, set())
        if period not in games:
            continue
        play += 1
        b2b += (period - 1) in games or (period + 1) in games
    return play, b2b


async def _current_nba_teams(provider) -> dict[int, int]:
    try:
        frame = await provider.get_players_df()
        return {int(pid): _PRO_TEAM_IDS[team]
                for pid, team in zip(frame["player_id"].to_list(), frame["Pro Team"].to_list())
                if pid is not None and team in _PRO_TEAM_IDS}
    except Exception as e:
        logger.warning(f"Roster nights: current NBA teams unavailable: {type(e).__name__}: {e}")
        return {}


async def get_roster_nights(team_id: int) -> RosterNights:
    provider = get_data_provider()
    if team_id not in {int(t["team_id"]) for t in await provider.get_team_names()}:
        raise ResourceNotFoundError(f"Team {team_id} not found")
    season_start = await schedule_service.get_season_start_date() or settings.season_start
    last = eastern_today() - timedelta(days=1)
    if settings.season_end and settings.season_end >= season_start:
        last = min(last, settings.season_end)

    rosters: dict[date, list[int]] = {}
    day = season_start
    while day <= last:
        roster = cached_roster(day)
        if roster:
            rosters[day] = [pid for pid, owner in roster.items() if owner["team_id"] == team_id]
        day += timedelta(days=1)
    missing = len(rosters) < (last - season_start).days + 1
    loading = missing and read_missing_nights(season_start)
    if not rosters:
        return RosterNights(team_id=team_id, nights=[], loading=loading)

    periods = game_periods(await provider.get_pro_team_schedules())
    current = await _current_nba_teams(provider)
    store = await player_box_store.get_store(player_box_store.current_season())
    rows = {pid: store.nba_teams(pid) if store is not None else []
            for pid in {pid for players in rosters.values() for pid in players}}
    nights = []
    for day, players in rosters.items():
        teams = [nba_team_on(day, rows[pid], current.get(pid)) for pid in players]
        play, b2b = night_counts(teams, (day - season_start).days + 1, periods)
        nights.append(RosterNight(date=day, play=play, b2b=b2b))
    return RosterNights(team_id=team_id, nights=nights, loading=loading)
