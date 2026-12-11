from typing import Literal
from pydantic import BaseModel


class InjuryInfo(BaseModel):
    status: str
    # "report": today's NBA injury report; "espn": ESPN's status, used when his
    # team has not submitted a report for today (see injury_service.injury_badges).
    source: Literal["report", "espn"] = "report"


class DepthChartPlayer(BaseModel):
    id: str
    display_name: str
    short_name: str
    injury: InjuryInfo | None = None


class DepthChartPosition(BaseModel):
    abbreviation: str
    display_name: str
    players: list[DepthChartPlayer]


class TeamDepthChart(BaseModel):
    team_id: str
    team_name: str
    team_abbreviation: str
    team_logo: str
    record: str
    positions: list[DepthChartPosition]


class TeamGameResult(BaseModel):
    game_id: str
    date: str
    is_home: bool
    opponent_id: int
    opponent_abbreviation: str
    team_score: int
    opponent_score: int
    won: bool


class NbaTeamInfo(BaseModel):
    team_id: str
    abbreviation: str
    team_name: str


class B2bLegSummary(BaseModel):
    date: str
    opponent_abbreviation: str
    won: bool | None = None
    player_played: bool
    player_minutes: float | None = None


class B2bSetSummary(BaseModel):
    split: bool
    """1-based index of this set among the team's completed B2Bs this season."""
    b2b_index: int
    legs: list[B2bLegSummary]


class TeamB2bRestPlayer(BaseModel):
    player_id: str
    player_name: str
    sat_once: int
    participated: int
    injury_status: str | None = None
    injury_source: Literal["report", "espn"] | None = None
    detail: str = ""
    b2b_pattern: list[bool] = []
    b2b_team_indices: list[int] = []
    b2b_sets: list[B2bSetSummary] = []


class TeamB2bRestResponse(BaseModel):
    team_id: int
    season: str
    team_b2b_count: int
    next_b2b_in_days: int | None = None
    players: list[TeamB2bRestPlayer]
