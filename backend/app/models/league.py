from pydantic import BaseModel
from typing import ClassVar, List, Optional, Dict
from datetime import datetime, date
from .base import Team
from .stats import RankingStats, AverageStats, TeamShotStats
from .live import LiveAware

class LeagueRankings(LiveAware):
    averages_rankings: List[RankingStats]
    totals_rankings: List[RankingStats]
    categories: List[str]
    last_updated: datetime
    data_date: Optional[date] = None
    date_range_start: Optional[date] = None
    date_range_end: Optional[date] = None
    actual_start_date: Optional[date] = None
    actual_end_date: Optional[date] = None
    # Date range only: every team in the league, including any that
    # ``played_only`` left out of the rankings.
    league_team_count: Optional[int] = None

class LineupSlots(BaseModel):
    """Current lineup slot (PG, UTIL, BE, IR, ...) of every rostered player, by player id."""
    slots: Dict[int, str]


class LeagueSummary(LiveAware):
    total_teams: int
    total_games_played: int
    nba_avg_pace: Optional[float] = None
    nba_game_days_left: Optional[int] = None
    nba_game_days_elapsed: Optional[int] = None
    category_leaders: Dict[str, RankingStats]
    league_averages: Optional[AverageStats] = None
    last_updated: datetime
    data_date: Optional[date] = None
    season_start: Optional[date] = None
    trade_deadline: Optional[datetime] = None
    # ESPN's own stat-update time (status.standingsUpdateDate), not our fetch time.
    espn_updated_at: Optional[datetime] = None
    # While tonight is live: this morning's official league averages, so the
    # Today page can mark the tiles tonight moved. Absent otherwise.
    league_averages_official: Optional[AverageStats] = None
    omit_when_none: ClassVar[tuple[str, ...]] = ('live', 'league_averages_official')

class LeagueShotsData(BaseModel):
    shots: List[TeamShotStats]
    last_updated: datetime
    data_date: Optional[date] = None

class HeatmapData(LiveAware):
    teams: List[Team]
    categories: List[str]
    data: List[List[float]]
    normalized_data: List[List[float]]
    ranks_data: List[List[float]]
    data_date: Optional[date] = None
    date_range_start: Optional[date] = None
    date_range_end: Optional[date] = None
    actual_start_date: Optional[date] = None
    actual_end_date: Optional[date] = None
    # While tonight is live: games counted tonight per team, in ``teams``
    # order (the GP column's "+N"). Absent otherwise.
    gp_tonight: Optional[List[int]] = None
    omit_when_none: ClassVar[tuple[str, ...]] = ('live', 'gp_tonight')

class TeamTimeSeriesPoint(BaseModel):
    date: date
    team_id: int
    team_name: str
    rk_fg_pct: Optional[float] = None
    rk_ft_pct: Optional[float] = None
    rk_three_pm: Optional[float] = None
    rk_reb: Optional[float] = None
    rk_ast: Optional[float] = None
    rk_stl: Optional[float] = None
    rk_blk: Optional[float] = None
    rk_pts: Optional[float] = None
    rk_total: Optional[float] = None
    # Generic category -> rank mapping, present only when this league scores
    # categories with no rk_* column (see category_storage). Null otherwise, so
    # a fixed-category league's payload is unchanged.
    ranks: Optional[Dict[str, float]] = None
    gp: Optional[int] = None
    fg_pct: Optional[float] = None
    ft_pct: Optional[float] = None
    three_pm: Optional[float] = None
    reb: Optional[float] = None
    ast: Optional[float] = None
    stl: Optional[float] = None
    blk: Optional[float] = None
    pts: Optional[float] = None
    # Stat sources only (snapshot, averages): category code -> value, covering
    # every stored category including ones with no column of their own.
    values: Optional[Dict[str, float]] = None

class RankingsOverTimeResponse(LiveAware):
    data: List[TeamTimeSeriesPoint]
    # Stat sources only: the league's scored categories, in the league's order,
    # and those where a lower value is better (e.g. TO). Empty when unknown.
    categories: List[str] = []
    reverse_categories: List[str] = []
    # While tonight is live: one point per team for tonight, drawn dashed and
    # never stored; ESPN's update replaces it with a stored point. Absent otherwise.
    live_points: Optional[List[TeamTimeSeriesPoint]] = None
    omit_when_none: ClassVar[tuple[str, ...]] = ('live', 'live_points')

class DraftPick(BaseModel):
    pick: int
    round: int
    team_id: int
    team_name: str
    player_name: str
    player_id: Optional[int] = None

class DraftReport(BaseModel):
    picks: List[DraftPick]

class RankMover(BaseModel):
    team_id: int
    team_name: str
    category: str
    delta: float


class TeamRankChange(BaseModel):
    """One team's move between the two latest stored scoring periods.
    rank_delta > 0 means it climbed that many places; the category and total
    deltas are roto points (higher is better); gp_delta is the games its
    players played in the latest period. stat_deltas (totals mode only) is
    how much of each counting stat the team added, in the stat's own units
    (e.g. PTS +118); ratio categories such as FG% are left out."""
    team_id: int
    team_name: str
    rank_delta: Optional[int] = None
    total_delta: Optional[float] = None
    gp_delta: Optional[int] = None
    categories: Dict[str, float] = {}
    stat_deltas: Dict[str, float] = {}


class RankChanges(LiveAware):
    """While tonight is live (``live.active``) the moves are tonight's,
    against this morning's official standings; otherwise between the two
    latest stored periods."""
    previous_period: Optional[int] = None
    latest_period: Optional[int] = None
    teams: List[TeamRankChange] = []


class TeamRosterHealth(BaseModel):
    """Counts over the team's rostered players who have a game tonight; the
    five add up to exactly games_tonight."""
    team_id: int
    team_name: str
    games_tonight: int
    available_tonight: int
    probable: int
    questionable: int
    doubtful: int
    out: int


class NightlyRun(BaseModel):
    game_date: date
    rows: int
    # Ledger status for that night: processed, no_games, store_already_ingested, ...
    status: str = ''


class RecapNight(BaseModel):
    """The daily recap's night (GET /league/recap-night)."""
    # The newest night with every part in: its games, its Boom or Bust and the
    # standings with it. None before the first night is.
    night: Optional[NightlyRun] = None
    # The newest night in the nightly ledger. Newer than ``night`` while that
    # night is still being finished.
    newest: Optional[NightlyRun] = None


class TodayHub(LiveAware):
    slate_date: Optional[date] = None
    games_count: int = 0
    movers: List[RankMover] = []
    roster_health: List[TeamRosterHealth] = []
    last_nightly: Optional[NightlyRun] = None
    # While tonight is live: movers against this morning's official standings
    # (the Rank movers "Tonight" view). ``movers`` stays day over day. Absent otherwise.
    tonight_movers: Optional[List[RankMover]] = None
    omit_when_none: ClassVar[tuple[str, ...]] = ('live', 'tonight_movers')
