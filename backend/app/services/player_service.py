import asyncio
import hashlib
import logging
from datetime import date, datetime, timedelta
from typing import Optional, Tuple

import numpy as np
import polars as pl
from app.models import PaginatedPlayers, StatTimePeriod
from app.exceptions import ResourceNotFoundError
from app.services import box_score_store, data_generation
from app.services.data_provider import DataProvider
from app.services.db_service import DBService
from app.builders.response_builder import ResponseBuilder
from app.utils.name_matching import resolve_join_key
from app.utils.constants import RATIO_CATEGORIES
from app.config import settings
from app.utils.log_once import warn_on_change
from app.utils import background_tasks

logger = logging.getLogger(__name__)

_DB_STAT_COLS = {
    'PTS': 'pts', 'REB': 'reb', 'AST': 'ast', 'STL': 'stl', 'BLK': 'blk',
    'FGM': 'fgm', 'FGA': 'fga', 'FTM': 'ftm', 'FTA': 'fta', '3PM': 'three_pm',
    'MIN': 'min', 'FG%': 'fg_pct', 'FT%': 'ft_pct', 'GP': 'gp',
}
# Counting stats a league may score beyond the fixed set. Overlaid only when the
# ESPN frame carries the column (i.e. the league scores it or a ratio it scores
# is built from it) — otherwise a custom window would show the window's PTS next
# to the season's TO.
_DB_EXTRA_STAT_COLS = {
    'TO': 'tov', '3PA': 'fg3a', 'OREB': 'oreb', 'DREB': 'dreb', 'PF': 'pf',
}

# "Known this season" must be independent of games played — a player out all
# year with a season-ending injury is still a real, identifiable player (zero
# row), not a name-join failure (no data). fs_player_games can't tell those
# apart (it only has rows for games actually played), so for preset periods
# identity instead comes from ESPN's own roster status (`Pro Team != 'FA'`),
# which is already present on every players/team request at no extra cost.
# Custom ranges skip this gate entirely (see build_windowed_players_df) since
# they have no ESPN split value to protect from being zeroed.

# Last 7/15/30 are calendar windows from fs_player_games. ESPN's matching
# splits are not calendar-aligned (they can carry a lone old game while a
# player is out), so rostered players with zero DB rows in the window are
# zeroed instead of keeping ESPN. Season still keeps ESPN when the window
# overlay is empty; free agents on L7/L15/L30 still keep ESPN when unmatched.
CALENDAR_ROLLING_PRESETS = frozenset({
    StatTimePeriod.LAST_7,
    StatTimePeriod.LAST_15,
    StatTimePeriod.LAST_30,
})

# Real calendar "today" is a dead anchor for last_7/15/30 once the season
# ends (today lands in the offseason, a stretch with zero games league-wide,
# so ~everyone reads as 0 GP). Anchor to the latest date with actual game
# data instead — equivalent to today during the season, still meaningful
# after it ends. It only moves when box scores are written, and this runs on
# every players/team request, so it is kept until a box-score write bumps
# data_generation.BOX_SCORES (clear_night_caches also clears it), with a
# 24 h safety cap: each read wakes the scale-to-zero database for at least
# five minutes. Read from the in-memory season when that is loaded.
_SEASON_ANCHOR_TTL = timedelta(seconds=data_generation.SAFETY_TTL_S)
# No game date at all (preseason, or a failed read): today stands in, and it
# moves with the calendar, so it is kept only this long.
_SEASON_ANCHOR_FALLBACK_TTL = timedelta(hours=6)
_season_anchor_cache: dict = {'season': None, 'date': None, 'ts': None}


