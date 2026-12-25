import asyncio
import logging
import math
from collections import OrderedDict
from datetime import date, datetime, timedelta
from typing import Any, Optional

import numpy as np
import polars as pl

from app.config import settings
from app.models.player import StatTimePeriod
from app.models.trend_models import (
    CategoryMoverItem,
    CategoryResponse,
    CategoryStatItem,
    GameLogEntry,
    GameLogResponse,
    MinutesMoverItem,
    MinutesResponse,
    RegressionMode,
    RegressionPlayerGroup,
    RegressionResponse,
    RegressionStatItem,
    ShootingBreakdownResponse,
    UsageResponse,
    UsageRoleItem,
)
from app.services import player_box_store
from app.services import shooting_breakdown as sbd
from app.services.db_service import DBService
from app.services.player_service import espn_season_string, get_season_anchor_date
from app.services.shooting_luck import NORMAL_RANGE_SIGMA, luck_sigma, mix_adjusted_fg_baseline
from app.services.shot_store import ShotStore
from app.utils import data_generation, pdcompat
from app.utils.name_matching import resolve_join_key

logger = logging.getLogger(__name__)


def _rows(df: Optional[pl.DataFrame]):
    """Row dicts (what iterrows' Series were used for: ``row[col]`` / ``row.get``)."""
    return [] if df is None else df.iter_rows(named=True)


def _usg_values(df: pl.DataFrame) -> np.ndarray:
    """USG% of every row (one player-game), 0 where he had no minutes or his
    team no possessions. Whole columns at once: a season is thousands of rows,
    and this runs on the event loop."""
    if df.is_empty():
        return np.empty(0, dtype=np.float64)
    p_min, p_fga, p_fta, p_tov, t_fga, t_fta, t_tov, t_min = (
        pdcompat.as_float(df[col])
        for col in ('p_min', 'p_fga', 'p_fta', 'p_tov', 't_fga', 't_fta', 't_tov', 't_min')
    )
    denom = p_min * (t_fga + 0.44 * t_fta + t_tov)
    numerator = 100 * (p_fga + 0.44 * p_fta + p_tov) * (t_min / 5)
    return np.divide(numerator, denom, out=np.zeros_like(denom), where=denom != 0)


def _player_windows(games_df: pl.DataFrame, read_columns, window_start, min_season_gp: int):
    """Per player with enough games, by ascending player_id: (player_id,
    player_name, season_gp, window_gp, season means, window means), the means
    being of each column ``read_columns()`` returns (one value per row of
    ``games_df``; only read when some player has the games).

    One sort and array slices rather than a sub-frame per player. Each player's
    values are still added as one run in the frame's row order, so the means
    are bit-identical to pdcompat.nanmean over his rows alone."""
    ids = games_df['player_id'].to_numpy()
    order = np.argsort(ids, kind='stable')
    ids = ids[order]
    in_window = (games_df['game_date'] >= window_start).to_numpy()[order]
    players, starts, season_gps = np.unique(ids, return_index=True, return_counts=True)
    window_ids = ids[in_window]
    window_starts = np.searchsorted(window_ids, players, side='left')
    window_gps = np.searchsorted(window_ids, players, side='right') - window_starts
    eligible = np.flatnonzero((season_gps >= min_season_gp) & (window_gps >= MIN_WINDOW_GP))
    if not eligible.size:
        return

    names = games_df['player_name'].to_list()
    # Contiguous along each column, which is what keeps NumPy's order of addition.
    season = np.ascontiguousarray(np.stack(read_columns())[:, order])
    window = np.ascontiguousarray(season[:, in_window])
    for player_id, start, season_gp, window_start_row, window_gp in zip(*(
        a[eligible].tolist() for a in (players, starts, season_gps, window_starts, window_gps)
    )):
        yield (
            player_id,
            str(names[order[start]]),
            season_gp,
            window_gp,
            pdcompat.nanmean_rows(season[:, start:start + season_gp]),
            pdcompat.nanmean_rows(window[:, window_start_row:window_start_row + window_gp]),
        )


DRIFT_THRESHOLD = 0.35  # makes/g-equivalent, provisional — see trends_page_plan.md
DEFAULT_RECENCY_WINDOW_DAYS = 15
VALID_RECENCY_WINDOWS_DAYS = (7, 15, 30)
MIN_RECENCY_WINDOW_DAYS = 5
MAX_RECENCY_WINDOW_DAYS = 60
# Responses built with ESPN's player list (team, fantasy owner, status) keep
# their 6h cadence. What is read from the database (box scores) is kept until
# the next box-score write, or the data generations' safety cap: a read after
# five idle minutes wakes the scale-to-zero database.
_TREND_CACHE_TTL = timedelta(hours=6)
# An empty read is what a failed one returns too (or no games yet): what was
# kept while one came back is read again this soon, not a day later.
_EMPTY_READ_MAX_AGE = timedelta(minutes=5)
_TREND_DATA_MAX_AGE = timedelta(seconds=data_generation.MAX_AGE_S)

# current_min_att / baseline_min_att: sample-size gates below which a pct is
# too noisy to trust (plan's volume gates), independent of drift_score.
# baseline_min_att is stated per baseline season and multiplied by how many
# seasons the baseline spans — a 1-season baseline has half the attempts.
_STAT_SPECS = {
    '3P%': {'att': 'fg3a', 'mk': 'fg3m', 'pct': 'fg3_pct', 'current_min_att': 40, 'baseline_min_att_per_season': 75},
    'FT%': {'att': 'fta', 'mk': 'ftm', 'pct': 'ft_pct', 'current_min_att': 40, 'baseline_min_att_per_season': 75},
    'FG%': {'att': 'fga', 'mk': 'fgm', 'pct': 'fg_pct', 'current_min_att': 100, 'baseline_min_att_per_season': 150},
}

DEFAULT_BASELINE_SEASONS = 2
# 0 = no prior seasons, so mode='form' judges the window against this season
# alone. Meaningless for mode='season', which has nothing left to compare to —
# the service coerces it back to the default there.
VALID_BASELINE_SEASONS = (0, 1, 2)
DEFAULT_FORM_BASELINE_SEASONS = 0

DEFAULT_REGRESSION_MODE: RegressionMode = 'season'

# mode='form' gates. The z gate replaces a fixed attempt threshold: the same
# percentage-point gap is noise on 13 attempts and signal on 90, and free throws
# and field goals self-calibrate without a per-stat number to tune.
FORM_MIN_WINDOW_ATT = 10
FORM_MIN_BASELINE_ATT = 50
FORM_MIN_ABS_Z = 1.5


def _season_baseline_pct(stat_name: str, spec: dict, current_row, baseline_row) -> tuple[float, bool]:
    """mode='season' Baseline: the prior %, and for FG% the prior 2P% and 3P% on
    this season's mix of twos and threes (Dec 8 decision). (pct, adjusted)."""
    plain = float(baseline_row[spec['pct']]) * 100
    if stat_name != 'FG%':
        return plain, False
    adjusted = mix_adjusted_fg_baseline(
        float(baseline_row['fgm']), float(baseline_row['fga']),
        float(baseline_row['fg3m']), float(baseline_row['fg3a']),
        float(current_row['fga']), float(current_row['fg3a']),
    )
    return (plain, False) if adjusted is None else (adjusted, True)


