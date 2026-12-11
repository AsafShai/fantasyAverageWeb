import logging

import polars as pl
from datetime import datetime, timezone
from typing import Dict, Optional
from app.utils.constants import (
    ESPN_COLUMN_MAP, ALL_CATEGORIES, INTEGER_COLUMNS, PRO_TEAM_MAP, POSITION_MAP, LINEUP_SLOT_MAP,
    RANKING_CATEGORIES, RATIO_CATEGORIES
)
from app.services.stats_calculator import StatsCalculator
from app.config import settings
from app.utils.roster_slots import SLOT_CAPS
from app.utils.espn_stat_map import STAT_ID_TO_CATEGORY, NON_RANKING_STAT_KEYS, UNSUPPORTED_CATEGORIES
from app.utils.frames import dicts_frame


# ESPN statSourceId: 0 = actual stats, 1 = projections.
ACTUAL_STAT_SOURCE_ID = 0

SLOT_MAP = {0: 'PG', 1: 'SG', 2: 'SF', 3: 'PF', 4: 'C', 5: 'G', 6: 'F', 11: 'UTIL'}


class DataTransformer:
    """Transforms raw ESPN data into clean Polars DataFrames"""

    def __init__(self):
        self.logger = logging.getLogger(__name__)
        self.stats_calculator = StatsCalculator()

    @staticmethod
    def stat_columns_to_keep(categories: list[str] = None) -> list[str]:
        """Stat columns worth materializing for a league scoring `categories`.

        ESPN's stat lines carry every stat it tracks -- per-game rates, streaks,
        double-doubles, missed shots -- and STAT_ID_TO_CATEGORY can now name all
        of them. Naming a stat is not a reason to keep it: the ones worth
        carrying are the fixed set every response is built from, plus whatever
        this league actually scores, plus the raw quantities a scored ratio is
        rebuilt from. Everything else is width nothing reads.

        MIN is kept explicitly -- it is not a ranking category, but player
        responses report it directly.
        """
        resolved = list(categories or [])
        sources = [src for c in resolved for src in RATIO_CATEGORIES.get(c, ())]
        return list(dict.fromkeys(ALL_CATEGORIES + ['MIN'] + resolved + sources))

    def _keep_stat_columns(self, df: pl.DataFrame, categories: list[str] = None) -> pl.DataFrame:
        """Drop stat columns outside `stat_columns_to_keep`, leaving non-stat
        columns (player/team identity, ratings, status) untouched."""
        keep = set(self.stat_columns_to_keep(categories))
        known_stats = set(ESPN_COLUMN_MAP.values())
        return df.select([c for c in df.columns if c not in known_stats or c in keep])

    @staticmethod
    def _fill_missing_zero(df: pl.DataFrame) -> pl.DataFrame:
        """pandas ``df[cols].fillna(0)`` for every column but player_id: a
        missing number reads 0; a missing text value (fantasy_team_name of a
        free agent) stays null — pandas put the int 0 there, and every reader
        treats both as "no team"."""
        exprs = []
        for c, dtype in df.schema.items():
            if c == 'player_id':
                continue
            if dtype.is_float():
                exprs.append(pl.col(c).fill_nan(0.0).fill_null(0.0))
            elif dtype.is_numeric():
                exprs.append(pl.col(c).fill_null(0))
            elif dtype == pl.Null:
                exprs.append(pl.lit(0).alias(c))
        return df.with_columns(exprs) if exprs else df

    def resolve_ranking_categories(self, espn_data: Dict) -> list[str]:
        """Determine this league's actual scoring categories from ESPN's
        settings.scoringSettings.scoringItems (present when the standings
        request includes the mSettings view). Falls back to the historical
        fixed 8-category default (RANKING_CATEGORIES) whenever the settings
        are missing, unparseable, or don't map to any known category — this
        keeps behavior unchanged for the current league and for the DB
        fallback path, which is fixed to that same default schema."""
        try:
            scoring_items = espn_data.get('settings', {}).get('scoringSettings', {}).get('scoringItems', [])
            if not scoring_items:
                return list(RANKING_CATEGORIES)

            categories: list[str] = []
            for item in scoring_items:
                stat_id = item.get('statId')
                category = STAT_ID_TO_CATEGORY.get(stat_id)
                if category is None:
                    self.logger.warning(
                        f"League scores unknown ESPN statId {stat_id}; it will be missing from "
                        "rankings. Add it to STAT_ID_TO_CATEGORY."
                    )
                    continue
                if category in UNSUPPORTED_CATEGORIES:
                    self.logger.warning(
                        f"League scores {category}, which this app cannot compute; it will be "
                        "missing from rankings."
                    )
                    continue
                if category not in NON_RANKING_STAT_KEYS and category not in categories:
                    categories.append(category)

            return categories if categories else list(RANKING_CATEGORIES)
        except Exception as e:
            self.logger.warning(f"Error resolving ranking categories from ESPN settings, using default: {e}")
            return list(RANKING_CATEGORIES)

    def resolve_reverse_categories(self, espn_data: Dict) -> set:
        """Determine which of this league's categories are reverse-scored
        (lower raw value = better, e.g. turnovers) from ESPN's
        settings.scoringSettings.scoringItems[].isReverseItem flag. Falls back
        to an empty set (no known reverse categories) on missing/unparseable
        settings — same fixed-default posture as resolve_ranking_categories."""
        try:
            scoring_items = espn_data.get('settings', {}).get('scoringSettings', {}).get('scoringItems', [])
            reverse: set = set()
            for item in scoring_items:
                if not item.get('isReverseItem'):
                    continue
                category = STAT_ID_TO_CATEGORY.get(item.get('statId'))
                if category and category not in NON_RANKING_STAT_KEYS:
                    reverse.add(category)
            return reverse
        except Exception as e:
            self.logger.warning(f"Error resolving reverse categories from ESPN settings, using none: {e}")
            return set()

    def resolve_trade_deadline(self, espn_data: Dict) -> Optional[datetime]:
        """Determine the league's trade deadline from ESPN's
        settings.tradeSettings.deadlineDate (epoch milliseconds, present when
        the standings request includes the mSettings view). Returns None
        when the key is missing or unparseable."""
        try:
            deadline_ms = espn_data.get('settings', {}).get('tradeSettings', {}).get('deadlineDate')
            if not deadline_ms:
                return None
            return datetime.fromtimestamp(deadline_ms / 1000, tz=timezone.utc)
        except Exception as e:
            self.logger.warning(f"Error resolving trade deadline from ESPN settings: {e}")
            return None

    def resolve_standings_updated_at(self, espn_data: Dict) -> Optional[datetime]:
        """When ESPN last refreshed the league's stats, from
        status.standingsUpdateDate (epoch milliseconds). ESPN sets it once a
        night when its stat run lands, so it is the time the data actually
        changed, not the time we fetched it. None when missing or unparseable."""
        try:
            updated_ms = espn_data.get('status', {}).get('standingsUpdateDate')
            if not updated_ms:
                return None
            return datetime.fromtimestamp(updated_ms / 1000, tz=timezone.utc)
        except Exception as e:
            self.logger.warning(f"Error resolving standings update date from ESPN status: {e}")
            return None

    def parse_slot_usage(self, espn_data: Dict) -> Dict[int, Dict[str, int]]:
        """Parse slot usage from mMatchupScore data. Returns {team_id: {slot_name: games_used}}"""
        result: Dict[int, Dict[str, int]] = {}
        try:
            schedule = espn_data.get('schedule', [])
            if not schedule:
                return result
            for matchup in schedule:
                for team in matchup.get('teams', []):
                    team_id = team.get('teamId')
                    stat_by_slot = team.get('cumulativeScore', {}).get('statBySlot', {})
                    if team_id is None or not stat_by_slot:
                        continue
                    if team_id not in result:
                        result[team_id] = {name: 0 for name in SLOT_CAPS}
                    for slot_id_str, slot_data in stat_by_slot.items():
                        slot_name = SLOT_MAP.get(int(slot_id_str))
                        if slot_name and slot_data.get('statId') == 42:
                            result[team_id][slot_name] = int(slot_data.get('value', 0))
        except Exception as e:
            self.logger.warning(f"Error parsing slot usage data: {e}")
        return result

    def parse_lineup_slots(self, espn_data: Dict) -> Dict[int, str]:
        """Parse each rostered player's current lineup slot from mRoster data.
        Returns {espn_player_id: slot_label}; unknown slot ids are skipped."""
        result: Dict[int, str] = {}
        try:
            for team in (espn_data or {}).get('teams', []):
                for entry in (team.get('roster') or {}).get('entries', []):
                    player_id = entry.get('playerId')
                    slot = LINEUP_SLOT_MAP.get(entry.get('lineupSlotId'))
                    if player_id is not None and slot:
                        result[int(player_id)] = slot
        except Exception as e:
            self.logger.warning(f"Error parsing lineup slots: {e}")
        return result

    def raw_all_players_to_df(self, espn_data: Dict, stat_split_type_id: int = 0, fantasy_team_map: Dict[int, str] = None,
                              categories: list[str] = None) -> pl.DataFrame:
        """
        Convert ESPN kona_player_info API data to DataFrame (all 500 players including FA/waivers)
        Args:
            espn_data: Raw ESPN API response with 'players' array
            stat_split_type_id: ESPN stat split type (0=season, 1=last7, 2=last15, 3=last30)
            fantasy_team_map: Optional dict mapping fantasy team_id -> team_name
            categories: league's active scoring categories; stat columns outside
                        the fixed set and these are dropped (see stat_columns_to_keep)
        Returns:
            Clean DataFrame with proper columns and types, including status and injured fields
        """
        try:
            if not espn_data or 'players' not in espn_data:
                raise ValueError("Invalid ESPN players data structure")

            all_players = []
            for player_entry in espn_data.get('players', []):
                player = player_entry.get('player', {})
                status = player_entry.get('status', 'UNKNOWN')
                team_id = player_entry.get('onTeamId', 0)
                ratings = player_entry.get('ratings', {})

                player_name = player.get('fullName', 'Unknown')
                espn_player_id = player.get('id') or player_entry.get('id')
                pro_team_id = player.get('proTeamId', 0)
                pro_team = PRO_TEAM_MAP.get(pro_team_id, 'Unknown')
                injured = bool(player.get('injured', False))
                # ESPN's own status (ACTIVE, OUT, DAY_TO_DAY, INJURY_RESERVE, ...):
                # the injury badge's fallback when the NBA report does not cover him.
                injury_status = player.get('injuryStatus') or None
                fantasy_team_name = (fantasy_team_map or {}).get(team_id)
                # ESPN sets waiverProcessDate (epoch ms) on a player who is on
                # waivers: the moment he clears and becomes a free agent.
                waiver_ms = player_entry.get('waiverProcessDate') if status == 'WAIVERS' else None
                waiver_clears_at = (
                    datetime.fromtimestamp(waiver_ms / 1000, tz=timezone.utc).isoformat().replace('+00:00', 'Z')
                    if waiver_ms else None
                )

                season_rating = ratings.get('0', {}).get('totalRating')
                last7_rating = ratings.get('1', {}).get('totalRating')
                last15_rating = ratings.get('2', {}).get('totalRating')
                last30_rating = ratings.get('3', {}).get('totalRating')

                positions = "Unknown"
                if 'eligibleSlots' in player:
                    slots = [POSITION_MAP.get(slot, '') for slot in player['eligibleSlots'] if 0 <= slot <= 4]
                    positions = ", ".join(filter(None, slots)) or "Unknown"

                stats = player.get('stats', [])
                matches = [
                    stat for stat in stats
                    if stat.get('scoringPeriodId') == 0 and stat.get('statSplitTypeId') == stat_split_type_id and stat.get('seasonId') == settings.season_id
                ]
                # ESPN can list the projected line (statSourceId 1) for the same
                # split next to the actual one, in either order — always read the actual.
                matches.sort(key=lambda stat: stat.get('statSourceId', ACTUAL_STAT_SOURCE_ID) != ACTUAL_STAT_SOURCE_ID)
                for stat in matches:
                    player_stats = stat.get('stats', {})
                    # ESPN tags this split with the current season before any games
                    # have been played, but leaves 'stats' empty — treat that as a
                    # real zero row (0 GP) rather than dropping the player, so the
                    # DataFrame always has every ESPN_COLUMN_MAP column.
                    mapped_stats: Dict[str, object] = {col: 0 for col in ESPN_COLUMN_MAP.values()}
                    mapped_stats.update({
                        ESPN_COLUMN_MAP[key]: value
                        for key, value in player_stats.items()
                        if key in ESPN_COLUMN_MAP
                    })

                    mapped_stats.update({
                        'Name': player_name,
                        'player_id': int(espn_player_id) if espn_player_id is not None else None,
                        'team_id': team_id,
                        'Pro Team': pro_team,
                        'Positions': positions,
                        'status': status,
                        'injured': injured,
                        'injury_status': injury_status,
                        'fantasy_team_name': fantasy_team_name,
                        'season_rating': season_rating,
                        'last7_rating': last7_rating,
                        'last15_rating': last15_rating,
                        'last30_rating': last30_rating,
                        'waiver_clears_at': waiver_clears_at,
                    })

                    all_players.append(mapped_stats)
                    break

            if not all_players:
                raise ValueError("No valid player data found")

            df = dicts_frame(all_players)
            # Keep player_id nulls intact (fillna(0) would create bogus /player/0 links).
            df = self._fill_missing_zero(df)
            return self._organize_player_columns(self._keep_stat_columns(df, categories))

        except Exception as e:
            self.logger.error(f"Error transforming ESPN players data to DataFrame: {e}")
            raise Exception("Error transforming ESPN players data to DataFrame")

    def raw_players_to_df(self, espn_players_data: Dict, stat_split_type_id: int = 0,
                          categories: list[str] = None) -> pl.DataFrame:
        """
        Convert raw ESPN API players data to DataFrame
        Args:
            espn_players_data: Raw ESPN API response
            stat_split_type_id: ESPN stat split type (0=season, 1=last7, 2=last15, 3=last30)
            categories: league's active scoring categories (see stat_columns_to_keep)
        Returns:
            Clean DataFrame with proper columns and types
        """
        try:
            if not espn_players_data or 'teams' not in espn_players_data:
                raise ValueError("Invalid ESPN players data structure")
            
            all_players = []
            for team in espn_players_data['teams']:
                team_id = team['id']
                if 'roster' in team and 'entries' in team['roster']:
                    for entry in team['roster']['entries']:
                        player_stats = self._extract_player_stats(entry, team_id, stat_split_type_id)
                        if player_stats:  # Only add if we got valid stats
                            all_players.append(player_stats)
            
            if not all_players:
                raise ValueError("No valid player data found")
            df = self._fill_missing_zero(dicts_frame(all_players))
            return self._organize_player_columns(self._keep_stat_columns(df, categories))
            
        except Exception as e:
            self.logger.error(f"Error transforming ESPN players data to DataFrame: {e}")
            raise Exception("Error transforming ESPN players data to DataFrame")

    def raw_standings_to_team_names(self, espn_standings_data: Dict) -> list:
        """
        Extract just team_id/team_name from the same standings payload, independent
        of valuesByStat — team identity exists on ESPN's side even before any
        games are played, unlike per-team stat totals.
        """
        if not espn_standings_data or 'teams' not in espn_standings_data:
            return []
        return [
            {"team_id": team['id'], "team_name": team['name'].strip()}
            for team in espn_standings_data['teams']
            if 'id' in team and team.get('name')
        ]

    def raw_standings_to_team_abbrevs(self, espn_standings_data: Dict) -> Dict[int, str]:
        if not espn_standings_data or 'teams' not in espn_standings_data:
            return {}
        return {
            team['id']: team.get('abbrev') or str(team['id'])
            for team in espn_standings_data['teams']
            if 'id' in team
        }

    def raw_standings_to_totals_df(self, espn_standings_data: Dict, categories: list[str] = None) -> pl.DataFrame:
        """
        Convert raw ESPN API standings data to totals DataFrame
        Args:
            espn_standings_data: Raw ESPN API response
            categories: league's active ranking categories (defaults to RANKING_CATEGORIES).
                        Any category here beyond the fixed default set (e.g. TO) is kept
                        as an extra column if ESPN's payload carries a value for it.
        Returns:
            Clean totals DataFrame with proper columns and types
        """
        try:
            if not espn_standings_data or 'teams' not in espn_standings_data:
                raise ValueError("Invalid ESPN standings data structure")
            
            # Extract team data from ESPN response. ESPN omits valuesByStat
            # entirely before any games are played (preseason) — that's a real
            # zero-stat team, not a missing one, so synthesize zeros rather than
            # drop the team (same treatment as the players zero-row case).
            teams_data = []
            for team in espn_standings_data['teams']:
                if 'id' in team and 'name' in team:
                    values_by_stat = team.get('valuesByStat') or {key: 0 for key in ESPN_COLUMN_MAP}
                    team_data = {
                        "team_id": team['id'],
                        "team_name": team['name'].strip(),
                        **values_by_stat
                    }
                    teams_data.append(team_data)

            if not teams_data:
                raise ValueError("No valid team data found")
                
            df = dicts_frame(teams_data)
            return self._transform_standings_dataframe(df, categories)
            
        except Exception as e:
            self.logger.error(f"Error transforming ESPN standings data to totals DataFrame: {e}")
            raise Exception("Error transforming ESPN standings data to totals DataFrame")
    
    def totals_to_averages_df(self, totals_df: pl.DataFrame, categories: list[str] = None) -> pl.DataFrame:
        """
        Calculate per-game averages from totals DataFrame
        Args:
            totals_df: DataFrame with total stats
            categories: league's active ranking categories (defaults to RANKING_CATEGORIES)
        Returns:
            DataFrame with per-game averages
        """
        return self.stats_calculator.calculate_per_game_averages(totals_df, categories)
    
    def averages_to_rankings_df(self, averages_df: pl.DataFrame, reverse_categories: set = None) -> pl.DataFrame:
        """
        Calculate rankings from averages DataFrame
        Args:
            averages_df: DataFrame with per-game averages
            reverse_categories: category codes where a lower raw value is better
                                 (e.g. turnovers) — see resolve_reverse_categories
        Returns:
            DataFrame with rankings and total points
        """
        return self.stats_calculator.calculate_rankings(averages_df, reverse_categories)
    
    def _extract_player_stats(self, entry: Dict, team_id: int, stat_split_type_id: int = 0) -> Dict:
        """Extract player stats from ESPN API data"""
        try:
            if 'playerPoolEntry' not in entry or 'player' not in entry['playerPoolEntry']:
                return {}

            player = entry['playerPoolEntry']['player']

            # Extract basic player info
            player_name = player.get('fullName', 'Unknown')
            espn_player_id = player.get('id') or entry.get('playerId')
            pro_team_id = player.get('proTeamId', 0)
            pro_team = PRO_TEAM_MAP.get(pro_team_id, 'Unknown')

            # Extract positions
            positions = "Unknown"
            if 'eligibleSlots' in player:
                slots = [POSITION_MAP.get(slot, '') for slot in player['eligibleSlots'] if 0 <= slot <= 4]
                positions = ", ".join(filter(None, slots)) or "Unknown"

            # Extract stats
            stats = player.get('stats', [])
            for stat in stats:
                if stat.get('scoringPeriodId') == 0 and stat.get('statSplitTypeId') == stat_split_type_id and stat.get('seasonId') == settings.season_id:
                    player_stats = stat.get('stats', {})
                    # Map ESPN column names to our names
                    mapped_stats = {
                        ESPN_COLUMN_MAP.get(key, key): value 
                        for key, value in player_stats.items() 
                        if key in ESPN_COLUMN_MAP
                    }
                    
                    # Add player info
                    mapped_stats.update({
                        'Name': player_name,
                        'player_id': int(espn_player_id) if espn_player_id is not None else None,
                        'team_id': team_id,
                        'Pro Team': pro_team,
                        'Positions': positions
                    })
                    
                    return mapped_stats
            
            return {}
            
        except Exception as e:
            self.logger.warning(f"Error extracting player stats: {e}")
            return {}
    
    def _organize_player_columns(self, df: pl.DataFrame) -> pl.DataFrame:
        """Organize player DataFrame columns in logical order"""
        info_cols = ['Name', 'player_id', 'team_id', 'Pro Team', 'Positions', 'status', 'injured', 'injury_status', 'fantasy_team_name', 'season_rating', 'last7_rating', 'last15_rating', 'last30_rating', 'waiver_clears_at']
        stat_cols = [col for col in df.columns if col not in info_cols]
        available_info_cols = [col for col in info_cols if col in df.columns]
        return df.select(available_info_cols + stat_cols)
    
    def _transform_standings_dataframe(self, df: pl.DataFrame, categories: list[str] = None) -> pl.DataFrame:
        """
        Transform raw DataFrame with proper column names and types
        Args:
            df: Raw DataFrame from ESPN API
            categories: league's active ranking categories; any beyond the fixed
                        ALL_CATEGORIES default (e.g. TO) are kept as extra columns
                        when present, on top of the always-kept default set.
        Returns:
            Clean DataFrame with proper structure
        """
        # Apply column mapping
        df = df.rename({c: ESPN_COLUMN_MAP[c] for c in df.columns if c in ESPN_COLUMN_MAP})

        # Select only required columns (always the fixed default set, plus any
        # extra resolved categories beyond it)
        # A derived category is useless without the quantities it is built from:
        # the date-range path rebuilds it over the window rather than trusting a
        # cumulative rate, so its sources have to survive column selection too.
        wanted = [c for c in self.stat_columns_to_keep(categories) if c != 'MIN']
        available_cols = ['team_id', 'team_name'] + [col for col in wanted if col in df.columns]
        df = df.select(available_cols)

        # Convert integer columns
        int_cols = [col for col in INTEGER_COLUMNS if col in df.columns]
        return df.with_columns([pl.col(c).cast(pl.Int64) for c in int_cols])

    