"""Player-page projection: resolve an NBA player's next scheduled game from the
ESPN schedule, then project that game off the live feature store.

Distinct from the Projections page, which starts from a slate and projects every
player in it — here the player is fixed and the slate has to be found.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta

import polars as pl
from zoneinfo import ZoneInfo

from app.models.projection_models import PlayerNextGameProjection, ProjectionStats
from app.services.data_provider import get_data_provider
from app.services.db_service import DBService
from app.services.depth_chart_service import DepthChartService, without_inactive
from app.services import injury_service
from app.services.live_projection_service import LiveProjectionService
from app.services.nba_matchup_service import get_shared_matchup_service
from app.services.nba_player_catalog import get_player_bio
from app.services.schedule_service import games_by_team_from_pro_team_schedules
from app.utils.team_abbr_map import canonical_abbr, team_id_for_abbr
from model_stats_inference.espn.teams import TEAM_ID_TO_ABBR

logger = logging.getLogger(__name__)

_LOOKAHEAD_DATES = 5
# How far past the default slate the season schedule is searched; the same
# window get_upcoming_game_dates scans.
_LOOKAHEAD_DAYS = 14
_LOOKBACK_DATES = 10


class PlayerNextGameService:
    def __init__(self) -> None:
        self._matchups = get_shared_matchup_service()
        self._projections = LiveProjectionService()

    async def next_game_projection(
        self, player_id: str | int, minutes: float | None = None
    ) -> PlayerNextGameProjection | None:
        """The player's next scheduled game, projected. Between seasons there is
        no next game, so it falls back to the team's most recent played game —
        the same what-if view the Projections page's past slates give."""
        bio = get_player_bio(player_id)
        if bio is None:
            return None
        team = canonical_abbr(bio.team_abbr)

        found = await self._find_next_game(team)
        scheduled = found is not None
        if found is None:
            found = await self._find_recent_game(team)
        if found is None:
            return None
        game_date, opponent, is_home = found

        # The same default minutes as the Projections page: his team's roster,
        # and who the injury report of the game's day has as Out or Doubtful.
        roster, out_names = None, frozenset()   # out_names None: unknown, plain default
        try:
            players_df = await get_data_provider().get_players_df(stat_split_type_id=0)
            roster = players_df.filter(pl.col('Pro Team') == team)
            if scheduled:
                day = date.fromisoformat(game_date)
                badges = injury_service.badges_by_player(injury_service.injury_badges_from_frame(day, roster))
                out_names = await injury_service.counted_out_on(day, badges)
            roster = without_inactive(roster, await DepthChartService().get_on_depth_chart_names({team}))
        except Exception as exc:
            logger.warning(f"Next game for {team}: no roster for the minutes model, plain default: {type(exc).__name__}: {exc}")
        proj = await self._projections.project_next_game(
            bio.display_name, opponent, is_home, minutes, team=team, players_df=roster, out_names=out_names,
        )
        if proj is None:
            return None
        return PlayerNextGameProjection(
            player_name=bio.display_name,
            team=team,
            game_date=game_date,
            opponent=opponent,
            is_home=is_home,
            scheduled=scheduled,
            default_minutes=proj['default_minutes'],
            base_minutes=proj['base_minutes'],
            counted_out=proj['counted_out'],
            out_teammates=proj['out_teammates'],
            out_unseen=proj['out_unseen'],
            out_known=proj['out_known'],
            status=proj['status'],
            reason=proj['reason'],
            stats=ProjectionStats(**proj['stats']) if proj['stats'] else None,
        )

    async def _find_next_game(self, team: str) -> tuple[str, str, bool] | None:
        """(iso date, opponent abbr, is_home) for the team's next game, or None."""
        games = await self._matchups.get_games_today()
        resolved = self._matchups.get_schedule_date()
        info = games.get(team)
        # Tonight's slate stays the default until its last game ends: a team
        # whose own game is already over plays next on a later day.
        if info is not None and resolved and not getattr(info, 'finished', False):
            return resolved, canonical_abbr(info.opponent), info.is_home

        try:
            return await self._next_from_season_schedule(team, resolved)
        except Exception as exc:
            logger.warning(f"Next game for {team}: season schedule unavailable, scanning scoreboards: "
                           f"{type(exc).__name__}: {exc}")

        for iso in await self._matchups.get_upcoming_game_dates(count=_LOOKAHEAD_DATES):
            if iso == resolved:
                continue
            day_games = await self._matchups.get_games_today(iso.replace('-', ''))
            info = day_games.get(team)
            if info is not None:
                return iso, canonical_abbr(info.opponent), info.is_home
        return None

    @staticmethod
    async def _next_from_season_schedule(team: str, resolved: str | None) -> tuple[str, str, bool] | None:
        """The team's first game after the default slate, from ESPN's full-season
        schedule (one request, cached 24h and shared with the schedule page)
        instead of one scoreboard per upcoming game day. The default slate itself
        was already checked by the caller, so only later days count."""
        team_id = team_id_for_abbr(team)
        if team_id is None:
            return None
        payload = await get_data_provider().get_pro_team_schedules()
        today = datetime.now(ZoneInfo('America/New_York')).date()
        after = max(today, date.fromisoformat(resolved)) if resolved else today
        last = today + timedelta(days=_LOOKAHEAD_DAYS)
        for game in games_by_team_from_pro_team_schedules(payload).get(team_id, []):
            if after < game.game_date <= last:
                return game.game_date.isoformat(), TEAM_ID_TO_ABBR[game.opponent_id], game.is_home
        return None

    async def _find_recent_game(self, team: str) -> tuple[str, str, bool] | None:
        """Offseason fallback: the team's latest played game, from the dates the
        feature store already knows about."""
        dates = await DBService().get_recent_game_dates()
        for day in dates[:_LOOKBACK_DATES]:
            iso = day.isoformat()
            day_games = await self._matchups.get_games_today(iso.replace('-', ''))
            info = day_games.get(team)
            if info is not None:
                return iso, canonical_abbr(info.opponent), info.is_home
        return None
