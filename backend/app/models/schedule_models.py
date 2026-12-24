from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel


class NextGame(BaseModel):
    """An NBA team's current or next game."""
    game_id: str
    date: date  # Eastern game day, the box score page's slate date
    start_time: Optional[datetime] = None  # UTC; None until the time is announced
    opponent_abbreviation: str
    is_home: bool


class NextGames(BaseModel):
    teams: dict[str, NextGame]  # by team abbreviation


# GET /nba/schedule. The payload is ~460 KB and the route sends bytes it encoded
# once, so these describe it in the OpenAPI schema but do not run on a request;
# tests/routes/test_documented_responses.py holds them to the real payload.

class ScheduleCalendarDay(BaseModel):
    date: str
    slate_size: int
    high_volume: bool


class ScheduleGame(BaseModel):
    game_id: str
    date: str
    opponent_id: int
    opponent: str
    opponent_abbreviation: str
    is_home: bool
    rest_days: Optional[int]  # None for the season's first game
    slate_size: int
    high_volume: bool


class ScheduleTeam(BaseModel):
    team_id: int
    abbreviation: str
    team_name: str
    games: list[ScheduleGame]
    monthly_games: dict[str, int]
    total_games: int
    b2b_count: int
    high_volume_games: int
    avg_rest_days: Optional[float]


class ScheduleResponse(BaseModel):
    season: str
    high_volume_threshold: int
    calendar_days: list[ScheduleCalendarDay]
    teams: list[ScheduleTeam]
    published_games_min: int
    published_games_max: int