def _season_outlier_stat(
    stat_name: str,
    spec: dict,
    current_row,
    baseline_row,
    window_row,
    gp,
    baseline_seasons: int,
) -> Optional[RegressionStatItem]:
    """mode='season': this season to date vs prior seasons only."""
    current_att = current_row[spec['att']]
    baseline_att = baseline_row[spec['att']]
    min_baseline_att = spec['baseline_min_att_per_season'] * baseline_seasons
    if current_att < spec['current_min_att'] or baseline_att < min_baseline_att:
        return None
    current_pct = float(current_row[spec['pct']]) * 100
    baseline_pct, adjusted = _season_baseline_pct(stat_name, spec, current_row, baseline_row)
    dev = current_pct - baseline_pct
    attempts_per_game = float(current_att / gp) if gp else 0.0
    drift_score = attempts_per_game * abs(dev) / 100
    if drift_score < DRIFT_THRESHOLD:
        return None
    window_att = int(window_row[spec['att']]) if window_row is not None else 0
    return RegressionStatItem(
        stat=stat_name,
        current_pct=current_pct,
        baseline_pct=baseline_pct,
        dev=dev,
        attempts_per_game=attempts_per_game,
        drift_score=drift_score,
        window_pct=float(window_row[spec['pct']]) * 100 if window_att else None,
        window_attempts=window_att,
        made=int(current_row[spec['mk']]),
        attempts=int(current_att),
        sigma=luck_sigma(current_pct, baseline_pct, float(current_att)),
        baseline_adjusted=adjusted,
        baseline_plain_pct=float(baseline_row[spec['pct']]) * 100 if adjusted else None,
    )


def _shot_making_by_player(quality_df: Optional[pl.DataFrame], seasons: list[str]) -> dict[int, dict]:
    """player_shot_quality rows -> {player_id: shot_making, shot_making_sigma,
    xefg_change} for the board's FG% rows. seasons = [last, this]."""
    if quality_df is None or quality_df.is_empty():
        return {}
    rows: dict[str, dict[int, dict]] = {s: {} for s in seasons}
    for r in quality_df.iter_rows(named=True):
        if r['season'] in rows:
            rows[r['season']][int(r['espn_player_id'])] = r
    out: dict[int, dict] = {}
    for pid, now in rows[seasons[1]].items():
        line = sbd.quality_line(seasons[1], now)
        if line.shot_making is None:
            continue
        prev = sbd.quality_line(seasons[0], rows[seasons[0]].get(pid))
        out[pid] = {
            'shot_making': line.shot_making,
            'shot_making_sigma': line.shot_making_sigma,
            'xefg_change': line.xefg - prev.xefg if prev.xefg is not None and line.xefg is not None else None,
        }
    return out


def _form_stat(
    stat_name: str,
    spec: dict,
    current_row,
    baseline_row,
    window_row,
) -> Optional[RegressionStatItem]:
    """mode='form': the recency window vs a baseline of prior seasons plus this
    season before the window. The baseline shares no games with the window, so the
    two-proportion z-test below is valid — comparing the window against the whole
    season would compare a part to a whole containing it and shrink every gap."""
    att_win = int(window_row[spec['att']])
    mk_win = int(window_row[spec['mk']])
    att_pre = int(current_row[spec['att']]) - att_win
    mk_pre = int(current_row[spec['mk']]) - mk_win
    att_prior = int(baseline_row[spec['att']]) if baseline_row is not None else 0
    mk_prior = int(baseline_row[spec['mk']]) if baseline_row is not None else 0

    att_base = att_prior + att_pre
    mk_base = mk_prior + mk_pre
    if att_win < FORM_MIN_WINDOW_ATT or att_base < FORM_MIN_BASELINE_ATT:
        return None

    form_pct = mk_win / att_win * 100
    baseline_pct = mk_base / att_base * 100
    gap = form_pct - baseline_pct

    pooled = (mk_win + mk_base) / (att_win + att_base)
    se = math.sqrt(pooled * (1 - pooled) * (1 / att_win + 1 / att_base)) * 100
    if se <= 0:
        return None
    z = gap / se
    if abs(z) < FORM_MIN_ABS_Z:
        return None

    window_gp = int(window_row['gp'])
    return RegressionStatItem(
        stat=stat_name,
        current_pct=form_pct,
        baseline_pct=baseline_pct,
        dev=gap,
        attempts_per_game=att_win / window_gp if window_gp else 0.0,
        drift_score=abs(z),
        window_pct=form_pct,
        window_attempts=att_win,
        z=z,
    )


def compute_regression_groups(
    current_df: pl.DataFrame,
    baseline_df: pl.DataFrame,
    games_last_15d: dict[int, int],
    players_df: pl.DataFrame,
    baseline_seasons: int = DEFAULT_BASELINE_SEASONS,
    window_df: Optional[pl.DataFrame] = None,
    mode: RegressionMode = DEFAULT_REGRESSION_MODE,
    shot_making: Optional[dict[int, dict]] = None,
) -> list[RegressionPlayerGroup]:
    """Pure calc: shooting deviation -> gated, player-grouped items. No DB/network
    access. mode='season' ranks season-vs-history outliers; mode='form' ranks
    significant hot/cold stretches inside the recency window."""
    if current_df.is_empty():
        return []
    if mode == 'season' and baseline_df.is_empty():
        return []

    espn_by_name = {
        resolve_join_key(str(row.get('Name', ''))): row
        for row in _rows(players_df)
    }
    baseline_by_id = (
        {int(r['player_id']): r for r in _rows(baseline_df)}
        if not baseline_df.is_empty() else {}
    )
    window_by_id = (
        {int(r['player_id']): r for r in _rows(window_df)}
        if window_df is not None and not window_df.is_empty() else {}
    )

    groups: list[RegressionPlayerGroup] = []
    for current_row in _rows(current_df):
        player_id = int(current_row['player_id'])
        baseline_row = baseline_by_id.get(player_id)
        window_row = window_by_id.get(player_id)
        if mode == 'season' and baseline_row is None:
            continue  # no prior seasons (rookie) -> nothing to deviate from
        if mode == 'form' and window_row is None:
            continue  # no games in the window -> no current form to judge

        gp = current_row['gp']
        stats: list[RegressionStatItem] = []
        for stat_name, spec in _STAT_SPECS.items():
            item = (
                _form_stat(stat_name, spec, current_row, baseline_row, window_row)
                if mode == 'form'
                else _season_outlier_stat(
                    stat_name, spec, current_row, baseline_row, window_row, gp, baseline_seasons
                )
            )
            if item is not None:
                if mode == 'season' and stat_name == 'FG%' and shot_making and player_id in shot_making:
                    item = item.model_copy(update=shot_making[player_id])
                stats.append(item)

        if not stats:
            continue

        player_name = str(current_row['player_name'])
        espn_row = espn_by_name.get(resolve_join_key(player_name))
        if espn_row is None:
            logger.warning(f"No ESPN roster match for '{player_name}' - skipped from Shooting Regression")
            continue

        stats.sort(key=(lambda s: s.drift_score) if mode == 'form' else (lambda s: abs(s.dev)), reverse=True)
        fantasy_team_name = espn_row.get('fantasy_team_name')
        position = str(espn_row.get('Positions', 'Unknown')).split(',')[0].strip() or 'Unknown'

        groups.append(RegressionPlayerGroup(
            player_id=player_id,
            player_name=player_name,
            pro_team=str(espn_row.get('Pro Team', 'Unknown')),
            position=position,
            fantasy_status=fantasy_team_name if isinstance(fantasy_team_name, str) and fantasy_team_name else 'FA',
            games_last_15d=games_last_15d.get(player_id, 0),
            stats=stats,
        ))

    groups.sort(key=lambda g: max(s.drift_score for s in g.stats), reverse=True)
    return groups


