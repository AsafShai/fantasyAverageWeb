from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel


MoveKind = Literal['add', 'drop', 'waiver', 'trade_drop', 'trade']
# on_roster: still there today (season in progress); season_end: there when it ended.
StintExit = Literal['traded', 'released', 'on_roster', 'season_end']


class ActivityTeam(BaseModel):
    team_id: int
    name: str
    abbrev: str


class ActivityPlayer(BaseModel):
    player_id: int
    name: str


class ActivityMove(BaseModel):
    """One line of the league activity feed. For a trade, team_id/added are one
    side and other_team_id/dropped are the other side (what each team received)."""
    id: str
    kind: MoveKind
    at: datetime
    team_id: int
    other_team_id: Optional[int] = None
    trade_id: Optional[str] = None
    added: list[ActivityPlayer]
    dropped: list[ActivityPlayer]


class PickedUpAfter(BaseModel):
    """Where a released player went next: the next fantasy team that rostered him."""
    team_id: int
    date: date
    games_played: int


class StintValue(BaseModel):
    """How a stint's per-game line ranks against the league's player pool over
    the same scoring periods, scored the way Player Rankings scores (z-scores,
    top-300 reference pool, percentages weighted by attempts)."""
    rank: int
    of: int
    z: float
    cat_z: dict[str, float]
    cat_rank: dict[str, int]


class PlayerStint(BaseModel):
    """A player's time on one fantasy roster. Stats are raw totals keyed by
    category code (PTS, REB, FGM, FGA, ...) over the days he was on that roster;
    team_games counts his NBA team's games in the stint, so a gap between it and
    games_played is missed games (injury, rest, DNP)."""
    player_id: int
    name: str
    team_id: int
    start: date
    end: date
    days: int
    games_played: int
    team_games: int
    totals: dict[str, float]
    exit: StintExit
    exit_trade_id: Optional[str] = None
    picked_up_after: Optional[PickedUpAfter] = None
    value: Optional[StintValue] = None


class OpenRosterSpot(BaseModel):
    """The team that received fewer players in an uneven trade, and the free agent
    it picked up without a drop shortly after. Linked by timing alone, so the UI
    leaves it out of trade totals unless the viewer opts in."""
    team_id: int
    added_on: date
    stint: PlayerStint


class TradeSide(BaseModel):
    team_id: int
    received: list[PlayerStint]


class Trade(BaseModel):
    id: str
    date: date
    accepted_at: Optional[datetime] = None
    sides: list[TradeSide]
    released_for_trade: list[ActivityPlayer]
    open_roster_spot: Optional[OpenRosterSpot] = None


class ReleasedPlayer(BaseModel):
    """A player one team released and another later picked up. The stint is the
    new team's, ending at that team's own release (or the season end)."""
    player_id: int
    name: str
    released_by: int
    released_on: date
    games_before_release: int
    stint: PlayerStint


class Pickup(BaseModel):
    """One free-agent add or waiver claim, and how he did for that team until it
    traded or released him (or to date)."""
    player_id: int
    name: str
    kind: Literal['add', 'waiver']
    team_id: int
    from_team_id: Optional[int] = None  # the last fantasy team he was on before, if any
    now_team_id: Optional[int] = None  # the fantasy team he is on now, None for a free agent
    start: date
    end: date
    exit: StintExit
    games_played: int
    totals: dict[str, float]
    # Per-game value among all players over the same dates (see StintValue).
    rank: Optional[int] = None
    z: Optional[float] = None


class PendingTradeSide(BaseModel):
    team_id: int
    received: list[ActivityPlayer]


class PendingTrade(BaseModel):
    """A trade both teams accepted that is waiting out the league's review
    period. Nothing has moved yet, so it carries no stints or values; once
    it processes it leaves this list and shows up in ``trades``."""
    id: str
    proposed_by: Optional[int] = None
    proposed_at: Optional[datetime] = None
    accepted_at: Optional[datetime] = None
    processes_at: Optional[datetime] = None
    sides: list[PendingTradeSide]
    # Votes from the other teams (ESPN's "approve" / "veto"), when the league votes.
    approvals: int = 0
    vetoes: int = 0


