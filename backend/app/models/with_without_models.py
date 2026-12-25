"""The With / Without page's JSON (app/routes/with_without.py).

The team payload is sent as the plain dict with_without_service builds: its
models describe it in the OpenAPI schema but do not run on a request.
tests/routes/test_documented_responses.py holds them to the real payload.
"""
from typing import Literal, Optional, Union

from pydantic import BaseModel


class WithWithoutTeam(BaseModel):
    team_id: int
    abbr: str
    name: str
    has_out_today: bool


class WithWithoutTeams(BaseModel):
    teams: list[WithWithoutTeam]


class WithWithoutGame(BaseModel):
    game_id: str
    date: str
    opp: str
    home: bool
    result: str


class WithWithoutOut(BaseModel):
    status: str
    note: str


class WithWithoutOwner(BaseModel):
    team_id: int
    abbrev: str
    name: str


class WithWithoutPlayer(BaseModel):
    player_id: int
    name: str
    pos: str
    two_way: bool
    approx: bool  # roster dates come from box scores only: start and end are approximate
    out_today: Optional[WithWithoutOut]
    owner: Optional[WithWithoutOwner]
    # One entry per game: None = not on the team that day, 0 = on the team and
    # sat, numbers = played (in line_fields order).
    lines: list[Union[list[float], Literal[0], None]]


class WithWithoutTeamSeason(BaseModel):
    team_id: int
    abbr: str
    name: str
    season: str
    categories: list[str]
    reverse_categories: list[str]
    line_fields: list[str]
    games: list[WithWithoutGame]
    players: list[WithWithoutPlayer]