# Default season-games gate for Minutes / Usage / Categories. The service reads
# settings.trends_min_season_gp (env TRENDS_MIN_SEASON_GP, default 10) and
# passes it in; the pure functions fall back to this when called directly.
MIN_SEASON_GP = 10
MIN_WINDOW_GP = 2
LOW_SAMPLE_GP = 3  # window_gp below this -> "partial" badge, regardless of window_days


def compute_minutes_movers(
    season_df: pl.DataFrame,
    window_df: pl.DataFrame,
    games_last_15d: dict[int, int],
    players_df: pl.DataFrame,
    min_season_gp: int = MIN_SEASON_GP,
) -> list[MinutesMoverItem]:
    """Pure calc: season MPG vs MPG within the recency window (window_df is
    already date-bounded by the caller) -> eligibility-gated, player-level
    minutes movers. No DB/network access."""
    if season_df.is_empty() or window_df.is_empty():
        return []

    espn_by_name = {
        resolve_join_key(str(row.get('Name', ''))): row
        for row in _rows(players_df)
    }
    window_by_id = {int(r['player_id']): r for r in _rows(window_df)}

    items: list[MinutesMoverItem] = []
    for season_row in _rows(season_df):
        player_id = int(season_row['player_id'])
        window_row = window_by_id.get(player_id)
        if window_row is None:
            continue

        season_gp = int(season_row['gp'])
        window_gp = int(window_row['gp'])
        if season_gp < min_season_gp or window_gp < MIN_WINDOW_GP:
            continue

        player_name = str(season_row['player_name'])
        espn_row = espn_by_name.get(resolve_join_key(player_name))
        if espn_row is None:
            logger.warning(f"No ESPN roster match for '{player_name}' - skipped from Minutes Movers")
            continue

        season_mpg = season_row['min'] / season_gp if season_gp else 0.0
        window_mpg = window_row['min'] / window_gp if window_gp else 0.0
        fantasy_team_name = espn_row.get('fantasy_team_name')
        position = str(espn_row.get('Positions', 'Unknown')).split(',')[0].strip() or 'Unknown'

        items.append(MinutesMoverItem(
            player_id=player_id,
            player_name=player_name,
            pro_team=str(espn_row.get('Pro Team', 'Unknown')),
            position=position,
            fantasy_status=fantasy_team_name if isinstance(fantasy_team_name, str) and fantasy_team_name else 'FA',
            games_last_15d=games_last_15d.get(player_id, 0),
            season_mpg=season_mpg,
            l5_mpg=window_mpg,
            delta_mpg=window_mpg - season_mpg,
            season_gp=season_gp,
            window_gp=window_gp,
            low_sample=window_gp < LOW_SAMPLE_GP,
        ))

    items.sort(key=lambda i: abs(i.delta_mpg), reverse=True)
    return items


ROLE_MPG_THRESHOLD = 4.0
ROLE_USG_THRESHOLD = 2.0
USAGE_ONLY_THRESHOLD = 3.0


def classify_role_badge(delta_mpg: float, delta_usg: float) -> Optional[str]:
    """Role classification per trends_page_plan.md Section 2. Role beats
    Minutes/Usage-only when both cross their threshold together."""
    if delta_mpg >= ROLE_MPG_THRESHOLD and delta_usg >= ROLE_USG_THRESHOLD:
        return 'Role ↑'
    if delta_mpg >= ROLE_MPG_THRESHOLD:
        return 'Minutes ↑'
    if delta_usg >= USAGE_ONLY_THRESHOLD:
        return 'Usage ↑'
    if delta_mpg <= -ROLE_MPG_THRESHOLD and delta_usg <= -ROLE_USG_THRESHOLD:
        return 'Role ↓'
    if delta_mpg <= -ROLE_MPG_THRESHOLD:
        return 'Minutes ↓'
    if delta_usg <= -USAGE_ONLY_THRESHOLD:
        return 'Usage ↓'
    return None


def compute_usage_role(
    games_df: pl.DataFrame,
    games_last_15d: dict[int, int],
    players_df: pl.DataFrame,
    window_start,
    min_season_gp: int = MIN_SEASON_GP,
) -> list[UsageRoleItem]:
    """Pure calc: per-game USG% (never from summed totals) averaged over
    season vs the recency window (games with game_date >= window_start),
    combined with the same minutes delta as Minutes Movers, to classify role
    changes. No DB/network access."""
    if games_df.is_empty():
        return []

    espn_by_name = {
        resolve_join_key(str(row.get('Name', ''))): row
        for row in _rows(players_df)
    }

    items: list[UsageRoleItem] = []

    def columns():
        return [_usg_values(games_df), pdcompat.as_float(games_df['p_min'])]

    for player_id, player_name, season_gp, window_gp, season, window in _player_windows(
        games_df, columns, window_start, min_season_gp
    ):
        espn_row = espn_by_name.get(resolve_join_key(player_name))
        if espn_row is None:
            logger.warning(f"No ESPN roster match for '{player_name}' - skipped from Usage & Role")
            continue

        season_usg, season_mpg = season
        l5_usg, l5_mpg = window
        delta_usg = l5_usg - season_usg
        delta_mpg = l5_mpg - season_mpg

        fantasy_team_name = espn_row.get('fantasy_team_name')
        position = str(espn_row.get('Positions', 'Unknown')).split(',')[0].strip() or 'Unknown'

        items.append(UsageRoleItem(
            player_id=int(player_id),
            player_name=player_name,
            pro_team=str(espn_row.get('Pro Team', 'Unknown')),
            position=position,
            fantasy_status=fantasy_team_name if isinstance(fantasy_team_name, str) and fantasy_team_name else 'FA',
            games_last_15d=games_last_15d.get(int(player_id), 0),
            season_usg=season_usg,
            l5_usg=l5_usg,
            delta_usg=delta_usg,
            season_mpg=season_mpg,
            l5_mpg=l5_mpg,
            delta_mpg=delta_mpg,
            season_gp=season_gp,
            window_gp=window_gp,
            role_badge=classify_role_badge(delta_mpg, delta_usg),
        ))

    items.sort(key=lambda i: abs(i.delta_usg), reverse=True)
    return items


