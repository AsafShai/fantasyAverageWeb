import asyncio
import hashlib
import logging
from datetime import date, datetime, timedelta
from typing import Optional, Tuple

import numpy as np
import polars as pl
from app.models import PaginatedPlayers, Player, PlayerAvailability, StatTimePeriod
from app.exceptions import ResourceNotFoundError
from app.services import freshness
from app.services.data_provider import DataProvider
from app.services.db_service import DBService
from app.builders.response_builder import ResponseBuilder
from app.utils.name_matching import resolve_join_key
from app.utils.constants import RATIO_CATEGORIES
from app.config import settings
from app.utils.log_once import warn_on_change
from app.utils import data_generation
from app.utils.single_flight import Saved, note_stale, refresh_in_background, serve_saved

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
# after it ends. It only moves when box scores are written (nightly ingest),
# but this runs on every players/team request, and each read wakes the
# scale-to-zero database for at least five minutes. So it is kept until a
# box-score write bumps data_generation.BOX_SCORES (or clear_night_caches
# drops it), with the generations' safety cap. Before any game is stored the
# anchor is today's date, which moves with the clock: that keeps the 6 h TTL.
_SEASON_ANCHOR_TTL = timedelta(hours=6)
# No date once the season runs is most likely a failed read: ask again soon.
_SEASON_ANCHOR_RETRY = timedelta(minutes=5)
_SEASON_ANCHOR_MAX_AGE = timedelta(seconds=data_generation.MAX_AGE_S)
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
_WINDOWED_PLAYERS_TTL = timedelta(seconds=freshness.PLAYERS_LIST.fresh_s)
# Past the TTL the cached list is still served while a rebuild runs in the
# background: the rebuild downloads and parses ~2.8 MB from ESPN, 1-4 s at
# Render's 0.15 CPU. How old it may be: freshness.PLAYERS_LIST.
# The DB half of a preset list (the fs_player_games aggregate and its window)
# only changes when box scores are written (the nightly, its correction sweep),
# which bumps data_generation.BOX_SCORES. So it is read once per preset and
# kept in _preset_agg_cache until then: a players-list rebuild past its TTL
# re-fetches only ESPN, and the team page (which aggregates the same windows
# for its roster) shares it instead of reading the database on every view.
# The TTL is the generations' safety cap.
_WINDOWED_AGG_TTL = timedelta(seconds=data_generation.MAX_AGE_S)
_EMPTY_AGG_TTL = timedelta(minutes=30)
_preset_agg_cache: dict = {}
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
    _preset_agg_cache.clear()
    _windowed_players_cache.clear()


def players_etag(
    time_period: StatTimePeriod,
    page: int,
    limit: int,
    availability: PlayerAvailability = PlayerAvailability.ALL,
) -> Optional[str]:
    """Weak ETag for a /players page, or None when nothing servable is cached.
    A list past its TTL but within the stale window keeps its ETag while it is
    served (the route starts its refresh, see players_stale)."""
    entry = _windowed_players_cache.get(time_period)
    if entry is None or not _servable(entry):
        return None
    raw = f"{time_period.value}|{page}|{limit}|{entry['built_ts'].isoformat()}"
    if availability != PlayerAvailability.ALL:
        # Left out for "all" so existing callers keep the ETag they hold.
        raw += f"|{availability.value}"
    return f'W/"{hashlib.sha1(raw.encode()).hexdigest()[:8]}"'