# The windowed players for a preset period (season/last_night/last_7/last_15/last_30)
# only move on nightly ingest, but build_windowed_players_df reruns a full
# fs_player_games aggregation + pandas merge on every /players request, and
# building the ~1100 Player objects on top of it costs as much again. Both
# are cached briefly per preset; pagination then slices the built list.
# The cached list is read-only — it is handed out to every request, so it
# must never be mutated in place. Custom ranges are never cached here — the
# key space is unbounded (any start/end pair), so caching would grow forever.
# Past the TTL both inputs are fetched again, but when neither changed (the
# same ESPN frame object, an equal DB aggregate) the built list is kept, and
# so is its ETag: 'ts' is when the inputs were last checked, 'built_ts' when
# the list was last built.
_WINDOWED_PLAYERS_TTL = timedelta(minutes=5)
# Past the TTL, up to this age the cached list is still served while a rebuild
# runs in the background (stale-while-revalidate): the rebuild downloads and
# parses ~2.8 MB from ESPN, ~1-1.5 s at Render's 0.15 CPU, which the visitor
# who happened to arrive after expiry used to wait for. Older than this (an
# idle stretch), the request rebuilds in the foreground as before.
_WINDOWED_PLAYERS_STALE = timedelta(minutes=30)
# The DB half of a preset list (the fs_player_games aggregate and its window)
# only changes when box scores are written (data_generation.BOX_SCORES; the
# nightly also clears this cache, clear_night_caches). So a rebuild past the
# TTL re-fetches only ESPN and reuses the stored aggregate: page views no
# longer wake the database every 5 minutes. The TTL is a safety net.
_WINDOWED_AGG_TTL = timedelta(seconds=data_generation.SAFETY_TTL_S)
_windowed_players_cache: dict = {}
# Bumped by clear_night_caches: a build that started before the nightly
# recorded a night must not store what it read.
_cache_generation = 0


def clear_night_caches() -> None:
    """Forget the latest game date and the windowed players lists built on it.
    Called when the nightly records a night, so last night / last 7 / 15 / 30
    move to it at once rather than when the caches expire (anchor 1 h).
    The trends clear their own caches when they see the anchor move."""
    global _cache_generation
    _cache_generation += 1
    _season_anchor_cache.clear()
    _season_anchor_cache.update({'season': None, 'date': None, 'ts': None})
    _windowed_players_cache.clear()


def players_etag(time_period: StatTimePeriod, page: int, limit: int) -> Optional[str]:
    """Weak ETag for a /players page, or None when nothing servable is cached.
    A list past its TTL but within the stale window keeps its ETag while it is
    served (the route starts its refresh, see players_stale)."""
    entry = _windowed_players_cache.get(time_period)
    if entry is None or datetime.now() - entry['ts'] >= _WINDOWED_PLAYERS_STALE:
        return None
    raw = f"{time_period.value}|{page}|{limit}|{entry['built_ts'].isoformat()}"
    return f'W/"{hashlib.sha1(raw.encode()).hexdigest()[:8]}"'


def _box_scores_generation() -> tuple[int, ...]:
    return data_generation.current(data_generation.BOX_SCORES)


def _agg_is_current(entry: dict) -> bool:
    """A cached window aggregate is reused until box scores are written
    (or the safety TTL passes)."""
    return (
        entry.get('agg_generation') == _box_scores_generation()
        and datetime.now() - entry['agg_ts'] < _WINDOWED_AGG_TTL
    )


async def get_season_anchor_date(season: str, db_service: DBService) -> date:
    cached = _season_anchor_cache
    now = datetime.now()
    generation = _box_scores_generation()
    if (
        cached['season'] == season
        and cached['date'] is not None
        and cached.get('generation') == generation
        and now - cached['ts'] < cached.get('ttl', _SEASON_ANCHOR_TTL)
    ):
        return cached['date']
    season_rows = box_score_store.store.peek(season)
    if season_rows is not None:
        latest = season_rows.latest_game_date()
    else:
        latest = await db_service.get_latest_game_date(season)
    anchor = latest or date.today()
    _season_anchor_cache.update({
        'season': season, 'date': anchor, 'ts': now, 'generation': generation,
        'ttl': _SEASON_ANCHOR_TTL if latest is not None else _SEASON_ANCHOR_FALLBACK_TTL,
    })
    return anchor


def espn_season_string(season_id: int) -> str:
    """ESPN season_id (int, e.g. 2026) -> NBA season string ("2025-26")."""
    return f"{season_id - 1}-{str(season_id)[-2:]}"


async def compute_windowed_agg(
    time_period: StatTimePeriod,
    db_service: DBService,
    start: Optional[date] = None,
    end: Optional[date] = None,
) -> Tuple[pl.DataFrame, Optional[date], Optional[date]]:
    """DB-only half of build_windowed_players_df: resolves the date window and
    aggregates fs_player_games over it. Independent of the ESPN players
    DataFrame, so callers that fetch ESPN data too can run this concurrently
    with that fetch instead of waiting on it first."""
    season = espn_season_string(settings.season_id)
    # The in-memory season first: then neither the anchor nor the aggregate
    # reads the database.
    season_rows = await box_score_store.snapshot(season)
    anchor_date = await get_season_anchor_date(season, db_service)
    resolved_start, resolved_end = StatTimePeriod.resolve_window(
        time_period, start, end, settings.season_start, today=anchor_date
    )
    if season_rows is not None:
        return season_rows.aggregate_players(resolved_start, resolved_end)
    return await db_service.aggregate_player_games(resolved_start, resolved_end, season)