# Category Movers. Column in the per-game frame for each counting category.
_CATEGORY_COLUMNS = {
    'PTS': 'pts',
    'REB': 'reb',
    'AST': 'ast',
    '3PM': 'fg3m',
    'STL': 'stl',
    'BLK': 'blk',
    'TO': 'p_tov',
}
# Smallest per-game change (window vs season, either direction) for a category
# to list a player. Provisional, like DRIFT_THRESHOLD: tune once there's data.
CATEGORY_MIN_DELTA = {
    'PTS': 3.0,
    'REB': 1.5,
    'AST': 1.2,
    '3PM': 0.6,
    'STL': 0.4,
    'BLK': 0.4,
    'TO': 0.6,
}


def _category_stat(cat: str, season_avg: float, window_avg: float) -> CategoryStatItem:
    """Window per-game mean vs season per-game mean (window included), like
    Minutes Movers. Flagged when the change, up or down, reaches the
    category's minimum."""
    delta = window_avg - season_avg
    return CategoryStatItem(
        cat=cat,
        season_avg=season_avg,
        window_avg=window_avg,
        delta=delta,
        flagged=abs(delta) >= CATEGORY_MIN_DELTA[cat],
    )


def compute_category_movers(
    games_df: pl.DataFrame,
    games_last_15d: dict[int, int],
    players_df: pl.DataFrame,
    window_start,
    min_season_gp: int = MIN_SEASON_GP,
) -> list[CategoryMoverItem]:
    """Pure calc: per-game counting stats -> per-player category changes over
    the recency window, same games gates as Minutes Movers / Usage & Role. Only
    players with at least one flagged category are returned; each carries every
    category so the page can show the full line. No DB/network access."""
    if games_df.is_empty():
        return []

    espn_by_name = {
        resolve_join_key(str(row.get('Name', ''))): row
        for row in _rows(players_df)
    }

    items: list[CategoryMoverItem] = []

    def columns():
        return [pdcompat.as_float(games_df[col]) for col in (*_CATEGORY_COLUMNS.values(), 'p_min')]

    for player_id, player_name, season_gp, window_gp, season, window in _player_windows(
        games_df, columns, window_start, min_season_gp
    ):
        *season_avgs, season_mpg = season
        *window_avgs, window_mpg = window
        stats = [
            _category_stat(cat, season_avg, window_avg)
            for cat, season_avg, window_avg in zip(_CATEGORY_COLUMNS, season_avgs, window_avgs)
        ]
        if not any(s.flagged for s in stats):
            continue

        espn_row = espn_by_name.get(resolve_join_key(player_name))
        if espn_row is None:
            logger.warning(f"No ESPN roster match for '{player_name}' - skipped from Category Movers")
            continue

        fantasy_team_name = espn_row.get('fantasy_team_name')
        position = str(espn_row.get('Positions', 'Unknown')).split(',')[0].strip() or 'Unknown'
        items.append(CategoryMoverItem(
            player_id=int(player_id),
            player_name=player_name,
            pro_team=str(espn_row.get('Pro Team', 'Unknown')),
            position=position,
            fantasy_status=fantasy_team_name if isinstance(fantasy_team_name, str) and fantasy_team_name else 'FA',
            games_last_15d=games_last_15d.get(int(player_id), 0),
            season_gp=season_gp,
            window_gp=window_gp,
            season_mpg=season_mpg,
            window_mpg=window_mpg,
            low_sample=window_gp < LOW_SAMPLE_GP,
            stats=stats,
        ))

    items.sort(key=lambda i: i.player_name)  # the page sorts; this just keeps output stable
    return items


def _pct(makes, attempts) -> float:
    return float(makes) / float(attempts) * 100 if attempts else 0.0


def _player_row(df: Optional[pl.DataFrame], player_id: int, id_col: str = 'player_id') -> Optional[dict]:
    """One player's row of an aggregate frame, or None."""
    if df is None or df.is_empty() or id_col not in df.columns:
        return None
    rows = df.filter(pl.col(id_col) == player_id)
    return None if rows.is_empty() else rows.row(0, named=True)


def _player_pct_map(df: pl.DataFrame, player_id: int) -> dict[str, float]:
    """Attempt-weighted 3P%/FT%/FG% for one player out of an
    aggregate_shooting_by_player frame. Empty dict if the player isn't in it
    (rookie, or no prior-season rows)."""
    if df.is_empty():
        return {}
    rows = df.filter(pl.col('player_id') == player_id)
    if rows.is_empty():
        return {}
    row = rows.row(0, named=True)
    return {name: float(row[spec['pct']]) * 100 for name, spec in _STAT_SPECS.items()}


def _league_pct_map(df: pl.DataFrame) -> dict[str, float]:
    """League-wide 3P%/FT%/FG% from an aggregate_shooting_by_player frame:
    every player's makes over every player's attempts. Answers 'is this player
    hurting the category', which his own history cannot."""
    if df.is_empty():
        return {}
    out: dict[str, float] = {}
    for name, spec in _STAT_SPECS.items():
        att = int(pdcompat.nansum(df[spec['att']]))
        if att:
            out[name] = int(pdcompat.nansum(df[spec['mk']])) / att * 100
    return out


def _season_baseline_pct_map(baseline_df: pl.DataFrame, player_id: int, games_df: pl.DataFrame) -> dict[str, float]:
    """mode='season' baseline for the chart's reference line: the board's
    Baseline, FG% on this season's mix of 2s and 3s included."""
    out = _player_pct_map(baseline_df, player_id)
    if 'FG%' not in out or games_df.is_empty():
        return out
    row = baseline_df.filter(pl.col('player_id') == player_id).row(0, named=True)
    adjusted = mix_adjusted_fg_baseline(
        float(row['fgm']), float(row['fga']), float(row['fg3m']), float(row['fg3a']),
        float(pdcompat.nansum(games_df['fga'])), float(pdcompat.nansum(games_df['fg3a'])),
    )
    if adjusted is not None:
        out['FG%'] = adjusted
    return out


def _form_baseline_pct(
    baseline_df: pl.DataFrame,
    games_df: pl.DataFrame,
    player_id: int,
    window_start,
) -> dict[str, float]:
    """mode='form' baseline for the chart's reference line: prior seasons pooled
    with this season's games before the window. Excludes the window itself so the
    line the chart draws is the one the table's z-score was computed against."""
    prior = baseline_df.filter(pl.col('player_id') == player_id) if not baseline_df.is_empty() else baseline_df
    prior_row = prior.row(0, named=True) if not prior.is_empty() else None
    pre = games_df.filter(pl.col('game_date') < window_start)

    out: dict[str, float] = {}
    for name, spec in _STAT_SPECS.items():
        mk = int(pdcompat.nansum(pre[spec['mk']]))
        att = int(pdcompat.nansum(pre[spec['att']]))
        if prior_row is not None:
            mk += int(prior_row[spec['mk']])
            att += int(prior_row[spec['att']])
        if att:
            out[name] = mk / att * 100
    return out