async def get_season_anchor_date(season: str, db_service: DBService) -> date:
    cached = _season_anchor_cache
    now = datetime.now()
    if (
        cached['season'] == season
        and cached['date'] is not None
        and cached.get('gen') == data_generation.current(data_generation.BOX_SCORES)
        and now - cached['ts'] < cached.get('ttl', _SEASON_ANCHOR_TTL)
    ):
        return cached['date']
    generation = data_generation.current(data_generation.BOX_SCORES)
    latest = await db_service.get_latest_game_date(season)
    if latest is not None:
        anchor, ttl = latest, _SEASON_ANCHOR_MAX_AGE
    else:
        last_good = cached['date'] if cached['season'] == season and cached.get('from_db') else None
        anchor = last_good or date.today()
        ttl = _SEASON_ANCHOR_RETRY if last_good or date.today() > settings.season_start else _SEASON_ANCHOR_TTL
    _season_anchor_cache.update({
        'season': season, 'date': anchor, 'ts': now, 'gen': generation, 'ttl': ttl,
        'from_db': latest is not None or (cached.get('from_db', False) and anchor == cached['date']),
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
    anchor_date = await get_season_anchor_date(season, db_service)
    resolved_start, resolved_end = StatTimePeriod.resolve_window(
        time_period, start, end, settings.season_start, today=anchor_date
    )
    if time_period == StatTimePeriod.CUSTOM:
        return await db_service.aggregate_player_games(resolved_start, resolved_end, season)
    key = (season, resolved_start, resolved_end)
    hit = _preset_agg_cache.get(time_period)
    if hit is not None and hit['key'] == key and _agg_fresh(hit):
        return hit['value']
    generation, cleared = data_generation.current(data_generation.BOX_SCORES), _cache_generation
    value = await db_service.aggregate_player_games(resolved_start, resolved_end, season)
    if cleared == _cache_generation:   # not a read a nightly clear overtook
        _preset_agg_cache[time_period] = {'key': key, 'value': value, 'ts': datetime.now(), 'gen': generation}
    return value


def _agg_fresh(entry: dict) -> bool:
    # An empty frame is also what the read returns on a DB failure, so it is
    # kept only briefly (a window with no games yet costs a read per 30 min).
    max_age = _EMPTY_AGG_TTL if entry['value'][0].is_empty() else _WINDOWED_AGG_TTL
    return (entry.get('gen') == data_generation.current(data_generation.BOX_SCORES)
            and datetime.now() - entry['ts'] < max_age)


def preset_rows_in_memory(time_period: StatTimePeriod) -> bool:
    """Whether a preset list can be built without reading the database."""
    from app.services import player_box_store

    if not settings.active_database_url:
        return True
    season = espn_season_string(settings.season_id)
    anchor = _season_anchor_cache
    entry = _preset_agg_cache.get(time_period)
    if (anchor.get('season') != season or anchor.get('date') is None
            or anchor.get('gen') != data_generation.current(data_generation.BOX_SCORES)
            or datetime.now() - anchor['ts'] >= anchor.get('ttl', _SEASON_ANCHOR_TTL)
            or entry is None or not _agg_fresh(entry)):
        return False
    window = StatTimePeriod.resolve_window(
        time_period, None, None, settings.season_start, today=anchor['date'])
    # No window (nothing played yet) means no usage rows are read either.
    return entry['key'] == (season, *window) and (None in window or player_box_store.in_memory(season))


def cached_calendar_window_has_games(time_period: StatTimePeriod) -> bool:
    """True when the players-list cache holds a non-empty window aggregate for
    this preset. Profile stats use this to match merge_windowed_players_df
    (zero only when the window has games) without re-querying the full league."""
    if time_period not in CALENDAR_ROLLING_PRESETS:
        return False
    entry = _preset_agg_cache.get(time_period)
    if entry is None or not _agg_fresh(entry):
        return False
    return not entry['value'][0].is_empty()


async def _window_usg_lookup(
    db_service: DBService,
    start: Optional[date],
    end: Optional[date],
) -> tuple[dict[str, float], dict[int, float]]:
    """Mean per-game USG% over [start, end], by name join key and ESPN player_id."""
    if start is None or end is None:
        return {}, {}
    from app.services import player_box_store
    from app.services.trend_service import _usg_values

    season = espn_season_string(settings.season_id)
    # From the in-memory box scores: a players-list rebuild (every ESPN refresh)
    # then reads nothing from the database unless box scores were written.
    usage_df = await player_box_store.usage_components(season, start, end, db_service)
    if usage_df.is_empty():
        return {}, {}
    by_name: dict[str, list[float]] = {}
    by_id: dict[int, list[float]] = {}
    names = usage_df['player_name'].to_list()
    # A season repeats each name dozens of times; normalise it once.
    keys = {name: resolve_join_key(str(name)) for name in set(names)}
    for name, pid, usg in zip(names, usage_df['player_id'].to_list(), _usg_values(usage_df).tolist()):
        by_name.setdefault(keys[name], []).append(usg)
        if pid is not None:
            by_id.setdefault(int(pid), []).append(usg)

    def _avg(buckets: dict) -> dict:
        return {k: round(sum(v) / len(v), 1) for k, v in buckets.items() if v}

    return _avg(by_name), _avg(by_id)


def merge_windowed_players_df(
    time_period: StatTimePeriod,
    espn_players_df: pl.DataFrame,
    agg_df: pl.DataFrame,
    usg_lookup: Optional[tuple[dict[str, float], dict[int, float]]] = None,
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
        stat_cols = {c: db for c, db in stat_cols.items() if db in agg_df.columns}
        merged = merged.with_columns(pl.Series('_agg_row', _match_agg_rows(merged, agg_df), dtype=pl.Int64))
        db_rows = agg_df.select(list(stat_cols.values())).with_columns(
            pl.Series('_agg_row', range(agg_df.height), dtype=pl.Int64))
        merged = merged.join(db_rows, on='_agg_row', how='left', maintain_order='left').drop('_agg_row')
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
    if usg_lookup is not None:
        by_key, by_id = usg_lookup
        join_keys = [resolve_join_key(n) for n in merged['Name'].to_list()]
        usg_arr = np.full(n, np.nan, dtype=np.float64)
        pid_col = merged['player_id'].to_list() if 'player_id' in merged.columns else [None] * n
        for i in range(n):
            pid = pid_col[i]
            if pid is not None and not (isinstance(pid, float) and np.isnan(pid)):
                hit = by_id.get(int(pid))
                if hit is not None:
                    usg_arr[i] = hit
                    continue
            # By name only for a player with games in the window: else the
            # usage found is a namesake's.
            hit = by_key.get(join_keys[i]) if windowed[i] or agg_df.is_empty() else None
            if hit is not None:
                usg_arr[i] = hit
        if zero_matched.any():
            usg_arr = np.where(zero_matched, 0.0, usg_arr)
        merged = merged.with_columns(pl.Series('USG%', usg_arr, dtype=pl.Float64))

    drop_cols = ['_join_key'] + list(_DB_STAT_COLS.values()) + list(_DB_EXTRA_STAT_COLS.values())
    return merged.drop([c for c in drop_cols if c in merged.columns])


def _player_ids(df: pl.DataFrame) -> list[Optional[int]]:
    if 'player_id' not in df.columns:
        return [None] * df.height
    return [None if pid is None or pid != pid else int(pid) for pid in df['player_id'].to_list()]


def _match_agg_rows(merged: pl.DataFrame, agg_df: pl.DataFrame) -> list[Optional[int]]:
    """The agg_df row of each player in ``merged``: by ESPN id, which both
    carry, so two players with one name keep their own numbers; by name for
    whoever is left without one."""
    espn_ids, agg_ids = _player_ids(merged), _player_ids(agg_df)
    by_id = {pid: i for i, pid in enumerate(agg_ids) if pid is not None}
    listed = set(espn_ids)
    by_key: dict[str, int] = {}
    for i, name in enumerate(agg_df['player_name'].to_list()):
        if agg_ids[i] is None or agg_ids[i] not in listed:
            by_key.setdefault(resolve_join_key(name), i)
    return [
        by_id[pid] if pid in by_id else by_key.get(key)
        for pid, key in zip(espn_ids, merged['_join_key'].to_list())
    ]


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
    usg_lookup = await _window_usg_lookup(db_service, actual_start, actual_end)
    merged = merge_windowed_players_df(time_period, espn_players_df, agg_df, usg_lookup=usg_lookup)
    return merged, actual_start, actual_end


# List builds running now, for a visitor or behind one.
_building: dict = {}


def _saved_list(entry: dict) -> Saved[dict]:
    return freshness.PLAYERS_LIST.saved(entry, (datetime.now() - entry['ts']).total_seconds())


def _servable(entry: dict) -> bool:
    saved = _saved_list(entry)
    return saved.age_s < saved.max_age_s


def players_stale(time_period: StatTimePeriod) -> bool:
    """Past the TTL but still served."""
    entry = _windowed_players_cache.get(time_period)
    return entry is not None and _servable(entry) and datetime.now() - entry['ts'] >= _WINDOWED_PLAYERS_TTL


def refresh_calendar_rolling_players_in_background() -> None:
    """Rebuild L7/L15/L30 list caches after they were cleared (nightly or
    restart). Profile stats use cached_calendar_window_has_games on those presets;
    without this, rostered players fall back to ESPN's stale splits."""
    svc = PlayerService()
    for period in CALENDAR_ROLLING_PRESETS:
        refresh_players_in_background(period, svc)


def refresh_players_in_background(time_period: StatTimePeriod, service: "PlayerService") -> None:
    """Rebuild a preset list without making a visitor wait for ESPN and the
    DB: the saved list is served meanwhile. At most one build per period runs
    at a time."""
    if time_period == StatTimePeriod.CUSTOM:
        return

    async def rebuild() -> dict:
        categories = await service.data_provider.get_ranking_categories()
        return await service._build_players(time_period, categories)

    refresh_in_background(_building, _build_key(time_period), rebuild, name=f"players-refresh-{time_period.value}")
    note_stale()


def _build_key(time_period: StatTimePeriod) -> tuple:
    # With the generation: nobody joins a build the nightly's clear overtook.
    return time_period, _cache_generation


def filter_by_availability(players: list[Player], availability: PlayerAvailability) -> list[Player]:
    """Players matching an availability filter, from ESPN's status field.
    free_agents keeps the list's order; waivers puts the soonest
    waiver_clears_at first (one without a date last), so a small limit
    returns the players about to clear."""
    if availability == PlayerAvailability.FREE_AGENTS:
        return [p for p in players if p.status == 'FREEAGENT']
    if availability == PlayerAvailability.WAIVERS:
        on_waivers = [p for p in players if p.status == 'WAIVERS']
        # ISO UTC strings with a Z suffix sort in time order.
        return sorted(on_waivers, key=lambda p: (p.waiver_clears_at is None, p.waiver_clears_at or ''))
    return players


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
        availability: PlayerAvailability = PlayerAvailability.ALL,
    ) -> PaginatedPlayers:
        """Get all players with pagination

        Args:
            page: Page number (1-indexed)
            limit: Number of players per page
            time_period: Time period for stats (season, last_night, last_7, last_15, last_30, custom)
            start: Start date, required when time_period is custom
            end: End date, required when time_period is custom
            availability: all, free_agents or waivers (see filter_by_availability)
        """
        is_preset = time_period != StatTimePeriod.CUSTOM
        categories = await self.data_provider.get_ranking_categories()
        reverse_categories = await self.data_provider.get_reverse_categories()

        if is_preset:
            cached = _windowed_players_cache.get(time_period)
            saved = _saved_list(cached) if cached is not None and cached['categories'] == categories else None
            built = await serve_saved(
                _building, _build_key(time_period), saved, lambda: self._build_players(time_period, categories),
                name=f"players-refresh-{time_period.value}",
            )
        else:
            built = await self._build_players(time_period, categories, start, end)
        all_players, total_count = built['players'], built['total_count']
        actual_start, actual_end = built['start'], built['end']

        if availability != PlayerAvailability.ALL:
            all_players = filter_by_availability(all_players, availability)
            total_count = len(all_players)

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
    ) -> dict:
        """Fetch both inputs and build the full list: a _windowed_players_cache
        entry, stored there for a preset."""
        is_preset = time_period != StatTimePeriod.CUSTOM
        generation = _cache_generation
        stat_split_id = StatTimePeriod.to_stat_split_id(time_period)
        previous = _windowed_players_cache.get(time_period) if is_preset else None
        # The two inputs are independent; fetching them together overlaps
        # the ESPN download with the DB round trips. A preset's aggregate is
        # read from the database only when box scores were written since
        # (see _preset_agg_cache).
        espn_players_df, (agg_df, actual_start, actual_end) = await asyncio.gather(
            self.data_provider.get_players_df(stat_split_id),
            compute_windowed_agg(time_period, self.data_provider.db_service, start, end),
        )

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
            usg_lookup = await _window_usg_lookup(
                self.data_provider.db_service, actual_start, actual_end,
            )
            players_df = merge_windowed_players_df(
                time_period, espn_players_df, agg_df, usg_lookup=usg_lookup,
            )
            all_players = self.response_builder.build_all_players_response(players_df, categories)
            total_count = len(players_df)
            built_ts = datetime.now()
            logger.info(
                f"Players list built: time_period={time_period.value}, {total_count} players, "
                f"window {actual_start}..{actual_end}"
            )
        # As old as the ESPN frame it was built from, not as new as the build.
        checked = datetime.now() - timedelta(seconds=freshness.players_frame_age_s(espn_players_df))
        built = {
            'players': all_players, 'total_count': total_count,
            'start': actual_start, 'end': actual_end,
            'categories': categories, 'ts': checked, 'built_ts': built_ts,
            'espn_df': espn_players_df, 'agg_df': agg_df,
        }
        if is_preset and generation == _cache_generation:
            _windowed_players_cache[time_period] = built
        return built
