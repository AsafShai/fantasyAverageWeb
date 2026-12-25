import asyncio
import logging
import time
from datetime import date as date_cls, datetime

import polars as pl
from fastapi import APIRouter, HTTPException, Query, Request
from typing import Optional

from app.models.matchup_models import DefRanks, DefValues, PlayerMatchupResponse
from app.models.projection_models import Projection, ProjectionStats, TeamMinutesPlayer, TeamMinutesRequest
from app.services.data_provider import DataProvider
from app.services.db_service import DBService
from app.services.depth_chart_service import DepthChartService, inactive_listing, without_inactive
from app.services import freshness, injury_service
from app.services.injury_service import OUT_STATUSES
from app.services.live_projection_service import LiveProjectionService
from app.services.nba_matchup_service import get_shared_matchup_service
from app.utils.name_matching import normalize_player_name
from app.utils.rate_limit import everyone, limiter
from app.utils.single_flight import serve_saved

router = APIRouter()
logger = logging.getLogger(__name__)

_matchup_service = get_shared_matchup_service()
_data_provider = DataProvider()
_projection_service = LiveProjectionService()
_depth_chart_service = DepthChartService()


@router.get('/dates', response_model=list[str])
async def get_known_game_dates() -> list[str]:
    """Game dates present in the feature store (newest first) — the options
    the what-if slate picker offers, so users never guess a date. The UI only
    shows these behind the past-slates feature flag (off in production)."""
    dates = await DBService().get_recent_game_dates()
    return [d.isoformat() for d in dates]


@router.get('/upcoming-dates', response_model=list[str])
async def get_upcoming_game_dates() -> list[str]:
    """The next 5 game days on the schedule (ISO dates) — the default slate
    options shown to every user."""
    return await _matchup_service.get_upcoming_game_dates()


@router.get('/current-slate-date', response_model=Optional[str])
async def get_current_slate_date() -> Optional[str]:
    """ISO date the default "Upcoming (live)" view currently resolves to, or
    None in the offseason. Independent of /today's player list — that list
    can be empty even when a real slate date is known (or vice versa isn't
    possible, but the two must never be inferred from each other), so the UI
    needs this to label the picker correctly in every state."""
    await _matchup_service.get_games_today()
    return _matchup_service.get_schedule_date()

# Per-slate response cache: the full pipeline (schedule + fantasy roster +
# batch model predict) is ~1-2s; repeat opens of the same slate are served
# instantly. Keyed only by dates the slate picker actually offers (see
# _is_known_slate_date), so the key space stays small by construction —
# no eviction/size-cap machinery needed. Cleared on the nightly refresh
# (ModelNightlyService._invalidate_inference_store) so it never serves
# pre-fold-in projections.
_RESPONSE_CACHE_TTL_S = freshness.MATCHUPS.fresh_s
_response_cache: dict[str, tuple[float, list[PlayerMatchupResponse]]] = {}
# Slate builds running now, for a visitor or behind one.
_building: dict = {}
# Bumped by clear_matchup_response_cache so a rebuild that started before the
# nightly invalidation never writes its pre-fold-in result back.
_cache_generation = 0


def clear_matchup_response_cache() -> None:
    global _cache_generation
    _cache_generation += 1
    _response_cache.clear()


# Bumped by apply_injury_changes so a slate built from the injury table as it was
# before a report landed is never cached (it would carry the old statuses).
_injury_generation = 0