def cached_calendar_window_has_games(time_period: StatTimePeriod) -> bool:
    """True when the players-list cache holds a non-empty window aggregate for
    this preset. Profile stats use this to match merge_windowed_players_df
    (zero only when the window has games) without re-querying the full league."""
    if time_period not in CALENDAR_ROLLING_PRESETS:
        return False
    entry = _windowed_players_cache.get(time_period)
    if entry is None:
        return False
    if not _agg_is_current(entry):
        return False
    return not entry['agg_df'].is_empty()


def merge_windowed_players_df(
    time_period: StatTimePeriod,
    espn_players_df: pl.DataFrame,
    agg_df: pl.DataFrame,
) -> pl.DataFrame:
    """Overlay fs_player_games-aggregated stats (from compute_windowed_agg) onto
    an ESPN players DataFrame.

    For preset periods, a player is "known" if they're on a current NBA roster
    per ESPN (`Pro Team != 'FA'`), independent of whether they've played at
    all this season:
      - known, >=1 game in window -> DB-aggregated totals for the window.
      - known, 0 rows in DB window on last_7/15/30 -> zeroed when the window
        has at least one player with games (calendar window; do not use ESPN's
        split). If the aggregate is wholly empty (DB error or no league games
        in the window), ESPN split is kept.
      - known, 0 rows on season -> ESPN split kept (see module comment).
      - unknown (ESPN free agent, no window rows) -> falls back to the ESPN
        split value already on the row.

    Custom ranges skip the roster gate entirely: there's no ESPN split to
    fall back to anyway, so every player is simply zeroed to their window
    totals (0 if they have no rows), always has_data=True.

    Last night is the same window-only overlay (ESPN has no one-night split),
    except a player who did not play is has_data=False so a ranking of that
    night is the players who played, not a league of zeros.
    """
    merged = espn_players_df
    window_only = time_period in (StatTimePeriod.CUSTOM, StatTimePeriod.LAST_NIGHT)
    merged = merged.with_columns(pl.Series('_join_key', [resolve_join_key(n) for n in merged['Name'].to_list()],
                                           dtype=pl.String))
    stat_cols = {
        **_DB_STAT_COLS,
        **{c: db for c, db in _DB_EXTRA_STAT_COLS.items() if c in merged.columns},
    }

    n = merged.height
    if agg_df.is_empty():
        windowed = np.zeros(n, dtype=bool)
    else:
        agg_df = agg_df.with_columns(pl.Series(
            '_join_key', [resolve_join_key(x) for x in agg_df['player_name'].to_list()], dtype=pl.String))
        agg_df = agg_df.unique(subset=['_join_key'], keep='first', maintain_order=True)
        stat_cols = {c: db for c, db in stat_cols.items() if db in agg_df.columns}
        db_cols = ['_join_key'] + list(stat_cols.values())
        merged = merged.join(agg_df.select(db_cols), on='_join_key', how='left', maintain_order='left')
        gp_db = merged['gp']
        windowed = (gp_db.is_not_null() & ~gp_db.cast(pl.Float64).is_nan()).to_numpy()
        merged = merged.with_columns([
            _overlay(merged, espn_col, db_col, windowed) for espn_col, db_col in stat_cols.items()
        ])

    if window_only:
        known = np.ones(n, dtype=bool)
    else:
        known = (merged['Pro Team'] != 'FA').to_numpy() | windowed

    has_data = np.ones(n, dtype=bool)

    zero_matched = np.zeros(n, dtype=bool)
    if window_only:
        zero_matched = ~windowed
    elif time_period in CALENDAR_ROLLING_PRESETS and windowed.any():
        on_roster = (merged['Pro Team'] != 'FA').to_numpy()
        zero_matched = on_roster & ~windowed

    overwritten = windowed
    if zero_matched.any():
        overwritten = windowed | zero_matched
        mask = pl.Series(zero_matched)
        merged = merged.with_columns([
            pl.when(mask).then(pl.lit(0 if espn_col == 'GP' else 0.0)).otherwise(pl.col(espn_col))
            .cast(merged.schema[espn_col] if espn_col == 'GP' else pl.Float64).alias(espn_col)
            for espn_col in stat_cols
        ])
    if time_period == StatTimePeriod.LAST_NIGHT:
        has_data = np.where(zero_matched, False, has_data)
    merged = merged.with_columns(pl.Series('has_data', has_data, dtype=pl.Boolean))

    # Ratio categories other than FG%/FT% (which the aggregate computes itself)
    # still hold ESPN's value for its split; rebuild them from the window's
    # sources wherever those sources were just overwritten.
    for category, (numerator, denominator) in RATIO_CATEGORIES.items():
        if category in _DB_STAT_COLS or category not in merged.columns:
            continue
        if numerator not in stat_cols or denominator not in stat_cols:
            continue
        num = merged[numerator].cast(pl.Float64).to_numpy()
        den = merged[denominator].cast(pl.Float64).to_numpy()
        with np.errstate(divide='ignore', invalid='ignore'):
            ratio = num / np.where(den != 0, den, np.nan)
        ratio = np.where(np.isnan(ratio), 0.0, ratio)
        current = merged[category].cast(pl.Float64).to_numpy()
        merged = merged.with_columns(pl.Series(category, np.where(overwritten, ratio, current), dtype=pl.Float64))

    unmatched = ~known
    if unmatched.any():
        missed = [name for name, miss in zip(merged['Name'].to_list(), unmatched) if miss]
        warn_on_change(
            logger, f"players-unresolved:{time_period.value}", missed,
            f"{len(missed)} players did not resolve to a current-season NBA player "
            f"(time_period={time_period.value}): {missed[:20]}",
        )

    merged = merged.with_columns(pl.col('GP').cast(pl.Float64).cast(pl.Int64))
    drop_cols = ['_join_key'] + list(_DB_STAT_COLS.values()) + list(_DB_EXTRA_STAT_COLS.values())
    return merged.drop([c for c in drop_cols if c in merged.columns])


