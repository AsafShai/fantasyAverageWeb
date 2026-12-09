from typing import Literal, Optional

from pydantic import BaseModel


RegressionMode = Literal['season', 'form']


class RegressionStatItem(BaseModel):
    """Field meanings shift with the request's mode — the shape is shared so one
    table can render both. mode=season: current_pct is season-to-date, baseline_pct
    is prior seasons only, attempts_per_game is season volume, drift_score is the
    volume-weighted drift. mode=form: current_pct is the window only, baseline_pct
    excludes the window, attempts_per_game is window volume, drift_score is |z|."""
    stat: Literal['3P%', 'FT%', 'FG%']
    current_pct: float
    baseline_pct: float
    dev: float
    attempts_per_game: float
    drift_score: float
    window_pct: Optional[float] = None  # None when the window holds no attempts
    window_attempts: int = 0  # sample behind window_pct — small means treat it loosely
    z: Optional[float] = None  # two-proportion z of dev; mode=form only
    # mode=season only (Shooting Breakdown plan). None in mode=form.
    made: Optional[int] = None  # season makes behind current_pct
    attempts: Optional[int] = None  # season attempts behind current_pct
    sigma: Optional[float] = None  # luck test: dev in units of the spread luck gives for this many attempts
    baseline_adjusted: bool = False  # FG%: baseline_pct re-weighted to this season's mix of 2s and 3s
    baseline_plain_pct: Optional[float] = None  # FG%: the plain prior FG% before that adjustment
    shot_making: Optional[float] = None  # FG%: eFG% minus expected eFG% (ESPN shots), eFG points
    shot_making_sigma: Optional[float] = None  # FG%: the same luck test for shot_making
    xefg_change: Optional[float] = None  # FG%: expected eFG% this season minus last (+ easier shots)


class RegressionPlayerGroup(BaseModel):
    player_id: int
    player_name: str
    pro_team: str
    position: str
    fantasy_status: str  # owning team name, or 'FA'
    games_last_15d: int
    stats: list[RegressionStatItem]


class RegressionResponse(BaseModel):
    items: list[RegressionPlayerGroup]
    window_days: int
    baseline_seasons: int
    mode: RegressionMode
    last_updated: str
    # Eligibility gates, echoed so an empty table can say what it is waiting for.
    # min_season_attempts applies to mode=season (per stat, this season to date);
    # min_window_attempts / min_baseline_attempts apply to mode=form.
    min_season_attempts: dict[str, int]
    min_window_attempts: int
    min_baseline_attempts: int
    normal_range_sigma: float = 1.5  # |sigma| under this is an ordinary luck swing ("Hide normal ups and downs")
    shot_layer: bool = False  # mode=season: shot_making is available (the ESPN shot tables exist and are filled)


class MinutesMoverItem(BaseModel):
    player_id: int
    player_name: str
    pro_team: str
    position: str
    fantasy_status: str  # owning team name, or 'FA'
    games_last_15d: int
    season_mpg: float
    l5_mpg: float
    delta_mpg: float
    season_gp: int
    window_gp: int  # games in the last-5 window; can be < 5 for sparse history
    low_sample: bool  # window_gp < 5 — L5 average is a partial window


class MinutesResponse(BaseModel):
    items: list[MinutesMoverItem]
    window_days: int
    last_updated: str
    # eligibility gates, echoed so an empty table can say what it is waiting for
    min_season_gp: int
    min_window_gp: int


class UsageRoleItem(BaseModel):
    player_id: int
    player_name: str
    pro_team: str
    position: str
    fantasy_status: str  # owning team name, or 'FA'
    games_last_15d: int
    season_usg: float
    l5_usg: float
    delta_usg: float
    season_mpg: float
    l5_mpg: float
    delta_mpg: float
    season_gp: int
    window_gp: int
    role_badge: Optional[str] = None  # 'Role ↑' / 'Minutes ↑' / 'Usage ↑' / mirrored ↓, or None


class UsageResponse(BaseModel):
    items: list[UsageRoleItem]
    window_days: int
    last_updated: str
    # eligibility gates, echoed so an empty table can say what it is waiting for
    min_season_gp: int
    min_window_gp: int


CountingCategory = Literal['PTS', 'REB', 'AST', '3PM', 'STL', 'BLK', 'TO']


class CategoryStatItem(BaseModel):
    """One counting category for one player: window per-game average vs the
    season's (window included, like Minutes Movers). flagged means the change,
    up or down, reached the category's min_delta."""
    cat: CountingCategory
    season_avg: float
    window_avg: float
    delta: float
    flagged: bool


class CategoryMoverItem(BaseModel):
    player_id: int
    player_name: str
    pro_team: str
    position: str
    fantasy_status: str  # owning team name, or 'FA'
    games_last_15d: int
    season_gp: int
    window_gp: int
    season_mpg: float
    window_mpg: float
    low_sample: bool
    stats: list[CategoryStatItem]  # every supported category, flagged or not