def apply_injury_changes(changes: dict[str, Optional[str]]) -> None:
    """Patch injury_status in every cached slate from one injury-report update:
    normalized player name -> new status, or None when the player left the report.
    Only the injury field changes and each slate keeps its age, so injuries in a
    served slate are always as current as the latest report while the rest of the
    slate follows the normal cache rules. The exception is a slate where a
    player crossed into or out of OUT_STATUSES: it is dropped and built again."""
    global _injury_generation
    _injury_generation += 1
    if not changes:
        return
    for key, (cached_at, rows) in list(_response_cache.items()):
        # A player crossing into or out of Out/Doubtful moves his teammates'
        # default minutes: that slate is rebuilt, not patched.
        # Out to the minutes, not by the tag: a player ESPN lists as Out but
        # expects back is counted as playing until the report says Out.
        if any(
            (row.projection.counted_out if row.projection else row.injury_status in OUT_STATUSES) != (changes[name] in OUT_STATUSES)
            for row in rows
            if (name := normalize_player_name(row.player_name)) in changes
        ):
            del _response_cache[key]
            continue
        patched = [
            row.model_copy(update={
                'injury_status': changes[name],
                'injury_source': 'report' if changes[name] else None,
            })
            if (name := normalize_player_name(row.player_name)) in changes
            and row.injury_status != changes[name]
            else row
            for row in rows
        ]
        _response_cache[key] = (cached_at, patched)


async def _is_known_slate_date(date: str) -> bool:
    """Whether the slate picker offers this YYYYMMDD date: upcoming game days
    plus dates already in the feature store. Anything else is rejected before
    it costs a schedule fetch + model batch.

    Stored dates are checked first because that side is a single local-ish
    query, so a what-if date never pays for the upcoming-slate ESPN fetch as
    well. Same membership either way — the two sets are only ever unioned.
    """
    recent = await DBService().get_recent_game_dates()
    if date in {d.strftime('%Y%m%d') for d in recent}:
        return True
    upcoming = await _matchup_service.get_upcoming_game_dates()
    return date in {d.replace('-', '') for d in upcoming}


@router.get('/today', response_model=list[PlayerMatchupResponse])
async def get_matchups_today(
    date: Optional[str] = Query(
        default=None, pattern=r'^\d{8}$',
        description='YYYYMMDD — must be a date the slate picker offers (upcoming or stored)',
    )
) -> list[PlayerMatchupResponse]:
    # Cache first: only a date that already passed validation can be a key
    # here, so a hit never needs to revalidate — which otherwise costs a DB
    # round trip on the most common request of all.
    cache_key = date or 'today'
    hit = _response_cache.get(cache_key)
    if hit is not None:
        cached_at, rows = hit
        saved = freshness.MATCHUPS.saved(rows, time.monotonic() - cached_at)
        if date is None and rows[0].game_date and date_cls.fromisoformat(rows[0].game_date) < injury_service.today_et():
            # The default slate is the upcoming one: yesterday's is never served.
            saved = None
    elif date is not None and not await _is_known_slate_date(date):
        raise HTTPException(status_code=404, detail=f'Unknown slate date: {date}')
    else:
        saved = None
    # Visitors arriving while a slate is being built share that build. The
    # generations are part of the key so nobody joins one the nightly, or an
    # injury report, overtook (it may have read the statuses from before).
    return await serve_saved(
        _building, (cache_key, _cache_generation, _injury_generation), saved, lambda: _build_matchups(date, cache_key),
        name=f'matchups-rebuild-{cache_key}',
    )


def _projection_model(proj: dict) -> Projection:
    return Projection(**{**proj, 'stats': ProjectionStats(**proj['stats']) if proj['stats'] else None})


