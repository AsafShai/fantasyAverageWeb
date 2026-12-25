from typing import Annotated, Literal, Optional

from pydantic import BaseModel, Field

ProjectionStatus = Literal['green', 'amber', 'red']


class ProjectionStats(BaseModel):
    pts: float
    reb: float
    ast: float
    three_pm: float
    stl: float
    blk: float
    fgm: float
    fga: float
    fg_pct: float
    ftm: float
    fta: float
    ft_pct: float


class Projection(BaseModel):
    # The slider default: the minutes model's estimate for tonight, given which
    # significant teammates are taken as out (0 for a player taken as out).
    default_minutes: float
    # The plain 60% last 5 / 40% season average the model corrects.
    base_minutes: Optional[float] = None
    # A teammate whose absence moves the others (15+ default minutes).
    significant: bool = False
    # Taken as not playing: listed Out or Doubtful, or switched off in a what-if.
    counted_out: bool = False
    # Significant teammates taken as out, biggest first: why the default moved.
    out_teammates: list[str] = []
    # Teammates taken as out who have no game for this team yet: they move
    # nobody, but a re-prediction must not take them as playing.
    out_unseen: list[str] = []
    # False: who is out was not known (no minutes model, or a coming day without
    # ESPN's return dates), so the line was not told and a re-prediction is not either.
    out_known: bool = True
    status: ProjectionStatus
    reason: str = ''
    stats: Optional[ProjectionStats] = None


class PlayerNextGameProjection(BaseModel):
    player_name: str
    team: str
    game_date: Optional[str] = None
    opponent: Optional[str] = None
    is_home: bool = True
    scheduled: bool = True
    # As Projection: the minutes model's default, the plain 60/40 it corrects,
    # whether he is taken as out, and the significant teammates taken as out.
    default_minutes: float
    base_minutes: Optional[float] = None
    counted_out: bool = False
    out_teammates: list[str] = []
    # Teammates taken as out who have no game for this team yet: they move
    # nobody, but a re-prediction must not take them as playing.
    out_unseen: list[str] = []
    # False: who is out was not known (no minutes model, or a coming day without
    # ESPN's return dates), so the line was not told and a re-prediction is not either.
    out_known: bool = True
    status: ProjectionStatus
    reason: str = ''
    stats: Optional[ProjectionStats] = None


class PredictProjectionRequest(BaseModel):
    player_name: str
    opponent: str  # ESPN abbreviation
    is_home: bool
    minutes: float
    # His team (ESPN abbreviation) and the significant teammates taken as out,
    # as his slate line has them (Projection.out_teammates): the re-predicted
    # line is told who is out as that line was. Without a team: not told.
    team: str | None = Field(default=None, max_length=5)
    out_teammates: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=30)


class PredictProjectionResponse(BaseModel):
    stats: ProjectionStats


class TeamMinutesRequest(BaseModel):
    team: str = Field(max_length=5)  # ESPN abbreviation
    # Every player of the team taken as not playing, replacing the injury report.
    out: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=30)
    # The game the page is showing (YYYY-MM-DD): a what-if for another slate is refused.
    game_date: str | None = Field(default=None, pattern=r'^\d{4}-\d{2}-\d{2}$')


class TeamMinutesPlayer(BaseModel):
    player_name: str
    projection: Projection
