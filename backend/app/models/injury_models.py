from typing import Optional, Literal
from pydantic import BaseModel


class InjuryRecord(BaseModel):
    game: str
    team: str
    player: str
    status: str
    injury: str
    last_update: str
    game_time_utc: str | None = None
    # The ET date of the game this status is for (YYYY-MM-DD).
    game_date: str | None = None


class InjuryNotification(BaseModel):
    type: Literal["status_change", "added", "removed"]
    player: str
    team: str
    old_status: Optional[str] = None
    new_status: Optional[str] = None
    timestamp: str


class InjuryBadge(BaseModel):
    """A player's injury badge for one day: from the NBA report when his team
    has submitted it for that day's game, else from ESPN's status."""
    player: str
    # The report's team name for source="report"; ESPN's abbreviation for "espn".
    team: str
    # Full NBA team name, as the report spells it, for both sources (None: free agent).
    team_name: str | None = None
    status: str
    source: Literal["report", "espn"]
    injury: str = ""
    # source="report": the game and the report it comes from.
    matchup: str | None = None
    game_time_utc: str | None = None
    report_time: str | None = None
    # source="espn": why the report was not used.
    reason: Literal["no_game", "not_submitted", "no_report"] | None = None
    # source="espn": the ISO day ESPN expects him back, when it gives one.
    return_date: str | None = None


class InjuryBadgesResponse(BaseModel):
    date: str
    badges: list[InjuryBadge]


class InjuryStatus(BaseModel):
    last_report_time: str | None
    version: str