@router.post('/team-minutes', response_model=list[TeamMinutesPlayer])
@limiter.limit('60/minute')
@limiter.limit('600/minute', key_func=everyone)
async def team_minutes(request: Request, body: TeamMinutesRequest) -> list[TeamMinutesPlayer]:
    """What-if for one team of the upcoming slate, or of a coming game day: its players' default minutes
    and projections when exactly ``out`` do not play. The visitor's own view of
    who plays; nothing is stored."""
    games_today, players_df, charts = await asyncio.gather(
        _matchup_service.get_games_today(), _data_provider.get_players_df(stat_split_type_id=0),
        _depth_chart_service.get_on_depth_chart_names({body.team}),
    )
    slate_date = _matchup_service.get_schedule_date()
    if body.game_date is not None and slate_date is not None and body.game_date != slate_date:
        # Another day's slate: one of the coming game days the picker offers.
        # Anything else is a page left open overnight, still showing last
        # night's game: its what-if must not be answered with the next one.
        if body.game_date not in await _matchup_service.get_upcoming_game_dates():
            raise HTTPException(status_code=409, detail=f'The slate moved on to {slate_date}')
        games_today = await _matchup_service.get_games_today(date=body.game_date.replace('-', ''))
        if await injury_service.espn_return_dates() is None:
            # That slate was built with plain defaults: a what-if would not match it.
            raise HTTPException(status_code=503, detail='Who is out on that day is not known yet')
    game = games_today.get(body.team)
    if game is None:
        raise HTTPException(status_code=404, detail=f'{body.team} does not play on that slate')
    if not await _projection_service.has_minutes_model():
        # Without it nobody is significant and the answer would be plain
        # defaults that look like a result.
        raise HTTPException(status_code=503, detail='The minutes model is not available')
    projections = await _projection_service.project_today(
        without_inactive(players_df.filter(pl.col('Pro Team') == body.team), charts), {body.team: game},
        frozenset(normalize_player_name(n) for n in body.out), cache=False,
    )
    return [TeamMinutesPlayer(player_name=name, projection=_projection_model(proj)) for name, proj in projections.items()]