def _overlay(merged: pl.DataFrame, espn_col: str, db_col: str, windowed: np.ndarray) -> pl.Series:
    """merged.loc[windowed, espn_col] = merged.loc[windowed, db_col]."""
    espn = merged[espn_col]
    db = merged[db_col].cast(pl.Float64)
    values = np.where(windowed, db.fill_null(float('nan')).to_numpy(), espn.cast(pl.Float64).to_numpy())
    out = pl.Series(espn_col, values, dtype=pl.Float64)
    if espn.dtype.is_integer() and np.all(np.mod(values, 1) == 0):
        out = out.cast(espn.dtype)   # pandas keeps an int column int when the values fit
    return out


async def build_windowed_players_df(
    time_period: StatTimePeriod,
    espn_players_df: pl.DataFrame,
    db_service: DBService,
    start: Optional[date] = None,
    end: Optional[date] = None,
) -> Tuple[pl.DataFrame, Optional[date], Optional[date]]:
    """compute_windowed_agg + merge_windowed_players_df run back-to-back.
    Callers that can fetch espn_players_df concurrently with the DB
    aggregation should call the two halves separately instead."""
    agg_df, actual_start, actual_end = await compute_windowed_agg(time_period, db_service, start, end)
    merged = merge_windowed_players_df(time_period, espn_players_df, agg_df)
    return merged, actual_start, actual_end


_refreshing: set[StatTimePeriod] = set()


def players_stale(time_period: StatTimePeriod) -> bool:
    """Past the TTL but still served (see _WINDOWED_PLAYERS_STALE)."""
    entry = _windowed_players_cache.get(time_period)
    return entry is not None and _WINDOWED_PLAYERS_TTL <= datetime.now() - entry['ts'] < _WINDOWED_PLAYERS_STALE


def refresh_calendar_rolling_players_in_background() -> None:
    """Rebuild L7/L15/L30 list caches after they were cleared (nightly or
    restart). Profile stats use cached_calendar_window_has_games on those presets;
    without this, rostered players fall back to ESPN's stale splits."""
    svc = PlayerService()
    for period in CALENDAR_ROLLING_PRESETS:
        refresh_players_in_background(period, svc)


def refresh_players_in_background(time_period: StatTimePeriod, service: "PlayerService") -> None:
    """Rebuild a preset list past its TTL without making a visitor wait for
    ESPN and the DB: the stale list is served meanwhile (see _WINDOWED_PLAYERS_STALE).
    At most one refresh per period runs at a time."""
    if time_period in _refreshing or time_period == StatTimePeriod.CUSTOM:
        return
    _refreshing.add(time_period)

    async def run() -> None:
        try:
            categories = await service.data_provider.get_ranking_categories()
            await service._build_players(time_period, categories)
        finally:
            _refreshing.discard(time_period)

    background_tasks.spawn(run(), name=f"players-refresh-{time_period.value}")