def build_game_log(
    games_df: pl.DataFrame,
    player_id: int,
    season: str,
    window_days: int,
    window_start,
    baseline_pct: dict[str, float],
    baseline_seasons: int,
    league_pct: Optional[dict[str, float]] = None,
    league_usg: Optional[float] = None,
) -> GameLogResponse:
    """Pure calc: per-game rows -> chart-ready game log. USG% per game uses the
    same _usg_values as Usage & Role, so the chart's window mean equals the
    table's l5_usg by construction. No DB/network access."""
    usg_series = _usg_values(games_df)
    entries = [
        GameLogEntry(
            game_date=str(row['game_date']),
            matchup=str(row['matchup'] or ''),
            min=float(row['p_min']),
            usg=float(usg_series[i]),
            fgm=int(row['fgm']), fga=int(row['fga']),
            ftm=int(row['ftm']), fta=int(row['fta']),
            fg3m=int(row['fg3m']), fg3a=int(row['fg3a']),
            pts=int(row.get('pts', 0) or 0), reb=int(row.get('reb', 0) or 0),
            ast=int(row.get('ast', 0) or 0), stl=int(row.get('stl', 0) or 0),
            blk=int(row.get('blk', 0) or 0), tov=int(row.get('p_tov', 0) or 0),
        )
        for i, row in enumerate(games_df.iter_rows(named=True))
    ]
    return GameLogResponse(
        player_id=player_id,
        player_name=str(games_df['player_name'][0]),
        season=season,
        window_days=window_days,
        window_start=str(window_start),
        season_gp=len(entries),
        season_mpg=float(pdcompat.nanmean(games_df['p_min'])),
        season_usg=float(pdcompat.nanmean(usg_series)),
        season_pct={
            '3P%': _pct(pdcompat.nansum(games_df['fg3m']), pdcompat.nansum(games_df['fg3a'])),
            'FT%': _pct(pdcompat.nansum(games_df['ftm']), pdcompat.nansum(games_df['fta'])),
            'FG%': _pct(pdcompat.nansum(games_df['fgm']), pdcompat.nansum(games_df['fga'])),
        },
        baseline_pct=baseline_pct,
        league_pct=league_pct or {},
        league_usg=league_usg,
        baseline_seasons=baseline_seasons,
        games=entries,
    )


def _normalize_window_days(window_days: int) -> int:
    return max(MIN_RECENCY_WINDOW_DAYS, min(MAX_RECENCY_WINDOW_DAYS, window_days))


def _normalize_baseline_seasons(baseline_seasons: int, mode: RegressionMode = DEFAULT_REGRESSION_MODE) -> int:
    if baseline_seasons not in VALID_BASELINE_SEASONS:
        return DEFAULT_BASELINE_SEASONS
    if baseline_seasons == 0 and mode != 'form':
        return DEFAULT_BASELINE_SEASONS
    return baseline_seasons


def prior_season_strings(baseline_seasons: int) -> list[str]:
    return [espn_season_string(settings.season_id - n) for n in range(1, baseline_seasons + 1)]


def _shot_seasons() -> list[str]:
    """[last season, this season]: the shot layer compares and pools these two."""
    return [espn_season_string(settings.season_id - 1), espn_season_string(settings.season_id)]


class _TTLLRUCache:
    """OrderedDict-backed cache with a size cap and a per-entry TTL. Reads
    evict on expiry and refresh recency; writes sweep expired entries first
    (cheap, the dict is capped) then evict the least-recently-used entry
    until back under maxsize."""

    def __init__(self, maxsize: int, ttl: timedelta):
        self._maxsize = maxsize
        self._ttl = ttl
        self._data: OrderedDict[Any, tuple[Any, datetime]] = OrderedDict()

    def get(self, key: Any) -> Any:
        entry = self._data.get(key)
        if entry is None:
            return None
        value, expires_at = entry
        if datetime.now() >= expires_at:
            del self._data[key]
            return None
        self._data.move_to_end(key)
        return value

    def set(self, key: Any, value: Any) -> None:
        now = datetime.now()
        expired = [k for k, (_, expires_at) in self._data.items() if now >= expires_at]
        for k in expired:
            del self._data[k]
        self._data[key] = (value, now + self._ttl)
        self._data.move_to_end(key)
        while len(self._data) > self._maxsize:
            self._data.popitem(last=False)

    def clear(self) -> None:
        self._data.clear()


_GAME_LOG_CACHE_MAXSIZE = 64
_BREAKDOWN_CACHE_MAXSIZE = 128