async def _build_matchups(date: Optional[str], cache_key: str) -> list[PlayerMatchupResponse]:
    """The full slate pipeline; caches a non-empty result under cache_key (unless the
    cache was invalidated since the build started, or an injury report landed
    while it was being built)."""
    generation = _cache_generation
    injury_generation = _injury_generation
    # Independent of one another: two ESPN reads, the players frame and the injury statuses, so they
    # overlap rather than queue. return_exceptions keeps each failure's
    # original handling — a slate/defense failure yields an empty response,
    # anything else still propagates.
    games_today, all_def, players_df = await asyncio.gather(
        _matchup_service.get_games_today(date=date),
        _matchup_service.get_all_def_data(),
        _data_provider.get_players_df(stat_split_type_id=0),
        return_exceptions=True,
    )
    if isinstance(games_today, BaseException) or isinstance(all_def, BaseException):
        failed = games_today if isinstance(games_today, BaseException) else all_def
        logger.error(f'Matchup data fetch failed, serving empty slate (date={date}): {type(failed).__name__}: {failed}', exc_info=failed)
        return []
    if isinstance(players_df, BaseException):
        raise players_df

    # The date the slate actually resolved to — explicit for a pinned date,
    # otherwise whatever get_games_today's default view landed on (None in
    # the offseason), so the UI can show which real day "Upcoming (live)" is.
    resolved_date = (
        datetime.strptime(date, '%Y%m%d').date().isoformat()
        if date is not None
        else _matchup_service.get_schedule_date()
    )

    def_ranks = all_def['ranks']
    def_values = all_def['values']
    league_avg_raw = all_def['league_avg_values']
    pace_map = all_def['pace']

    if not pace_map:
        league_avg_pace = 98.0
    else:
        league_avg_pace = sum(pace_map.values()) / len(pace_map)

    league_avg_def = DefValues(
        pts=league_avg_raw.get('pts', 0.0),
        reb=league_avg_raw.get('reb', 0.0),
        ast=league_avg_raw.get('ast', 0.0),
        stl=league_avg_raw.get('stl', 0.0),
        blk=league_avg_raw.get('blk', 0.0),
        three_pm=league_avg_raw.get('three_pm', 0.0),
        fg_pct=league_avg_raw.get('fg_pct', 0.0),
    )

    # The shared injury rule for the slate's day: NBA report where the team
    # submitted it, otherwise ESPN; none for a past slate.
    slate_day = date_cls.fromisoformat(resolved_date) if resolved_date else injury_service.today_et()
    injury_lookup = injury_service.badges_by_player(injury_service.injury_badges_from_frame(slate_day, players_df))
    # ESPN's expected return dates: shown with its statuses, and for a later
    # day they decide who is counted out (counted_out). None for a past slate.
    today = injury_service.today_et()
    returns = await injury_service.espn_return_dates() if slate_day >= today else {}
    # A later day without ESPN's dates: who is out is unknown, so plain 60/40 (None).
    out_names = None if slate_day > today and returns is None else injury_service.counted_out(slate_day, injury_lookup, returns)
    returns = returns or {}

    # The charts first (kept for two hours): the minutes must not take a
    # player who left the league as a teammate who plays.
    depth_chart_names = await _depth_chart_service.get_on_depth_chart_names(set(games_today.keys()))
    try:
        projections = await _projection_service.project_today(
            without_inactive(players_df, depth_chart_names), games_today, out_names,
        )
    except Exception as exc:
        logger.error(f'Live projection fetch failed, serving matchups without projections: {type(exc).__name__}: {exc}', exc_info=exc)
        projections = {}

    results: list[PlayerMatchupResponse] = []
    skipped_inactive = 0
    for row in players_df.to_dicts():
        pro_team: str = str(row.get('Pro Team', ''))
        game = games_today.get(pro_team)
        if game is None:
            continue
        team_chart = depth_chart_names.get(pro_team, set())
        on_depth_chart = normalize_player_name(row['Name']) in team_chart
        # An empty chart is a failed fetch/parse (get_on_depth_chart_names
        # returns an empty set then): it says nothing about who is retired.
        if team_chart and inactive_listing(row, on_depth_chart):
            skipped_inactive += 1
            continue
        opponent = game.opponent

        # def_ranks/def_values are season-to-date opponent defense — genuinely
        # empty before this season's first game is ingested. That's not a
        # reason to hide the player/projection too: fall back to neutral
        # values (rank 15 = league-average, matching the existing per-category
        # fallback below) rather than dropping the row entirely.
        team_pace = pace_map.get(opponent, league_avg_pace)
        opp_ranks = def_ranks.get(opponent, {})
        opp_vals = def_values.get(opponent, {})
        positions_raw: str = str(row.get('Positions', 'Unknown'))
        positions = [p.strip() for p in positions_raw.split(',') if p.strip() and p.strip() != 'Unknown']

        proj = projections.get(row['Name'])
        projection = _projection_model(proj) if proj is not None else None

        results.append(PlayerMatchupResponse(
            player_name=row['Name'],
            pro_team=pro_team,
            opponent=opponent,
            is_home=game.is_home,
            pace=round(team_pace, 1),
            league_avg_pace=round(league_avg_pace, 1),
            positions=positions,
            def_ranks=DefRanks(
                pts=opp_ranks.get('pts', 15),
                reb=opp_ranks.get('reb', 15),
                ast=opp_ranks.get('ast', 15),
                stl=opp_ranks.get('stl', 15),
                blk=opp_ranks.get('blk', 15),
                three_pm=opp_ranks.get('three_pm', 15),
                fg_pct=opp_ranks.get('fg_pct', 15),
            ),
            def_values=DefValues(
                pts=opp_vals.get('pts', 0.0),
                reb=opp_vals.get('reb', 0.0),
                ast=opp_vals.get('ast', 0.0),
                stl=opp_vals.get('stl', 0.0),
                blk=opp_vals.get('blk', 0.0),
                three_pm=opp_vals.get('three_pm', 0.0),
                fg_pct=opp_vals.get('fg_pct', 0.0),
            ),
            league_avg_def_values=league_avg_def,
            projection=projection,
            game_date=resolved_date,
            on_depth_chart=on_depth_chart,
            injury_status=(badge := injury_lookup.get(normalize_player_name(row['Name']))) and badge.status,
            injury_source=badge.source if badge else None,
            injury_return=(
                back.isoformat() if badge and badge.source == 'espn'
                and (back := returns.get(normalize_player_name(row['Name']))) else None
            ),
        ))

    logger.info(
        f'Matchups built for slate {resolved_date}: {len(games_today)} teams playing, '
        f'{len(results)} players, {sum(1 for r in results if r.projection is not None)} with projections, '
        f'{skipped_inactive} inactive listings skipped'
    )
    if (
        results
        and generation == _cache_generation
        and injury_generation == _injury_generation
    ):
        # As old as the players it was built from, not as new as the build.
        _response_cache[cache_key] = (time.monotonic() - freshness.players_frame_age_s(players_df), results)
    return results
