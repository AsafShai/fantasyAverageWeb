import asyncio
import logging
from datetime import date, datetime, timedelta
from typing import List, Mapping, Optional

import polars as pl

from app.models import TeamTonight, TeamDetail, TeamPlayers, Team, TeamRosterPlayer, StatTimePeriod, with_live
from app.exceptions import InvalidParameterError, ResourceNotFoundError, DataSourceError
from app.services import freshness
from app.services.data_provider import DataProvider
from app.services.player_service import compute_windowed_agg, merge_windowed_players_df, _window_usg_lookup
from app.builders.response_builder import ResponseBuilder
from app.utils.utils import is_team_exists
from app.config import settings

def _team_value(df: Optional[pl.DataFrame], team_id: int, column: str) -> Optional[float]:
    if df is None or column not in df.columns or 'team_id' not in df.columns:
        return None
    rows = df.filter(pl.col('team_id') == team_id)[column]
    return float(rows[0]) if len(rows) else None


def team_tonight(
    team_id: int,
    official: tuple[pl.DataFrame, pl.DataFrame],
    live: tuple[pl.DataFrame, pl.DataFrame],
    official_slots: Mapping[str, int],
    live_slots: Mapping[str, int],
    starters_live: int,
) -> TeamTonight:
    """What tonight added for ``team_id``: ``official`` and ``live`` are
    (averages, rankings) frames, the live ones the settled flavour (finished
    games only), so GP and points move as games go final. Slots come from
    the in-progress flavour, so a starter in a live game shows "+1 live"."""
    def delta(column: str, frames: int) -> float:
        before = _team_value(official[frames], team_id, column)
        after = _team_value(live[frames], team_id, column)
        return 0.0 if before is None or after is None else after - before

    slots = {slot: int(n - official_slots.get(slot, 0)) for slot, n in live_slots.items()
             if n - official_slots.get(slot, 0) > 0}
    return TeamTonight(
        gp=int(round(delta('GP', 0))),
        points=round(delta('TOTAL_POINTS', 1), 2),
        slots=slots,
        starters_live=starters_live,
    )