class LeagueActivity(BaseModel):
    season_id: int
    season_over: bool
    latest_date: Optional[date] = None
    categories: list[str]
    teams: list[ActivityTeam]
    moves: list[ActivityMove]
    trades: list[Trade]
    released: list[ReleasedPlayer]
    pending_trades: list[PendingTrade] = []
    # Players still on the roster that picked them up as a free agent or off
    # waivers: the stint since that pickup, valued against the league over the
    # same dates.
    current_pickups: list[PlayerStint] = []
    pickups: list[Pickup] = []  # every pickup this season, oldest first per player
    last_updated: datetime


class LatestMoves(BaseModel):
    teams: list[ActivityTeam]
    moves: list[ActivityMove]


# -- One player's moves in the league (player page) ---------------------------

PlayerMoveKind = Literal['draft', 'add', 'waiver', 'drop', 'trade']


class TeamPlayers(BaseModel):
    team_id: int
    players: list[ActivityPlayer]


class PlayerHistoryMove(BaseModel):
    """One executed move that involved the player. Lineup changes are left out.

    team_id is the team that got him (draft, add, waiver, trade) or released
    him (drop); from_team_id is the team that traded him away."""
    id: str
    kind: PlayerMoveKind
    at: datetime
    team_id: int
    from_team_id: Optional[int] = None
    pick: Optional[int] = None
    round: Optional[int] = None
    # add/waiver: who the team dropped for him; drop: who it added in his place.
    swapped: list[ActivityPlayer] = []
    # drop: released to make room in a trade.
    in_trade: bool = False
    # trade: every player each team received, and anyone dropped to make room.
    trade_sides: list[TeamPlayers] = []
    trade_drops: list[TeamPlayers] = []


class PlayerHistoryStint(BaseModel):
    """A stretch on one fantasy roster; end is None while he is still there."""
    team_id: int
    start: datetime
    end: Optional[datetime] = None


class StintRoleLine(BaseModel):
    """Games in one role (started, bench, IR) during a stretch, raw totals."""
    gp: int = 0
    totals: dict[str, float] = {}
    # Mean of his per-game USG% over these games (never from summed totals).
    # None when no game's team box was found.
    usg: Optional[float] = None
    usage_games: int = 0  # denominator for combining USG% across stretches
    # Per-game z-score of this line against the league over the stretch's
    # dates, scored like Player Rankings. None when the pool is not loaded.
    z: Optional[float] = None


class PlayerStintStats(BaseModel):
    """One fantasy-team stretch and how his games split by the locked lineup slot."""
    team_id: int
    start: date
    end: date
    current: bool
    games_played: int
    totals: dict[str, float]
    started: StintRoleLine
    bench: StintRoleLine
    # Present only when he spent games on IR, so those zeros stay out of the bench line.
    ir: Optional[StintRoleLine] = None
    # Played games whose lineup slot could not be loaded. Counted in the stretch, not in a role.
    unsplit_games: int = 0
    usg: Optional[float] = None  # as on StintRoleLine
    usage_games: int = 0  # as on StintRoleLine
    z: Optional[float] = None  # as on StintRoleLine


class PlayerLeagueHistory(BaseModel):
    season_id: int
    player_id: int
    teams: list[ActivityTeam]
    moves: list[PlayerHistoryMove]  # oldest first
    stints: list[PlayerHistoryStint]
    # Columns for stint_stats, in display order. Empty when the lines could not be loaded.
    categories: list[str] = []
    stint_stats: list[PlayerStintStats] = []  # newest stretch first
    stint_stats_ready: bool = True
    last_updated: datetime
