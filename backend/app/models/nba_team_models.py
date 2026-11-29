from pydantic import BaseModel


class InjuryInfo(BaseModel):
    status: str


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
    legs: list[B2bLegSummary]


class TeamB2bRestPlayer(BaseModel):
    player_id: str
    player_name: str
    sat_once: int
    participated: int
    injury_status: str | None = None
    detail: str = ""
    b2b_pattern: list[bool] = []
    b2b_sets: list[B2bSetSummary] = []


class TeamB2bRestResponse(BaseModel):
    team_id: int
    season: str
    team_b2b_count: int
    next_b2b_in_days: int | None = None
    players: list[TeamB2bRestPlayer]