class CategoryResponse(BaseModel):
    items: list[CategoryMoverItem]  # only players with at least one flagged category
    window_days: int
    last_updated: str
    # this league's scoring categories / reverse-scored ones, so the page can
    # show only what the league counts and colour TO the right way round
    league_categories: list[str]
    reverse_categories: list[str]
    # eligibility gates, echoed so the page can state them
    min_season_gp: int
    min_window_gp: int
    min_delta: dict[str, float]


class GameLogEntry(BaseModel):
    game_date: str
    matchup: str
    min: float
    usg: float
    fgm: int
    fga: int
    ftm: int
    fta: int
    fg3m: int
    fg3a: int
    pts: int = 0
    reb: int = 0
    ast: int = 0
    stl: int = 0
    blk: int = 0
    tov: int = 0


class GameLogResponse(BaseModel):
    player_id: int
    player_name: str
    season: str
    window_days: int
    window_start: str
    season_gp: int
    season_mpg: float
    season_usg: float
    season_pct: dict[str, float]  # '3P%' | 'FT%' | 'FG%' -> season-to-date pct
    baseline_pct: dict[str, float]  # same keys -> prior-season baseline pct
    league_pct: dict[str, float]  # same keys -> league-wide pct this season
    league_usg: Optional[float] = None  # minutes-weighted league USG%, ~20 by construction
    baseline_seasons: int
    games: list[GameLogEntry]


# --- Shooting Breakdown (player page) -----------------------------------------

ShotZoneKey = Literal['rim', 'smr', 'lmr', 'c3', 'ab3']


class ShootingBaselineLine(BaseModel):
    """One Baseline choice for one stat."""
    baseline_seasons: int  # 2 = prior 2 seasons, 1 = last season only
    pct: Optional[float] = None  # None: no prior attempts
    plain_pct: Optional[float] = None  # FG%: prior FG% before the mix adjustment
    adjusted: bool = False  # FG%: pct re-weighted to this season's mix of 2s and 3s
    attempts: int = 0  # prior attempts behind it
    enough: bool = False  # meets the board's minimum prior attempts
    sigma: Optional[float] = None  # luck test of the season % against pct
    normal_low: Optional[float] = None  # pct ± 1.5σ of luck for this season's attempts
    normal_high: Optional[float] = None


class ShootingStatLine(BaseModel):
    stat: Literal['FG%', 'FT%', '3P%']
    made: int
    attempts: int
    pct: Optional[float] = None  # None without attempts
    attempts_per_game: float
    min_attempts: int  # the board's minimum for this season; fewer = read loosely
    baselines: list[ShootingBaselineLine]


class ShotTypeLine(BaseModel):
    kind: str  # 'Layup', 'Catch-and-shoot', ..., 'Other'
    made: list[int]  # [last season, this season]
    attempts: list[int]
    league_pct: Optional[float] = None  # the league's % on this type in this area, this season


class ShotZoneLine(BaseModel):
    key: ShotZoneKey
    made: list[int]  # [last season, this season]
    attempts: list[int]
    league_pct: Optional[float] = None  # the league's FG% in this area, this season
    types: list[ShotTypeLine]


class ShotQualityLine(BaseModel):
    season: str
    attempts: int
    efg: Optional[float] = None
    xefg: Optional[float] = None  # expected eFG%: league make rate for the same area and distance, his own shots left out
    shot_making: Optional[float] = None  # efg - xefg
    shot_making_sigma: Optional[float] = None


class ShotLayer(BaseModel):
    """ESPN play-by-play part. Index 0 = last season, 1 = this season."""
    seasons: list[str]
    games: list[int]  # games played (box scores), for "a game" columns
    zones: list[ShotZoneLine]
    threes: list[ShotTypeLine]  # threes by type: catch-and-shoot, off the dribble
    quality: list[ShotQualityLine]
    fg_last: Optional[float] = None  # box-score FG%, last season
    fg_now: Optional[float] = None  # box-score FG%, this season
    mix_effect: Optional[float] = None  # FG% points of the change that come from which shots he took (this season's area mix at last season's area FG%); the rest is how many went in
    points: list[list[int]]  # this season's shots as [x, y, made, three] (ESPN feet; made and three are 0/1)


class ShootingBreakdownResponse(BaseModel):
    player_id: int
    player_name: str
    season: str
    as_of: str
    games: int
    normal_range_sigma: float
    stats: list[ShootingStatLine]
    shots: Optional[ShotLayer] = None  # None until the shot tables exist and hold his shots
    # The page's time frame (season, last_night, last_7, last_15, last_30, custom) and
    # the dates it covers, inclusive. Outside 'season', `games`, `stats` and this
    # season's side of `shots` cover only those dates; last season stays whole.
    time_period: str = 'season'
    period_start: Optional[str] = None
    period_end: Optional[str] = None