class PlayerService:
    """Service for player-related operations"""

    def __init__(self):
        self.data_provider = DataProvider()
        self.response_builder = ResponseBuilder()
        self.logger = logging.getLogger(__name__)

    async def get_all_players(
        self,
        page: int = 1,
        limit: int = 500,
        time_period: StatTimePeriod = StatTimePeriod.SEASON,
        start: Optional[date] = None,
        end: Optional[date] = None,
    ) -> PaginatedPlayers:
        """Get all players with pagination

        Args:
            page: Page number (1-indexed)
            limit: Number of players per page
            time_period: Time period for stats (season, last_night, last_7, last_15, last_30, custom)
            start: Start date, required when time_period is custom
            end: End date, required when time_period is custom
        """
        is_preset = time_period != StatTimePeriod.CUSTOM
        categories = await self.data_provider.get_ranking_categories()
        reverse_categories = await self.data_provider.get_reverse_categories()

        cached = _windowed_players_cache.get(time_period) if is_preset else None
        if cached is not None and cached['categories'] != categories:
            cached = None
        if cached is not None:
            age = datetime.now() - cached['ts']
            if age >= _WINDOWED_PLAYERS_STALE:
                cached = None
            elif age >= _WINDOWED_PLAYERS_TTL:
                refresh_players_in_background(time_period, self)

        if cached is not None:
            all_players = cached['players']
            total_count = cached['total_count']
            actual_start, actual_end = cached['start'], cached['end']
        else:
            all_players, total_count, actual_start, actual_end = await self._build_players(
                time_period, categories, start, end
            )

        start_idx = (page - 1) * limit
        end_idx = start_idx + limit

        return PaginatedPlayers(
            players=all_players[start_idx:end_idx],
            total_count=total_count,
            page=page,
            limit=limit,
            has_more=end_idx < total_count,
            actual_start=actual_start,
            actual_end=actual_end,
            categories=categories,
            reverse_categories=[c for c in categories if c in reverse_categories],
        )

    async def _build_players(
        self,
        time_period: StatTimePeriod,
        categories: list[str],
        start: Optional[date] = None,
        end: Optional[date] = None,
    ):
        """Fetch both inputs and build the full list; a preset is stored in
        _windowed_players_cache. Returns (players, total_count, start, end)."""
        is_preset = time_period != StatTimePeriod.CUSTOM
        generation = _cache_generation
        stat_split_id = StatTimePeriod.to_stat_split_id(time_period)
        # The two inputs are independent; fetching them together overlaps
        # the ESPN download with the DB round trips.
        previous = _windowed_players_cache.get(time_period) if is_preset else None
        if previous is not None and _agg_is_current(previous):
            espn_players_df = await self.data_provider.get_players_df(stat_split_id)
            agg_df, actual_start, actual_end = previous['agg_df'], previous['start'], previous['end']
            agg_ts, agg_generation = previous['agg_ts'], previous['agg_generation']
        else:
            agg_generation = _box_scores_generation()
            espn_players_df, (agg_df, actual_start, actual_end) = await asyncio.gather(
                self.data_provider.get_players_df(stat_split_id),
                compute_windowed_agg(time_period, self.data_provider.db_service, start, end),
            )
            agg_ts = datetime.now()

        if espn_players_df is None or espn_players_df.is_empty():
            raise ResourceNotFoundError("No players found")

        if (
            previous is not None
            and previous['espn_df'] is espn_players_df
            and previous['categories'] == categories
            and (previous['start'], previous['end']) == (actual_start, actual_end)
            and previous['agg_df'].equals(agg_df)
        ):
            all_players = previous['players']
            total_count = previous['total_count']
            built_ts = previous['built_ts']
        else:
            players_df = merge_windowed_players_df(time_period, espn_players_df, agg_df)
            all_players = self.response_builder.build_all_players_response(players_df, categories)
            total_count = len(players_df)
            built_ts = datetime.now()
            logger.info(
                f"Players list built: time_period={time_period.value}, {total_count} players, "
                f"window {actual_start}..{actual_end}"
            )
        if is_preset and generation == _cache_generation:
            _windowed_players_cache[time_period] = {
                'players': all_players, 'total_count': total_count,
                'start': actual_start, 'end': actual_end,
                'categories': categories, 'ts': datetime.now(), 'built_ts': built_ts,
                'espn_df': espn_players_df, 'agg_df': agg_df, 'agg_ts': agg_ts,
                'agg_generation': agg_generation,
            }
        return all_players, total_count, actual_start, actual_end