class TeamService:
    """Service for team-related operations"""

    def __init__(self):
        self.data_provider = DataProvider()
        self.response_builder = ResponseBuilder()
        self.logger = logging.getLogger(__name__)

    async def get_team_detail(
        self,
        team_id: int,
        time_period: StatTimePeriod = StatTimePeriod.SEASON,
        start: Optional[date] = None,
        end: Optional[date] = None,
    ) -> TeamDetail:
        """Get detailed team statistics including roster and ESPN link

        Args:
            team_id: Team ID
            time_period: Time period for player stats
            start: Start date, required when time_period is custom
            end: End date, required when time_period is custom
        """
        if time_period == StatTimePeriod.CUSTOM and (start is None or end is None):
            raise InvalidParameterError("custom time_period requires both start and end")

        stat_split_id = StatTimePeriod.to_stat_split_id(time_period)

        # None while LIVE_STANDINGS_ENABLED is off: official frames, no ``live`` block.
        live_state = await self.data_provider.get_live_state(include_finals=True)
        live = live_state is not None
        if live:
            _, averages_df, rankings_df = await self.data_provider.get_all_dataframes(live=True)
            # The shooting totals stand beside the averages, so they count the same games: finished ones.
            totals_df = await self.data_provider.get_totals_df(live=True, settled=True)
        else:
            totals_df, averages_df, rankings_df = await self.data_provider.get_all_dataframes()

        if totals_df is None or averages_df is None or rankings_df is None:
            raise ResourceNotFoundError("Unable to process ESPN data")

        if not is_team_exists(team_id, totals_df):
            raise ResourceNotFoundError(f"Team with ID {team_id} not found")

        # The DB aggregation behind the windowed stats doesn't depend on the
        # ESPN players fetch below it, so start it now and let it run
        # alongside that fetch instead of waiting for it to finish first.
        agg_task = asyncio.ensure_future(
            compute_windowed_agg(time_period, self.data_provider.db_service, start, end)
        )

        categories = await self.data_provider.get_ranking_categories()

        players_list = None
        slot_usage_map = {}
        actual_start = None
        actual_end = None
        try:
            try:
                # get_all_dataframes() above already fetched totals for this
                # request, so hand that raw payload to get_slot_usage instead
                # of letting it re-fetch the same data itself.
                cached_raw = self.data_provider.cached_totals_raw()
                players_df, slot_usage_map, lineup_slots = await asyncio.gather(
                    self.data_provider.get_players_df(stat_split_id),
                    (self.data_provider.get_slot_usage(raw=cached_raw, live=True) if live
                     else self.data_provider.get_slot_usage(raw=cached_raw)),
                    self.data_provider.get_lineup_slots(),
                )
                if players_df is not None:
                    agg_df, actual_start, actual_end = await agg_task
                    usg_lookup = await _window_usg_lookup(
                        self.data_provider.db_service, actual_start, actual_end,
                    )
                    players_df = merge_windowed_players_df(
                        time_period, players_df, agg_df, usg_lookup=usg_lookup,
                    )
                    team_players_df = self._filter_team_players(players_df, team_id)
                    players_list = [
                        TeamRosterPlayer(**player.model_dump(), lineup_slot=lineup_slots.get(player.player_id))
                        for player in self.response_builder.build_players_list(team_players_df, categories)
                    ]
            except Exception as e:
                self.logger.warning(f"Player data unavailable for team {team_id}, serving team without roster: {type(e).__name__}: {e}")
        finally:
            if not agg_task.done():
                agg_task.cancel()
            try:
                await agg_task
            except (Exception, asyncio.CancelledError):
                pass

        espn_url = f"https://fantasy.espn.com/basketball/team?leagueId={settings.league_id}&teamId={team_id}"
        team_slot_usage = slot_usage_map.get(team_id, {})

        response = self.response_builder.build_team_detail_response(
            team_id, totals_df, averages_df, rankings_df, players_list, espn_url,
            team_slot_usage, data_date=self.data_provider.get_data_date(),
            actual_start=actual_start, actual_end=actual_end, categories=categories,
        )
        if live_state is not None and live_state.active:
            response.tonight = await self._tonight(team_id, averages_df, rankings_df, team_slot_usage)
        return with_live(response, live_state)

    async def _tonight(self, team_id: int, averages_df, rankings_df, live_slots) -> Optional[TeamTonight]:
        """None on any failure: the team page then shows no "+N" markers."""
        try:
            _, official_avg, official_rank = await self.data_provider.get_all_dataframes()
            official_slots = (await self.data_provider.get_slot_usage(
                raw=self.data_provider.cached_totals_raw())).get(team_id, {})
            starters = await self.data_provider.get_starters_live(team_id)
            return team_tonight(team_id, (official_avg, official_rank), (averages_df, rankings_df),
                                official_slots, live_slots, starters)
        except Exception as e:
            self.logger.warning(f"Tonight deltas unavailable for team {team_id}: {type(e).__name__}: {e}")
            return None
    
    async def get_teams_list(self) -> List[Team]:
        """Get list of all teams. Falls back to identity-only data (no stats
        yet, e.g. preseason) when stat totals aren't available — the teams
        themselves still exist on ESPN's side even before games are played."""
        try:
            totals_df = await self.data_provider.get_totals_df()
            teams = self._extract_teams_from_dataframe(totals_df)
            if teams:
                return await self._with_abbrevs(teams)
        except DataSourceError:
            pass

        team_names = await self.data_provider.get_team_names()
        teams = [Team(team_id=int(t['team_id']), team_name=t['team_name']) for t in team_names]
        if not teams:
            raise ResourceNotFoundError("No teams found in the data")

        return await self._with_abbrevs(teams)
    
    async def get_team_players(self, team_id: int) -> TeamPlayers:
        """Get players for a specific team by team ID"""
        players_df = await self.data_provider.get_players_df()
        if players_df is None:
            raise Exception("Unable to process player data")

        team_players = self._filter_team_players(players_df, team_id)
        as_of = datetime.now() - timedelta(seconds=freshness.players_frame_age_s(players_df))

        if team_players.is_empty():
            # A valid team with no roster yet (e.g. pre-draft) is a real, empty
            # state — not a lookup failure. team_id validity is already checked
            # by the caller via is_team_exists.
            return TeamPlayers(team_id=team_id, players=[], last_updated=as_of)

        return self.response_builder.build_team_players_response(team_players, last_updated=as_of)
    
    async def _with_abbrevs(self, teams: List[Team]) -> List[Team]:
        """ESPN's short team code (DOR, ASAF, …). Missing codes leave the name as-is."""
        try:
            abbrevs = await self.data_provider.get_team_abbrevs()
        except Exception as e:
            self.logger.warning(f"Team abbreviations unavailable: {type(e).__name__}: {e}")
            return teams
        if not isinstance(abbrevs, dict) or not abbrevs:
            return teams
        return [
            team.model_copy(update={"abbrev": abbrevs[team.team_id]}) if team.team_id in abbrevs else team
            for team in teams
        ]

    def _extract_teams_from_dataframe(self, totals_df) -> List[Team]:
        """Extract teams list from dataframe with validation"""
        teams = []
        for team_id, team_name in zip(totals_df['team_id'].to_list(), totals_df['team_name'].to_list()):
            if team_id and team_name:
                teams.append(Team(team_id=int(team_id), team_name=str(team_name).strip()))
        return teams
    
    def _filter_team_players(self, players_df, team_id: int):
        """Filter players for a specific team"""
        return players_df.filter(pl.col('team_id') == team_id)