class TrendService:
    def __init__(self):
        self.logger = logging.getLogger(__name__)
        self._db = DBService()
        self._anchor: Optional[date] = None
        self._regression_cache: dict[tuple[int, int, str], dict] = {}
        self._regression_inflight: dict[tuple[int, int, str], asyncio.Future] = {}
        self._minutes_cache: dict[int, dict] = {}
        self._minutes_inflight: dict[int, asyncio.Future] = {}
        self._usage_cache: dict[int, dict] = {}
        self._usage_inflight: dict[int, asyncio.Future] = {}
        self._category_cache: dict[int, dict] = {}
        self._category_inflight: dict[int, asyncio.Future] = {}
        # Box scores only (no ESPN player list): kept as long as the data.
        self._game_log_cache = _TTLLRUCache(maxsize=_GAME_LOG_CACHE_MAXSIZE, ttl=_TREND_DATA_MAX_AGE)
        self._game_log_inflight: dict[tuple, asyncio.Future] = {}
        self._league_cache: dict[str, dict] = {}
        self._league_inflight: dict[str, asyncio.Future] = {}
        self._season_shooting_cache: dict[str, pl.DataFrame] = {}
        self._season_shooting_inflight: dict[str, asyncio.Future] = {}
        self._season_usage_cache: dict[str, pl.DataFrame] = {}
        self._season_usage_inflight: dict[str, asyncio.Future] = {}
        self._baseline_cache: dict[int, pl.DataFrame] = {}
        self._baseline_inflight: dict[int, asyncio.Future] = {}
        # Per-window reads, keyed by the window's first day.
        self._window_shooting_cache: dict[date, pl.DataFrame] = {}
        self._window_shooting_inflight: dict[date, asyncio.Future] = {}
        self._games_since_cache: dict[date, dict[int, int]] = {}
        self._games_since_inflight: dict[date, asyncio.Future] = {}
        # (anchor, box-score generation) the caches above were filled under,
        # and since when: see _sync_anchor.
        self._data_stamp: Optional[tuple] = None
        self._data_since: Optional[datetime] = None
        # A read since then came back empty: see _EMPTY_READ_MAX_AGE.
        self._empty_read = False
        # ESPN shot layer (Shooting Breakdown). A None read (tables not created
        # yet) is not cached, so the layer appears as soon as the migration runs.
        self._shot_quality_cache = _TTLLRUCache(maxsize=4, ttl=_TREND_CACHE_TTL)
        self._shot_league_cache = _TTLLRUCache(maxsize=4, ttl=_TREND_CACHE_TTL)
        self._breakdown_cache = _TTLLRUCache(maxsize=_BREAKDOWN_CACHE_MAXSIZE, ttl=_TREND_CACHE_TTL)
        self._breakdown_inflight: dict[tuple, asyncio.Future] = {}
        # every player's makes/attempts over a player-page time frame that
        # doesn't end on the anchor (custom dates); keyed by (season, start, end)
        self._period_shooting_cache = _TTLLRUCache(maxsize=8, ttl=_TREND_CACHE_TTL)
        self._period_shooting_inflight: dict[tuple, asyncio.Future] = {}

    @property
    def _shots(self) -> ShotStore:
        return ShotStore(self._db)

    @staticmethod
    def _cache_valid(cache: dict, key) -> bool:
        entry = cache.get(key)
        return entry is not None and datetime.now() - entry['ts'] < _TREND_CACHE_TTL

    @staticmethod
    def _cache_preset_response(cache: dict, window_days: int, cache_key, response) -> None:
        if window_days in VALID_RECENCY_WINDOWS_DAYS:
            cache[cache_key] = {'data': response, 'ts': datetime.now()}

    @staticmethod
    async def _coalesced(inflight: dict, key, compute):
        """First caller on `key` runs `compute` and registers its Future so
        concurrent callers on the same key await it instead of issuing a
        duplicate DB round-trip. The finally block must run even when compute()
        raises — otherwise a failed computation leaves its Future registered
        forever and every later caller on that key awaits a permanently-failed
        Future until process restart."""
        existing = inflight.get(key)
        if existing is not None:
            return await existing

        future: asyncio.Future = asyncio.get_running_loop().create_future()
        inflight[key] = future
        try:
            result = await compute()
        except BaseException as exc:
            future.set_exception(exc)
            future.exception()
            raise
        else:
            future.set_result(result)
            return result
        finally:
            inflight.pop(key, None)

    def _sync_anchor(self, anchor: date) -> None:
        """anchor is deliberately not part of any cache key: it advances at
        most once/day, so keying by it would mint a fresh entry every day and
        orphan the previous one instead of ever being reused. Detecting the
        change here and clearing everything anchor-derived in one move gets
        the same correctness without that churn.

        A box-score write that leaves the anchor where it was (a correction)
        clears them the same way, through its data generation, and so does
        the safety cap: everything read from the database is kept until one
        of the three, not on a timer."""
        stamp = (anchor, data_generation.current(data_generation.BOX_SCORES))
        now = datetime.now()
        max_age = _EMPTY_READ_MAX_AGE if self._empty_read else _TREND_DATA_MAX_AGE
        if (self._data_stamp == stamp and self._data_since is not None
                and now - self._data_since < max_age):
            return
        if self._anchor is not None and self._anchor != anchor:
            logger.info(f"Trend anchor date moved {self._anchor} -> {anchor}; clearing trend caches")
        elif self._data_stamp is not None and self._data_stamp != stamp:
            logger.info("Box scores written; clearing trend caches")
        self._data_stamp = stamp
        self._data_since = now
        self._empty_read = False
        self._window_shooting_cache.clear()
        self._games_since_cache.clear()
        self._season_shooting_cache.clear()
        self._season_usage_cache.clear()
        self._baseline_cache.clear()
        self._league_cache.clear()
        self._minutes_cache.clear()
        self._usage_cache.clear()
        self._category_cache.clear()
        self._regression_cache.clear()
        self._game_log_cache.clear()
        self._shot_quality_cache.clear()
        self._shot_league_cache.clear()
        self._breakdown_cache.clear()
        self._period_shooting_cache.clear()
        self._anchor = anchor

    def _unchanged(self, stamp) -> bool:
        """No box-score write and no clearing since ``stamp`` (the
        _data_stamp a computation started under) was taken."""
        return (stamp is not None and stamp == self._data_stamp
                and stamp[1] == data_generation.current(data_generation.BOX_SCORES))

    def _keep(self, cache: dict, key, value, stamp) -> None:
        """Store a database read, unless the data changed while it ran: that
        read may predate the write."""
        if self._unchanged(stamp):
            cache[key] = value

    async def _get_season_shooting(self, season: str, anchor: date) -> pl.DataFrame:
        if season in self._season_shooting_cache:
            return self._season_shooting_cache[season]

        async def _compute():
            stamp = self._data_stamp
            df = await self._db.aggregate_shooting_by_player(
                [season], start=settings.season_start, end=anchor
            )
            self._empty_read |= df.is_empty()
            self._keep(self._season_shooting_cache, season, df, stamp)
            return df

        return await self._coalesced(self._season_shooting_inflight, season, _compute)

    async def _get_season_usage(self, season: str, anchor: date) -> pl.DataFrame:
        if season in self._season_usage_cache:
            return self._season_usage_cache[season]

        async def _compute():
            stamp = self._data_stamp
            df = await player_box_store.usage_components(season, settings.season_start, anchor, self._db)
            self._empty_read |= df.is_empty()
            self._keep(self._season_usage_cache, season, df, stamp)
            return df

        return await self._coalesced(self._season_usage_inflight, season, _compute)

    async def _get_window_shooting(self, season: str, start: date, end: date) -> pl.DataFrame:
        """The current season's shooting from ``start`` to the anchor. An empty
        frame (a failed read, or no games yet) is not kept."""
        if start in self._window_shooting_cache:
            return self._window_shooting_cache[start]

        async def _compute():
            stamp = self._data_stamp
            df = await self._db.aggregate_shooting_by_player([season], start=start, end=end)
            self._empty_read |= df.is_empty()
            if not df.is_empty():
                self._keep(self._window_shooting_cache, start, df, stamp)
            return df

        return await self._coalesced(self._window_shooting_inflight, start, _compute)

    async def _get_games_since(self, start: date) -> dict[int, int]:
        """Games played per player since ``start``; an empty result (a failed
        read, or no games) is not kept."""
        if start in self._games_since_cache:
            return self._games_since_cache[start]

        async def _compute():
            stamp = self._data_stamp
            games = await self._db.get_games_since(start)
            if games:
                self._keep(self._games_since_cache, start, games, stamp)
            return games

        return await self._coalesced(self._games_since_inflight, start, _compute)

    async def get_shooting_regression(
        self,
        players_df: pl.DataFrame,
        window_days: int = DEFAULT_RECENCY_WINDOW_DAYS,
        baseline_seasons: int = DEFAULT_BASELINE_SEASONS,
        mode: RegressionMode = DEFAULT_REGRESSION_MODE,
    ) -> RegressionResponse:
        window_days = _normalize_window_days(window_days)
        baseline_seasons = _normalize_baseline_seasons(baseline_seasons, mode)

        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)

        cache_key = (window_days, baseline_seasons, mode)
        if self._cache_valid(self._regression_cache, cache_key):
            return self._regression_cache[cache_key]['data']

        async def _compute():
            window_start = anchor_date - timedelta(days=window_days)
            current_df = await self._get_season_shooting(current_season, anchor_date)
            window_df = await self._get_window_shooting(current_season, window_start, anchor_date)
            baseline_df = await self._prior_shooting(baseline_seasons)
            games_last_15d = await self._get_games_since(window_start)
            shot_making: dict[int, dict] = {}
            if mode == 'season':
                seasons = _shot_seasons()
                shot_making = _shot_making_by_player(await self._shot_quality(seasons), seasons)

            groups = compute_regression_groups(
                current_df, baseline_df, games_last_15d, players_df, baseline_seasons, window_df, mode,
                shot_making=shot_making,
            )
            response = RegressionResponse(
                items=groups,
                window_days=window_days,
                baseline_seasons=baseline_seasons,
                mode=mode,
                last_updated=datetime.now().isoformat(),
                min_season_attempts={stat: spec['current_min_att'] for stat, spec in _STAT_SPECS.items()},
                min_window_attempts=FORM_MIN_WINDOW_ATT,
                min_baseline_attempts=FORM_MIN_BASELINE_ATT,
                normal_range_sigma=NORMAL_RANGE_SIGMA,
                shot_layer=bool(shot_making),
            )
            self._cache_preset_response(self._regression_cache, window_days, cache_key, response)
            return response

        return await self._coalesced(self._regression_inflight, cache_key, _compute)

    async def get_minutes_movers(self, players_df: pl.DataFrame, window_days: int = DEFAULT_RECENCY_WINDOW_DAYS) -> MinutesResponse:
        window_days = _normalize_window_days(window_days)

        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)

        if self._cache_valid(self._minutes_cache, window_days):
            return self._minutes_cache[window_days]['data']

        async def _compute():
            window_start = anchor_date - timedelta(days=window_days)
            season_df = await self._get_season_shooting(current_season, anchor_date)
            window_df = await self._get_window_shooting(current_season, window_start, anchor_date)
            games_last_15d = await self._get_games_since(window_start)

            items = compute_minutes_movers(
                season_df, window_df, games_last_15d, players_df, settings.trends_min_season_gp
            )
            response = MinutesResponse(
                items=items,
                window_days=window_days,
                last_updated=datetime.now().isoformat(),
                min_season_gp=settings.trends_min_season_gp,
                min_window_gp=MIN_WINDOW_GP,
            )
            self._cache_preset_response(self._minutes_cache, window_days, window_days, response)
            return response

        return await self._coalesced(self._minutes_inflight, window_days, _compute)

    async def get_usage_role(self, players_df: pl.DataFrame, window_days: int = DEFAULT_RECENCY_WINDOW_DAYS) -> UsageResponse:
        window_days = _normalize_window_days(window_days)

        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)

        if self._cache_valid(self._usage_cache, window_days):
            return self._usage_cache[window_days]['data']

        async def _compute():
            window_start = anchor_date - timedelta(days=window_days)
            games_df = await self._get_season_usage(current_season, anchor_date)
            games_last_15d = await self._get_games_since(window_start)

            items = compute_usage_role(
                games_df, games_last_15d, players_df, window_start, settings.trends_min_season_gp
            )
            response = UsageResponse(
                items=items,
                window_days=window_days,
                last_updated=datetime.now().isoformat(),
                min_season_gp=settings.trends_min_season_gp,
                min_window_gp=MIN_WINDOW_GP,
            )
            self._cache_preset_response(self._usage_cache, window_days, window_days, response)
            return response

        return await self._coalesced(self._usage_inflight, window_days, _compute)

    async def get_category_movers(
        self,
        players_df: pl.DataFrame,
        window_days: int = DEFAULT_RECENCY_WINDOW_DAYS,
        league_categories: Optional[list[str]] = None,
        reverse_categories: Optional[list[str]] = None,
    ) -> CategoryResponse:
        """The cached part is the league-independent item list; the league's
        categories are stamped onto each response so a settings change shows
        up without waiting out the cache."""
        window_days = _normalize_window_days(window_days)

        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)

        async def _compute():
            window_start = anchor_date - timedelta(days=window_days)
            games_df = await self._get_season_usage(current_season, anchor_date)
            games_last_15d = await self._get_games_since(window_start)
            items = compute_category_movers(
                games_df, games_last_15d, players_df, window_start, settings.trends_min_season_gp
            )
            entry = {'items': items, 'last_updated': datetime.now().isoformat()}
            self._cache_preset_response(self._category_cache, window_days, window_days, entry)
            return entry

        if self._cache_valid(self._category_cache, window_days):
            entry = self._category_cache[window_days]['data']
        else:
            entry = await self._coalesced(self._category_inflight, window_days, _compute)

        cats = list(_CATEGORY_COLUMNS)
        league = [c for c in (league_categories or cats) if c in _CATEGORY_COLUMNS] or cats
        return CategoryResponse(
            items=entry['items'],
            window_days=window_days,
            last_updated=entry['last_updated'],
            league_categories=league,
            reverse_categories=[c for c in (reverse_categories or []) if c in _CATEGORY_COLUMNS],
            min_season_gp=settings.trends_min_season_gp,
            min_window_gp=MIN_WINDOW_GP,
            min_delta=dict(CATEGORY_MIN_DELTA),
        )

    async def _prior_shooting(self, baseline_seasons: int) -> pl.DataFrame:
        if baseline_seasons in self._baseline_cache:
            return self._baseline_cache[baseline_seasons]

        async def _compute():
            stamp = self._data_stamp
            seasons = prior_season_strings(baseline_seasons)
            df = await self._db.aggregate_shooting_by_player(seasons) if seasons else pl.DataFrame()
            self._empty_read |= bool(seasons) and df.is_empty()
            self._keep(self._baseline_cache, baseline_seasons, df, stamp)
            return df

        return await self._coalesced(self._baseline_inflight, baseline_seasons, _compute)

    async def _get_league_refs(self, season: str, end) -> tuple[dict[str, float], Optional[float]]:
        """League-wide shooting pcts and USG%, cached together — one pull serves
        every player's chart. USG% lands at ~20 by construction (five players
        split 100% of possessions), which is exactly why it is a useful anchor
        for judging whether a given usage is high. `end` is the anchor date;
        routing it through _sync_anchor (rather than into the cache key) is
        what makes this key/invalidate consistently instead of silently
        ignoring `end` the way it used to."""
        self._sync_anchor(end)
        if season in self._league_cache:
            entry = self._league_cache[season]
            return entry['pct'], entry['usg']

        async def _compute():
            stamp = self._data_stamp
            shooting_df = await self._get_season_shooting(season, end)
            usage_df = await self._get_season_usage(season, end)
            league_usg = None
            if not usage_df.is_empty():
                usg = _usg_values(usage_df)
                p_min = pdcompat.as_float(usage_df['p_min'])
                total_min = pdcompat.nansum(p_min)
                if total_min:
                    league_usg = float(pdcompat.nansum(usg * p_min) / total_min)

            data = {'pct': _league_pct_map(shooting_df), 'usg': league_usg}
            self._keep(self._league_cache, season, data, stamp)
            return data

        data = await self._coalesced(self._league_inflight, season, _compute)
        return data['pct'], data['usg']

    async def get_player_game_log(
        self,
        player_id: int,
        window_days: int = DEFAULT_RECENCY_WINDOW_DAYS,
        baseline_seasons: int = DEFAULT_BASELINE_SEASONS,
        mode: RegressionMode = DEFAULT_REGRESSION_MODE,
    ) -> Optional[GameLogResponse]:
        window_days = _normalize_window_days(window_days)
        baseline_seasons = _normalize_baseline_seasons(baseline_seasons, mode)

        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)

        cache_key = (player_id, window_days, baseline_seasons, mode)
        cached = self._game_log_cache.get(cache_key)
        if cached is not None:
            return cached

        async def _compute():
            stamp = self._data_stamp
            window_start = anchor_date - timedelta(days=window_days)

            # From the in-memory season (player_box_store) when it can be:
            # each player opened was a database read, and a wake.
            games_df = await player_box_store.player_game_log(
                player_id, current_season, settings.season_start, anchor_date, self._db
            )
            if games_df.is_empty():
                return None

            baseline_df = await self._prior_shooting(baseline_seasons)
            baseline_pct = (
                _form_baseline_pct(baseline_df, games_df, player_id, window_start)
                if mode == 'form'
                else _season_baseline_pct_map(baseline_df, player_id, games_df)
            )

            league_pct, league_usg = await self._get_league_refs(current_season, anchor_date)

            response = build_game_log(
                games_df, player_id, current_season, window_days, window_start,
                baseline_pct, baseline_seasons, league_pct, league_usg,
            )
            if self._unchanged(stamp):
                self._game_log_cache.set(cache_key, response)
            return response

        return await self._coalesced(self._game_log_inflight, cache_key, _compute)

    async def prewarm_game_log_inputs(self) -> None:
        """Read what every player's game log shares (the league's shooting and
        usage, the default baseline of prior seasons) into the caches above.
        Run by read_prewarm right after a box-score write, while the database
        is awake, so the first game log opened after it wakes nothing."""
        season = espn_season_string(settings.season_id)
        anchor = await get_season_anchor_date(season, self._db)
        self._sync_anchor(anchor)
        await self._prior_shooting(DEFAULT_BASELINE_SEASONS)
        await self._get_league_refs(season, anchor)

    # --- Shooting Breakdown (player page) ------------------------------------

    async def _shot_quality(self, seasons: list[str]) -> Optional[pl.DataFrame]:
        key = tuple(seasons)
        cached = self._shot_quality_cache.get(key)
        if cached is not None:
            return cached
        df = await self._shots.quality(seasons)
        if df is not None:
            self._shot_quality_cache.set(key, df)
        return df

    async def _shot_league(self, season: str) -> Optional[pl.DataFrame]:
        cached = self._shot_league_cache.get(season)
        if cached is not None:
            return cached
        df = await self._shots.league_counts(season)
        if df is not None:
            self._shot_league_cache.set(season, df)
        return df

    async def _period_shooting(self, season: str, start: date, end: date, anchor: date) -> pl.DataFrame:
        """Every player's makes and attempts over [start, end] of the season (a
        time frame on the player page). One aggregate serves every player who
        opens the same time frame. A stretch ending on the anchor (last night,
        last 7/15/30 days) shares the board's window cache; custom dates have
        their own. Both are cleared with the anchor and on box-score writes."""
        if end >= anchor:
            return await self._get_window_shooting(season, start, anchor)
        key = (season, start, end)
        cached = self._period_shooting_cache.get(key)
        if cached is not None:
            return cached

        async def _compute():
            stamp = self._data_stamp
            df = await self._db.aggregate_shooting_by_player([season], start=start, end=end)
            if not df.is_empty() and self._unchanged(stamp):
                self._period_shooting_cache.set(key, df)
            return df

        return await self._coalesced(self._period_shooting_inflight, key, _compute)

    async def get_shooting_breakdown(
        self,
        player_id: int,
        time_period: StatTimePeriod = StatTimePeriod.SEASON,
        start: Optional[date] = None,
        end: Optional[date] = None,
    ) -> Optional[ShootingBreakdownResponse]:
        """One player's Shooting tab: makes and attempts in the time frame (this
        season by default), both Baseline choices with the luck test, and (once
        the ESPN shot tables hold his shots) areas, shot types, shot quality and
        the chart's shots. Last season is the comparison in every time frame.
        None when he has no games this season. Cached 6 h, cleared with the anchor."""
        current_season = espn_season_string(settings.season_id)
        anchor_date = await get_season_anchor_date(current_season, self._db)
        self._sync_anchor(anchor_date)
        w_start, w_end = StatTimePeriod.resolve_window(
            time_period, start, end, settings.season_start, today=anchor_date
        )
        whole_season = time_period == StatTimePeriod.SEASON
        key = (player_id, time_period.value, w_start, w_end)
        cached = self._breakdown_cache.get(key)
        if cached is not None:
            return cached

        async def _compute():
            stamp = self._data_stamp
            season_row = _player_row(await self._get_season_shooting(current_season, anchor_date), player_id)
            if season_row is None:
                return None
            if whole_season:
                current = season_row
            else:
                current = _player_row(
                    await self._period_shooting(current_season, w_start, w_end, anchor_date), player_id
                )
            priors = {n: _player_row(await self._prior_shooting(n), player_id) for n in (2, 1)}
            seasons = _shot_seasons()
            last = priors[1]
            window = None if whole_season else (w_start, w_end)

            layer = None
            if current is not None:
                counts = await self._shots.player_counts(player_id, seasons, window)
                if counts is not None and not counts.is_empty():
                    quality = await self._shot_quality(seasons)
                    quality_rows = {
                        s: _player_row(quality.filter(pl.col('season') == s), player_id, 'espn_player_id')
                        for s in seasons
                    } if quality is not None else {}
                    if window is not None:
                        quality_rows[seasons[-1]] = await self._shots.window_quality(player_id, seasons, *window)
                    layer = sbd.shot_layer(
                        seasons=seasons,
                        games=[int(last['gp']) if last else 0, int(current['gp'])],
                        player_counts=counts,
                        league_counts=await self._shot_league(current_season),
                        quality_rows=quality_rows,
                        points=await self._shots.player_points(player_id, current_season, window),
                        fg_last=_pct(last['fgm'], last['fga']) if last and last['fga'] else None,
                        fg_now=_pct(current['fgm'], current['fga']) if current['fga'] else None,
                    )

            response = ShootingBreakdownResponse(
                player_id=player_id,
                player_name=str(season_row['player_name']),
                season=current_season,
                as_of=str(anchor_date),
                games=int(current['gp']) if current is not None else 0,
                normal_range_sigma=NORMAL_RANGE_SIGMA,
                # no games in the time frame: zero attempts, so no %, no luck test
                stats=sbd.stat_lines(current if current is not None else {}, priors, _STAT_SPECS),
                shots=layer,
                time_period=time_period.value,
                period_start=str(w_start),
                period_end=str(w_end),
            )
            if self._unchanged(stamp):
                self._breakdown_cache.set(key, response)
            return response

        return await self._coalesced(self._breakdown_inflight, key, _compute)


_shared_trend_service: Optional[TrendService] = None


def get_shared_trend_service() -> TrendService:
    """The process's TrendService: the routes' and read_prewarm's, so what one
    reads into its caches the other finds."""
    global _shared_trend_service
    if _shared_trend_service is None:
        _shared_trend_service = TrendService()
    return _shared_trend_service
