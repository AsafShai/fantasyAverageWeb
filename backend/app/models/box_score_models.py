"""The box score routes' JSON (app/routes/box_scores.py).

box_score_service and box_score_value_service build these payloads as plain
dicts, and the routes send those dicts as they are: the models describe them in
the OpenAPI schema (and so in the frontend's types) but do not run on a request.
tests/routes/test_documented_responses.py holds them to the real payloads.
"""
from typing import ClassVar, Literal, Optional

from pydantic import BaseModel

from .live import OmitWhenNone

GameStatus = Literal["scheduled", "live", "final"]


class NbaSeasonWindow(BaseModel):
    start: str
    end: str


class BoxTeamSide(BaseModel):
    team_id: str
    name: str
    short_name: str
    abbreviation: str
    logo: str
    color: str
    record: str
    score: Optional[int]
    winner: bool


class GameOdds(BaseModel):
    """The betting lines before tip-off. Either is None when the sportsbook has none."""
    home_spread: Optional[float]  # -7.5: the home team is favored by 7.5
    total: Optional[float]


class BoxScoreGame(BaseModel):
    game_id: str
    status: GameStatus
    status_detail: str
    start_time: str
    broadcast: str
    venue: str
    away: BoxTeamSide
    home: BoxTeamSide
    odds: Optional[GameOdds]  # only before tip-off
    # False for the NBA Cup final (and All-Star games): not in fantasy scoring.
    counts: bool


class BoxScoreboard(BaseModel):
    date: str
    games: list[BoxScoreGame]


class CurrentNight(BoxScoreboard):
    """The scoreboard with no date: the latest night a counting game tipped off on.
    next_tip is the next night's first tip, None when none is scheduled soon."""
    next_tip: Optional[str]


class BoxStats(BaseModel):
    """ESPN's display text for each column; blank when it has none."""
    min: str
    usg: str
    pts: str
    fg: str
    fg3: str
    ft: str
    reb: str
    ast: str
    tov: str
    stl: str
    blk: str
    oreb: str
    dreb: str
    pf: str
    plus_minus: str


class BoxPlayerLine(BoxStats):
    player_id: str
    name: str
    jersey: str
    position: str
    ejected: bool
    # True only while the game is live and this player is on the floor.
    on_court: bool


class BoxDidNotPlay(BaseModel):
    player_id: str
    name: str
    jersey: str
    position: str
    reason: str


class BoxTeamTotals(BoxStats):
    """The team's own line. usg and plus_minus are always blank."""


class BoxShooting(BaseModel):
    fg_pct: str
    fg3_pct: str
    ft_pct: str
    points_in_paint: str
    fast_break_points: str
    turnover_points: str
    largest_lead: str


class BoxTeamBox(BoxTeamSide):
    linescores: list[str]
    starters: list[BoxPlayerLine]
    bench: list[BoxPlayerLine]
    did_not_play: list[BoxDidNotPlay]
    totals: BoxTeamTotals
    shooting: BoxShooting


class BoxPlay(BaseModel):
    id: str
    period: int  # 1-4 regulation, 5 the first overtime
    clock: str
    wallclock: str  # ESPN UTC time the play happened, empty when ESPN has none
    text: str
    team_id: str  # empty when the play is the period itself
    scoring: bool
    points: int
    away_score: int
    home_score: int
    kind: Literal["score", "sub", "period", "timeout", "play"]
    athlete_ids: list[str]


class GameBoxScore(BaseModel):
    game_id: str
    status: GameStatus
    status_detail: str
    start_time: str
    broadcast: str
    venue: str
    attendance: Optional[int]
    periods: list[str]
    away: BoxTeamBox
    home: BoxTeamBox
    plays: list[BoxPlay]


class FantasyNightContext(BaseModel):
    """Who owned a player that night. fantasy_team None: a free agent."""
    fantasy_team: Optional[str]
    fantasy_team_name: Optional[str]
    lineup_slot: Optional[str]
    started: Optional[bool]  # False: bench or IR


class SlateLine(OmitWhenNone, FantasyNightContext):
    """One non-DNP line of the slate."""
    omit_when_none: ClassVar[tuple[str, ...]] = ("played_seconds",)
    player_id: str
    name: str
    position: str
    team_abbr: str
    team_logo: str
    opponent_abbr: str
    is_home: bool
    game_id: str
    game_status: GameStatus
    on_court: bool
    min: str
    # Only on a final line whose displayed MIN rounds to 0.
    played_seconds: Optional[float] = None
    pts: str
    reb: str
    ast: str
    stl: str
    blk: str
    tov: str
    fg: str
    fg3: str
    ft: str
    usg: str
    oreb: str
    dreb: str
    pf: str
    plus_minus: str
    # The line's value per category code (PTS, FG%, TO, ...) plus MIN.
    stats: dict[str, float]


class SlateValues(BaseModel):
    date: str
    complete: bool  # every game on the slate is final
    games_counted: int
    categories: list[str]
    reverse_categories: list[str]
    players: list[SlateLine]
    # Every rostered player that night (including pre-tip), keyed by ESPN player id.
    fantasy_players: dict[str, FantasyNightContext]
