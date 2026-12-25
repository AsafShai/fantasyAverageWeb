import asyncio
import json
from datetime import date, datetime, timedelta

import pandas as pd

import polars as pl
import pytest
import pytest_asyncio
from unittest.mock import AsyncMock, MagicMock

from app.exceptions import ResourceNotFoundError
import app.services.player_service as player_service_module
from app.services.player_service import (
    PlayerService,
    build_windowed_players_df,
    cached_calendar_window_has_games,
    espn_season_string,
)
from app.models import PaginatedPlayers, Player, PlayerStats, StatTimePeriod


def _sample_player(name: str = "P1") -> Player:
    return Player(
        player_name=name,
        pro_team="T",
        positions=["PG"],
        stats=PlayerStats(
            pts=1,
            reb=1,
            ast=1,
            stl=1,
            blk=1,
            fgm=1,
            fga=1,
            ftm=1,
            fta=1,
            fg_percentage=0.5,
            ft_percentage=0.5,
            three_pm=1,
            minutes=1,
            gp=82,
        ),
        team_id=1,
        status="Active",
        injured=False,
    )


@pytest.fixture
def player_service():
    svc = object.__new__(PlayerService)
    svc.data_provider = MagicMock()
    svc.data_provider.db_service = MagicMock()
    svc.data_provider.db_service.aggregate_player_games = AsyncMock(
        return_value=(pl.DataFrame(), None, None)
    )
    svc.data_provider.db_service.get_usage_components = AsyncMock(return_value=pl.DataFrame())
    from app.utils.constants import RANKING_CATEGORIES
    svc.data_provider.get_ranking_categories = AsyncMock(return_value=list(RANKING_CATEGORIES))
    svc.data_provider.get_reverse_categories = AsyncMock(return_value=set())
    svc.response_builder = MagicMock()
    svc.logger = MagicMock()
    return svc


@pytest.fixture
def sample_window_players_df():
    """ESPN-shaped players DataFrame (has the columns build_windowed_players_df
    actually reads/writes), unlike the team-stats fixtures reused elsewhere."""
    return pl.DataFrame({
        'Name': ['Player X', 'Player Y', 'Player Z'],
        'team_id': [1, 2, 3],
        'Pro Team': ['LAL', 'BOS', 'GSW'],
        'Positions': ['PG', 'SF', 'C'],
        'PTS': [200.0, 180.0, 220.0],
        'REB': [50.0, 70.0, 90.0],
        'AST': [40.0, 30.0, 20.0],
        'STL': [10.0, 10.0, 10.0],
        'BLK': [5.0, 10.0, 15.0],
        'FGM': [70.0, 60.0, 80.0],
        'FGA': [150.0, 130.0, 160.0],
        'FTM': [30.0, 20.0, 30.0],
        'FTA': [40.0, 30.0, 40.0],
        'FG%': [46.7, 46.2, 50.0],
        'FT%': [75.0, 66.7, 75.0],
        '3PM': [10.0, 15.0, 5.0],
        'GP': [70, 65, 75],
        'MIN': [300.0, 280.0, 320.0],
    })


@pytest.fixture(autouse=True)
def fixed_anchor_date(monkeypatch):
    """Default: fixed anchor so tests aren't sensitive to real calendar today
    (and don't need a working db_service.get_latest_game_date mock). Override
    via monkeypatch in specific tests that care about the resolved window."""
    monkeypatch.setattr(
        player_service_module, "get_season_anchor_date", AsyncMock(return_value=date(2026, 7, 10))
    )


# Past this no saved list is served, games on or not.
STALE_WINDOW = timedelta(hours=2)


class TestGetAllPlayers:
    @pytest.mark.asyncio
    async def test_success(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        mock_players = [_sample_player("A")]
        player_service.response_builder.build_all_players_response.return_value = mock_players

        result = await player_service.get_all_players(page=1, limit=10, time_period=StatTimePeriod.SEASON)

        assert isinstance(result, PaginatedPlayers)
        assert result.players == mock_players
        assert result.total_count == 3
        assert result.page == 1
        assert result.limit == 10
        assert result.has_more is False
        assert result.actual_start is None
        assert result.actual_end is None
        from app.utils.constants import RANKING_CATEGORIES
        assert result.categories == list(RANKING_CATEGORIES)

    @pytest.mark.asyncio
    async def test_has_more_second_page(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.side_effect = (
            lambda df, categories=None: [_sample_player(f"P{i}") for i in range(len(df))]
        )

        result = await player_service.get_all_players(page=1, limit=2, time_period=StatTimePeriod.SEASON)
        assert result.has_more is True
        assert len(result.players) == 2

        page2 = await player_service.get_all_players(page=2, limit=2, time_period=StatTimePeriod.SEASON)
        assert len(page2.players) == 1
        assert page2.has_more is False

    @pytest.mark.asyncio
    async def test_none_df_raises(self, player_service):
        player_service.data_provider.get_players_df = AsyncMock(return_value=None)
        with pytest.raises(ResourceNotFoundError, match="No players found"):
            await player_service.get_all_players()

    @pytest.mark.asyncio
    async def test_empty_df_raises(self, player_service):
        player_service.data_provider.get_players_df = AsyncMock(return_value=pl.DataFrame())
        with pytest.raises(ResourceNotFoundError, match="No players found"):
            await player_service.get_all_players()

    @pytest.mark.asyncio
    async def test_custom_period_passes_actual_dates_through(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.data_provider.db_service.aggregate_player_games = AsyncMock(
            return_value=(pl.DataFrame(), date(2026, 1, 2), date(2026, 1, 9))
        )
        player_service.response_builder.build_all_players_response.return_value = []

        result = await player_service.get_all_players(
            time_period=StatTimePeriod.CUSTOM, start=date(2026, 1, 1), end=date(2026, 1, 10)
        )

        assert result.actual_start == date(2026, 1, 2)
        assert result.actual_end == date(2026, 1, 9)


def test_espn_season_string():
    assert espn_season_string(2026) == "2025-26"
    assert espn_season_string(2031) == "2030-31"


@pytest.fixture
def sample_window_players_pd(sample_window_players_df):
    """The ESPN frame as pandas, for tests that edit it in place before the call."""
    return sample_window_players_df.to_pandas()


async def _build_windowed(period, espn_df, db, *args, **kwargs):
    """build_windowed_players_df on a pandas-built input; the merged frame back as pandas."""
    if isinstance(espn_df, pd.DataFrame):
        espn_df = pl.from_pandas(espn_df)
    merged, start, end = await build_windowed_players_df(period, espn_df, db, *args, **kwargs)
    return merged.to_pandas(), start, end


class TestBuildWindowedPlayersDf:
    """The core join/fallback logic: known-with-games, known-zero-games
    (including season-long-injury), unknown-preset-fallback, custom-always-known."""

    def _db_service(self, agg_df=None):
        db = MagicMock()
        db.aggregate_player_games = AsyncMock(
            return_value=(agg_df if agg_df is not None else pl.DataFrame(), date(2026, 1, 2), date(2026, 1, 9))
        )
        db.get_usage_components = AsyncMock(return_value=pl.DataFrame())
        return db

    @pytest.mark.asyncio
    async def test_known_player_uses_db_totals(self, sample_window_players_pd):
        agg_df = pl.DataFrame([{
            'player_id': 1, 'player_name': 'Player X', 'gp': 4,
            'pts': 100.0, 'reb': 20.0, 'ast': 16.0, 'stl': 4.0, 'blk': 2.0,
            'fgm': 28.0, 'fga': 60.0, 'ftm': 12.0, 'fta': 16.0,
            'three_pm': 4.0, 'min': 120.0,
            'fg_pct': 28.0 / 60.0, 'ft_pct': 12.0 / 16.0,
        }])
        db = self._db_service(agg_df)

        merged, actual_start, actual_end = await _build_windowed(
            StatTimePeriod.LAST_7, sample_window_players_pd, db
        )

        row = merged[merged['Name'] == 'Player X'].iloc[0]
        assert row['GP'] == 4
        assert row['PTS'] == 100.0
        assert row['FG%'] == pytest.approx(28.0 / 60.0)
        assert bool(row['has_data']) is True
        assert actual_start == date(2026, 1, 2)
        assert actual_end == date(2026, 1, 9)

    @pytest.mark.asyncio
    async def test_custom_window_overlays_extra_counting_and_ratio_categories(
        self, sample_window_players_pd
    ):
        """A league scoring TO and A/TO: a custom window must not show the
        window's AST next to ESPN's season TO, nor keep ESPN's season A/TO."""
        espn = sample_window_players_pd.assign(TO=[90.0, 80.0, 70.0], **{'A/TO': [9.9, 9.9, 9.9]})
        agg_df = pl.DataFrame([{
            'player_id': 1, 'player_name': 'Player X', 'gp': 4,
            'pts': 100.0, 'reb': 20.0, 'ast': 16.0, 'stl': 4.0, 'blk': 2.0,
            'fgm': 28.0, 'fga': 60.0, 'ftm': 12.0, 'fta': 16.0,
            'three_pm': 4.0, 'fg3a': 10.0, 'tov': 8.0, 'oreb': 5.0, 'dreb': 15.0, 'pf': 9.0,
            'min': 120.0, 'fg_pct': 28.0 / 60.0, 'ft_pct': 12.0 / 16.0,
        }])

        merged, _, _ = await _build_windowed(
            StatTimePeriod.CUSTOM, espn, self._db_service(agg_df), date(2026, 1, 2), date(2026, 1, 9)
        )

        x = merged[merged['Name'] == 'Player X'].iloc[0]
        assert x['TO'] == 8.0
        assert x['A/TO'] == pytest.approx(2.0)
        y = merged[merged['Name'] == 'Player Y'].iloc[0]  # no games in window
        assert y['TO'] == 0.0
        assert y['A/TO'] == 0.0
        for col in ('tov', 'fg3a', 'oreb', 'dreb', 'pf', '3PA', 'OREB'):
            assert col not in merged.columns

    @pytest.mark.asyncio
    async def test_last_night_is_one_date_and_drops_players_who_sat(
        self, sample_window_players_pd
    ):
        agg_df = pl.DataFrame([{
            'player_id': 1, 'player_name': 'Player X', 'gp': 1,
            'pts': 28.0, 'reb': 6.0, 'ast': 4.0, 'stl': 1.0, 'blk': 0.0,
            'fgm': 10.0, 'fga': 18.0, 'ftm': 6.0, 'fta': 7.0,
            'three_pm': 2.0, 'min': 34.0,
            'fg_pct': 10.0 / 18.0, 'ft_pct': 6.0 / 7.0,
        }])
        db = self._db_service(agg_df)

        merged, _, _ = await _build_windowed(
            StatTimePeriod.LAST_NIGHT, sample_window_players_pd, db
        )

        start, end, _season = db.aggregate_player_games.await_args.args
        assert start == end == date(2026, 7, 10)
        played = merged[merged['Name'] == 'Player X'].iloc[0]
        assert played['PTS'] == 28.0
        assert played['GP'] == 1
        assert bool(played['has_data']) is True
        sat = merged[merged['Name'] == 'Player Y'].iloc[0]
        assert sat['GP'] == 0
        assert sat['PTS'] == 0.0
        assert bool(sat['has_data']) is False

    @pytest.mark.asyncio
    async def test_known_player_zero_games_in_window_zeroes_calendar_preset(
        self, sample_window_players_pd
    ):
        """Rostered player with no fs_player_games rows in the calendar window
        is zeroed on last_7 (ESPN's split is not calendar-aligned)."""
        agg_df = pl.DataFrame([{
            'player_id': 1, 'player_name': 'Player X', 'gp': 2,
            'pts': 40.0, 'reb': 10.0, 'ast': 8.0, 'stl': 2.0, 'blk': 1.0,
            'fgm': 14.0, 'fga': 30.0, 'ftm': 6.0, 'fta': 8.0,
            'three_pm': 2.0, 'min': 60.0,
            'fg_pct': 14.0 / 30.0, 'ft_pct': 6.0 / 8.0,
        }])
        db = self._db_service(agg_df)

        merged, _, _ = await _build_windowed(
            StatTimePeriod.LAST_7, sample_window_players_pd, db
        )

        row = merged[merged['Name'] == 'Player Y'].iloc[0]
        assert row['GP'] == 0
        assert row['PTS'] == 0.0
        assert bool(row['has_data']) is True

    @pytest.mark.asyncio
    async def test_fa_zero_games_in_calendar_window_keeps_espn_value(
        self, sample_window_players_pd
    ):
        sample_window_players_pd.loc[
            sample_window_players_pd['Name'] == 'Player Y', 'Pro Team'
        ] = 'FA'
        db = self._db_service(pl.DataFrame())

        merged, _, _ = await _build_windowed(
            StatTimePeriod.LAST_7, sample_window_players_pd, db
        )

        row = merged[merged['Name'] == 'Player Y'].iloc[0]
        assert row['GP'] == 65
        assert row['PTS'] == 180.0

    @pytest.mark.asyncio
    async def test_known_player_out_all_season_is_zero_row_not_no_data(
        self, sample_window_players_pd
    ):
        """Regression: a real, identifiable player out all season (e.g. a
        season-ending injury) must NOT collapse into 'no data' just because
        fs_player_games has zero rows for them all year — custom ranges treat
        every player as known regardless of the aggregation window."""
        db = self._db_service(pl.DataFrame())  # nobody has any games in fs_player_games at all

        merged, _, _ = await _build_windowed(
            StatTimePeriod.CUSTOM, sample_window_players_pd, db,
            start=date(2026, 1, 1), end=date(2026, 1, 10),
        )

        for _, row in merged.iterrows():
            assert row['GP'] == 0
            assert row['PTS'] == 0.0
            assert bool(row['has_data']) is True

    @pytest.mark.asyncio
    async def test_calendar_preset_fully_empty_window_keeps_espn_value(
        self, sample_window_players_pd
    ):
        """Empty aggregate (no league games in the window or failed DB read)
        must not zero everyone — keep ESPN's split."""
        db = self._db_service(pl.DataFrame())

        original_pts = sample_window_players_pd.set_index('Name')['PTS'].to_dict()
        merged, _, _ = await _build_windowed(
            StatTimePeriod.LAST_30, sample_window_players_pd, db
        )

        for name, pts in original_pts.items():
            row = merged[merged['Name'] == name].iloc[0]
            assert row['PTS'] == pts
            assert bool(row['has_data']) is True

    @pytest.mark.asyncio
    async def test_unknown_preset_falls_back_to_espn_value(self, sample_window_players_pd):
        # ESPN free agents ('FA'), no fs_player_games rows -> preset periods keep the ESPN row untouched.
        sample_window_players_pd['Pro Team'] = 'FA'
        db = self._db_service(pl.DataFrame())

        original_pts = sample_window_players_pd.set_index('Name')['PTS'].to_dict()
        merged, _, _ = await _build_windowed(
            StatTimePeriod.SEASON, sample_window_players_pd, db
        )

        for name, pts in original_pts.items():
            row = merged[merged['Name'] == name].iloc[0]
            assert row['PTS'] == pts
            assert bool(row['has_data']) is True

    @pytest.mark.asyncio
    async def test_custom_range_zeroes_regardless_of_espn_roster_status(self, sample_window_players_pd):
        """Custom ranges skip the roster gate entirely: even an ESPN free
        agent with no fs_player_games rows is treated as known and just
        zeroed, never dropped to has_data=False."""
        sample_window_players_pd['Pro Team'] = 'FA'
        db = self._db_service(pl.DataFrame())

        merged, _, _ = await _build_windowed(
            StatTimePeriod.CUSTOM, sample_window_players_pd, db,
            start=date(2026, 1, 1), end=date(2026, 1, 10),
        )

        for _, row in merged.iterrows():
            assert bool(row['has_data']) is True
            assert row['PTS'] == 0.0
            assert row['GP'] == 0

    @pytest.mark.asyncio
    async def test_name_override_resolves_mismatch(self, sample_window_players_pd):
        agg_df = pl.DataFrame([{
            'player_id': 9, 'player_name': 'X. Player', 'gp': 1,
            'pts': 25.0, 'reb': 5.0, 'ast': 4.0, 'stl': 1.0, 'blk': 1.0,
            'fgm': 9.0, 'fga': 18.0, 'ftm': 4.0, 'fta': 5.0,
            'three_pm': 3.0, 'min': 30.0,
            'fg_pct': 9.0 / 18.0, 'ft_pct': 4.0 / 5.0,
        }])
        db = self._db_service(agg_df)

        from app.utils import name_matching
        espn_key = name_matching.normalize_player_name('Player X')
        db_key = name_matching.normalize_player_name('X. Player')
        name_matching.NAME_OVERRIDES[espn_key] = db_key
        try:
            merged, _, _ = await _build_windowed(
                StatTimePeriod.LAST_7, sample_window_players_pd, db
            )
        finally:
            name_matching.NAME_OVERRIDES.pop(espn_key, None)

        row = merged[merged['Name'] == 'Player X'].iloc[0]
        assert row['GP'] == 1
        assert row['PTS'] == 25.0
        assert bool(row['has_data']) is True


class TestCachedCalendarWindowHasGames:
    def test_uses_the_preset_agg_cache(self):
        from app.utils import data_generation
        cache = player_service_module._preset_agg_cache
        cache.clear()
        try:
            assert cached_calendar_window_has_games(StatTimePeriod.LAST_7) is False
            cache[StatTimePeriod.LAST_7] = {
                'key': None, 'ts': datetime.now(), 'gen': data_generation.current(data_generation.BOX_SCORES),
                'value': (pl.DataFrame({'player_id': [1], 'gp': [1]}), None, None),
            }
            assert cached_calendar_window_has_games(StatTimePeriod.LAST_7) is True
            data_generation.bump(data_generation.BOX_SCORES)     # box scores written since
            assert cached_calendar_window_has_games(StatTimePeriod.LAST_7) is False
            cache[StatTimePeriod.LAST_7].update(
                gen=data_generation.current(data_generation.BOX_SCORES), value=(pl.DataFrame(), None, None))
            assert cached_calendar_window_has_games(StatTimePeriod.LAST_7) is False
        finally:
            cache.clear()


class TestPresetAggCache:
    """The windowed aggregate behind the players list and the team page is read
    once per preset, until box scores are written."""

    @pytest.fixture(autouse=True)
    def fixed_anchor_date(self):       # the real get_season_anchor_date (see TestGetSeasonAnchorDate)
        yield

    @staticmethod
    def _db(frame=None):
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=date(2026, 1, 10))
        db.aggregate_player_games = AsyncMock(return_value=(
            frame if frame is not None else pl.DataFrame({'player_id': [1], 'gp': [3]}),
            date(2026, 1, 4), date(2026, 1, 10),
        ))
        return db

    @pytest.mark.asyncio
    async def test_read_once_and_shared_until_a_box_score_write(self):
        from app.services.player_service import compute_windowed_agg
        from app.utils import data_generation
        db = self._db()
        first = await compute_windowed_agg(StatTimePeriod.LAST_7, db)
        assert await compute_windowed_agg(StatTimePeriod.LAST_7, db) is first
        assert db.aggregate_player_games.await_count == 1
        await compute_windowed_agg(StatTimePeriod.LAST_15, db)        # its own window
        assert db.aggregate_player_games.await_count == 2

        data_generation.bump(data_generation.STANDINGS, data_generation.INJURIES)   # unrelated
        await compute_windowed_agg(StatTimePeriod.LAST_7, db)
        assert db.aggregate_player_games.await_count == 2
        data_generation.bump(data_generation.BOX_SCORES)
        await compute_windowed_agg(StatTimePeriod.LAST_7, db)
        assert db.aggregate_player_games.await_count == 3
        assert db.get_latest_game_date.await_count == 2              # the anchor moved with it

    @pytest.mark.asyncio
    async def test_custom_ranges_are_never_cached(self):
        from app.services.player_service import compute_windowed_agg
        db = self._db()
        for _ in range(2):
            await compute_windowed_agg(StatTimePeriod.CUSTOM, db, date(2026, 1, 1), date(2026, 1, 5))
        assert db.aggregate_player_games.await_count == 2
        assert player_service_module._preset_agg_cache == {}

    @pytest.mark.asyncio
    async def test_an_empty_read_is_kept_only_briefly(self):
        from app.services.player_service import compute_windowed_agg
        db = self._db(pl.DataFrame())
        await compute_windowed_agg(StatTimePeriod.SEASON, db)
        await compute_windowed_agg(StatTimePeriod.SEASON, db)
        assert db.aggregate_player_games.await_count == 1
        entry = player_service_module._preset_agg_cache[StatTimePeriod.SEASON]
        entry['ts'] -= player_service_module._EMPTY_AGG_TTL
        await compute_windowed_agg(StatTimePeriod.SEASON, db)
        assert db.aggregate_player_games.await_count == 2

    @pytest.mark.asyncio
    async def test_a_night_clear_drops_it(self):
        from app.services.player_service import compute_windowed_agg
        db = self._db()
        await compute_windowed_agg(StatTimePeriod.SEASON, db)
        player_service_module.clear_night_caches()
        await compute_windowed_agg(StatTimePeriod.SEASON, db)
        assert db.aggregate_player_games.await_count == 2


class TestGetSeasonAnchorDate:
    """These tests exercise the real get_season_anchor_date, so they must not
    inherit the module-wide fixed_anchor_date autouse patch — shadow it here
    (same fixture name, so pytest resolves this class-scoped no-op instead)."""

    @pytest.fixture(autouse=True)
    def fixed_anchor_date(self):
        yield

    @pytest.mark.asyncio
    async def test_fetches_and_caches(self):
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=date(2026, 4, 12))

        first = await player_service_module.get_season_anchor_date("2025-26", db)
        second = await player_service_module.get_season_anchor_date("2025-26", db)

        assert first == date(2026, 4, 12)
        assert second == date(2026, 4, 12)
        db.get_latest_game_date.assert_called_once()  # second call served from cache

    @pytest.mark.asyncio
    async def test_falls_back_to_real_today_when_no_data_yet(self):
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=None)

        result = await player_service_module.get_season_anchor_date("2025-26", db)
        assert result == date.today()

    @pytest.mark.asyncio
    async def test_kept_until_a_box_score_write_past_the_old_ttl(self):
        from app.utils import data_generation
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=date(2026, 4, 12))
        await player_service_module.get_season_anchor_date("2025-26", db)
        cache = player_service_module._season_anchor_cache
        cache['ts'] -= player_service_module._SEASON_ANCHOR_TTL * 2        # the old 6 h TTL would re-read
        await player_service_module.get_season_anchor_date("2025-26", db)
        assert db.get_latest_game_date.await_count == 1
        data_generation.bump(data_generation.BOX_SCORES)
        await player_service_module.get_season_anchor_date("2025-26", db)
        assert db.get_latest_game_date.await_count == 2
        cache['ts'] -= player_service_module._SEASON_ANCHOR_MAX_AGE        # the safety cap
        await player_service_module.get_season_anchor_date("2025-26", db)
        assert db.get_latest_game_date.await_count == 3

    @pytest.mark.asyncio
    async def test_todays_date_fallback_keeps_the_short_ttl(self):
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=None)
        await player_service_module.get_season_anchor_date("2025-26", db)
        player_service_module._season_anchor_cache['ts'] -= player_service_module._SEASON_ANCHOR_TTL
        await player_service_module.get_season_anchor_date("2025-26", db)
        assert db.get_latest_game_date.await_count == 2

    @pytest.mark.asyncio
    async def test_cache_expires_after_ttl(self):
        player_service_module._season_anchor_cache.update({
            'season': "2025-26", 'date': date(2026, 1, 1),
            'ts': player_service_module.datetime.now() - player_service_module._SEASON_ANCHOR_TTL * 2,
        })
        db = MagicMock()
        db.get_latest_game_date = AsyncMock(return_value=date(2026, 4, 12))

        result = await player_service_module.get_season_anchor_date("2025-26", db)
        assert result == date(2026, 4, 12)


@pytest.mark.real_dataprovider
class TestDynamicCategoriesPlayers:
    """Full pipeline: real DataProvider + DataTransformer + ResponseBuilder,
    only the ESPN HTTP call stubbed, proving a turnovers-scoring league
    surfaces TO on individual player rows via get_all_players()."""

    @staticmethod
    def _turnovers_league_standings_payload():
        return {
            "scoringPeriodId": 5,
            "teams": [{"id": 1, "name": "Alpha", "valuesByStat": {
                "0": 1000, "1": 20, "2": 50, "3": 200, "6": 400,
                "13": 400, "14": 850, "15": 150, "16": 200, "17": 100,
                "19": 47.1, "20": 75.0, "42": 82, "40": 2000, "11": 120,
            }}],
            "settings": {"scoringSettings": {"scoringItems": [
                {"statId": sid} for sid in (19, 20, 17, 3, 6, 2, 1, 0, 11)
            ]}},
        }

    @staticmethod
    def _players_payload():
        return {"players": [{
            "id": 501, "onTeamId": 1, "status": "ONTEAM",
            "player": {
                "id": 501, "fullName": "TO Guy", "proTeamId": 1, "injured": False,
                "eligibleSlots": [0],
                "stats": [{
                    "scoringPeriodId": 0, "statSplitTypeId": 0, "seasonId": 2026,
                    "stats": {
                        "0": 500, "1": 10, "2": 25, "3": 100, "6": 200,
                        "13": 200, "14": 425, "15": 75, "16": 100, "17": 50,
                        "19": 47.1, "20": 75.0, "42": 41, "40": 1000, "11": 60,
                    },
                }],
            },
        }]}

    @pytest_asyncio.fixture
    async def real_player_service(self, monkeypatch):
        from datetime import date as date_cls
        from unittest.mock import AsyncMock as AM
        from app.services.data_provider import DataProvider

        monkeypatch.setattr(
            player_service_module, "get_season_anchor_date", AM(return_value=date_cls(2026, 7, 10))
        )

        from app.services.cache_manager import CacheManager

        DataProvider._instance = None
        DataProvider._initialized = False
        # CacheManager is its own singleton, independent of DataProvider's —
        # resetting DataProvider alone leaves a stale players_0 cache entry
        # (5-minute TTL) that could otherwise leak in from any other test.
        CacheManager._instance = None
        service = PlayerService()
        service.data_provider = DataProvider()
        service.data_provider.db_service = MagicMock()
        service.data_provider.db_service.aggregate_player_games = AsyncMock(
            return_value=(pl.DataFrame(), None, None)
        )

        standings_resp = MagicMock()
        standings_resp.status_code = 200
        standings_resp.headers = {"ETag": "e1"}
        standings_resp.json.return_value = self._turnovers_league_standings_payload()
        standings_resp.raise_for_status = MagicMock()

        players_resp = MagicMock()
        players_resp.status_code = 200
        players_resp.headers = {}
        players_resp.content = json.dumps(self._players_payload()).encode()
        players_resp.raise_for_status = MagicMock()

        async def routed_get(url, **kwargs):
            return players_resp if 'kona_player_info' in url else standings_resp
        service.data_provider._client.get = AsyncMock(side_effect=routed_get)

        yield service
        DataProvider._instance = None
        DataProvider._initialized = False
        CacheManager._instance = None

    @pytest.mark.asyncio
    async def test_player_row_includes_turnovers_stat(self, real_player_service):
        result = await real_player_service.get_all_players(page=1, limit=10)

        player = next(p for p in result.players if p.player_name == "TO Guy")
        assert player.stats.stats is not None
        assert player.stats.stats['TO'] == 60.0
        assert player.stats.stats['PTS'] == player.stats.pts


class TestWindowedPlayersCache:
    """Step 1-2 of the response-cache refactor: the preset cache entry holds a
    fully built, unpaginated list[Player]; pagination slices that list instead
    of rebuilding Pydantic objects per request."""

    @pytest.fixture(autouse=True)
    def no_game_on(self, monkeypatch):
        # The stale window these tests use is the quiet-hours one: while a game
        # is on, a list past its fresh time is rebuilt before answering.
        from app.services import freshness
        monkeypatch.setattr(freshness, "games_on_since", lambda age_s: False)

    @pytest.fixture
    def many_players_df(self, sample_window_players_df):
        df = pl.concat([sample_window_players_df] * 4)
        return df.with_columns(pl.Series('Name', [f"Player {i}" for i in range(len(df))]))

    @staticmethod
    def _build_side_effect(df, categories=None):
        return [_sample_player(str(name)) for name in df['Name']]

    @pytest.mark.asyncio
    async def test_players_built_once_and_reused_within_ttl(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        first = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        second = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service.response_builder.build_all_players_response.call_count == 1
        assert len(first.players) == len(many_players_df)
        for a, b in zip(first.players, second.players):
            assert a is b

    @pytest.mark.asyncio
    async def test_cache_entry_holds_full_unpaginated_list(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        await player_service.get_all_players(page=1, limit=10, time_period=StatTimePeriod.SEASON)

        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        assert len(entry['players']) == len(many_players_df)

    @pytest.mark.asyncio
    async def test_pagination_slices_cached_list(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        full = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        page2 = await player_service.get_all_players(page=2, limit=5, time_period=StatTimePeriod.SEASON)

        assert player_service.response_builder.build_all_players_response.call_count == 1
        assert [p.player_name for p in page2.players] == [p.player_name for p in full.players[5:10]]
        for cached, sliced in zip(full.players[5:10], page2.players):
            assert cached is sliced

    @pytest.mark.asyncio
    async def test_has_more_on_cached_list(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect
        total = len(many_players_df)

        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        first = await player_service.get_all_players(page=1, limit=5, time_period=StatTimePeriod.SEASON)
        assert first.total_count == total
        assert len(first.players) == 5
        assert first.has_more is True

        last = await player_service.get_all_players(page=3, limit=5, time_period=StatTimePeriod.SEASON)
        assert len(last.players) == 2
        assert last.has_more is False

        past_end = await player_service.get_all_players(page=9, limit=5, time_period=StatTimePeriod.SEASON)
        assert past_end.players == []
        assert past_end.has_more is False
        assert past_end.total_count == total

    @pytest.mark.asyncio
    async def test_entry_past_stale_window_rebuilds_players_when_espn_frame_changed(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        first = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df.clone())

        second = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service.response_builder.build_all_players_response.call_count == 2
        assert first.players[0] is not second.players[0]

    @pytest.mark.asyncio
    async def test_entry_past_stale_window_rebuilds_players_when_db_window_changed(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW
        player_service_module._preset_agg_cache[StatTimePeriod.SEASON]['ts'] -= \
            player_service_module._WINDOWED_AGG_TTL                                     # aggregate due again
        player_service.data_provider.db_service.aggregate_player_games = AsyncMock(return_value=(
            pl.DataFrame({'player_id': [1], 'player_name': ['Player 0'], 'gp': [1], 'pts': [30.0]}),
            date(2026, 7, 9), date(2026, 7, 9),
        ))

        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service.response_builder.build_all_players_response.call_count == 2

    @pytest.mark.asyncio
    async def test_entry_past_stale_window_reuses_players_when_inputs_unchanged(self, player_service, many_players_df):
        """Past the TTL ESPN is fetched again while the DB aggregate is reused
        (it only changes with the nightly, which clears the cache); the same
        ESPN frame object (a 304, or an equal frame) gives the same list, so it
        is kept instead of rebuilt."""
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        first = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW

        second = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service.data_provider.get_players_df.await_count == 2
        assert player_service.data_provider.db_service.aggregate_player_games.await_count == 1
        assert player_service.response_builder.build_all_players_response.call_count == 1
        assert second.players == first.players
        assert second.players[0] is first.players[0]
        fresh = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        assert player_service_module.datetime.now() - fresh['ts'] < player_service_module._WINDOWED_PLAYERS_TTL

    @pytest.mark.asyncio
    async def test_rebuild_reads_the_db_again_after_a_night_clear(self, player_service, many_players_df):
        """The reused aggregate lasts until the nightly records a night
        (clear_night_caches), then the next build reads the DB."""
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        player_service_module.clear_night_caches()
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service.data_provider.db_service.aggregate_player_games.await_count == 2

    @pytest.mark.asyncio
    async def test_custom_range_always_reads_the_db(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect
        for _ in range(2):
            await player_service.get_all_players(
                page=1, limit=1200, time_period=StatTimePeriod.CUSTOM,
                start=date(2026, 11, 1), end=date(2026, 11, 7),
            )
        assert player_service.data_provider.db_service.aggregate_player_games.await_count == 2

    @pytest.mark.asyncio
    async def test_expired_entry_is_served_while_it_rebuilds_in_background(self, player_service, many_players_df):
        """Past the TTL (within the stale window) the visitor gets the cached
        list at once; the ESPN/DB refetch runs behind the response."""
        from app.utils import background_tasks
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        first = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - player_service_module._WINDOWED_PLAYERS_TTL * 2
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df.clone())

        served = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        assert served.players[0] is first.players[0]
        # A second request while the refresh is in flight does not start another.
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        await asyncio.gather(*list(background_tasks._tasks))

        assert player_service.data_provider.get_players_df.await_count == 1
        assert player_service.response_builder.build_all_players_response.call_count == 2
        fresh = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        assert fresh.players[0] is not first.players[0]

    @pytest.mark.asyncio
    async def test_background_refresh_does_not_store_across_a_night_clear(self, player_service, many_players_df):
        from app.utils import background_tasks
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - player_service_module._WINDOWED_PLAYERS_TTL * 2

        release = asyncio.Event()
        fetching = asyncio.Event()

        async def slow_fetch(*_args):
            fetching.set()
            await release.wait()
            return many_players_df.clone()

        player_service.data_provider.get_players_df = slow_fetch
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        await fetching.wait()  # the refresh is mid-fetch with pre-night inputs
        player_service_module.clear_night_caches()
        release.set()
        await asyncio.gather(*list(background_tasks._tasks))

        assert StatTimePeriod.SEASON not in player_service_module._windowed_players_cache

    @pytest.mark.asyncio
    async def test_custom_range_is_never_cached(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        await player_service.get_all_players(
            page=1, limit=1200, time_period=StatTimePeriod.CUSTOM,
            start=date(2026, 1, 1), end=date(2026, 1, 10),
        )
        await player_service.get_all_players(
            page=1, limit=1200, time_period=StatTimePeriod.CUSTOM,
            start=date(2026, 1, 1), end=date(2026, 1, 10),
        )

        assert StatTimePeriod.CUSTOM not in player_service_module._windowed_players_cache
        assert player_service_module.players_etag(StatTimePeriod.CUSTOM, 1, 1200) is None
        assert player_service.response_builder.build_all_players_response.call_count == 2

    @pytest.mark.asyncio
    async def test_separate_cache_entry_per_preset(self, player_service, many_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=many_players_df)
        player_service.response_builder.build_all_players_response.side_effect = self._build_side_effect

        season = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        last7 = await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.LAST_7)

        assert player_service.response_builder.build_all_players_response.call_count == 2
        assert season.players[0] is not last7.players[0]


class TestPlayersEtag:
    @pytest.mark.asyncio
    async def test_none_until_cache_is_warm(self, player_service, sample_window_players_df):
        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) is None

        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        etag = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)
        assert etag is not None
        assert etag.startswith('W/"')

    @pytest.mark.asyncio
    async def test_stable_across_calls_and_varies_by_key(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        etag = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)
        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) == etag
        assert player_service_module.players_etag(StatTimePeriod.SEASON, 2, 1200) != etag
        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 500) != etag

    @pytest.mark.asyncio
    async def test_kept_while_a_stale_list_is_served(self, player_service, sample_window_players_df, monkeypatch):
        from app.services import freshness
        monkeypatch.setattr(freshness, "games_on_since", lambda age_s: False)  # quiet-hours stale window
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        before = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)

        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - player_service_module._WINDOWED_PLAYERS_TTL * 2

        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) == before
        assert player_service_module.players_stale(StatTimePeriod.SEASON)

    @pytest.mark.asyncio
    async def test_none_past_the_stale_window(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW

        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) is None

    @pytest.mark.asyncio
    async def test_changes_when_cache_rebuilds(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        before = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)

        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df.clone())
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) != before

    @pytest.mark.asyncio
    async def test_kept_when_refill_finds_inputs_unchanged(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = []
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)
        before = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)

        entry = player_service_module._windowed_players_cache[StatTimePeriod.SEASON]
        entry['ts'] = entry['ts'] - STALE_WINDOW
        await player_service.get_all_players(page=1, limit=1200, time_period=StatTimePeriod.SEASON)

        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200) == before


def test_clear_night_caches_forgets_the_anchor_and_the_built_lists():
    """Called when the nightly records a night: last night / last 7 must move
    to it at once, not when the 1 h anchor cache expires."""
    from datetime import date, datetime
    from app.services import player_service as ps
    ps._season_anchor_cache.update({'season': '2026-27', 'date': date(2026, 11, 18), 'ts': datetime.now()})
    ps._windowed_players_cache['x'] = {'players': []}
    ps.clear_night_caches()
    assert ps._season_anchor_cache == {'season': None, 'date': None, 'ts': None}
    assert ps._windowed_players_cache == {}


class TestAnchorAfterClearing:
    @pytest.fixture(autouse=True)
    def fixed_anchor_date(self):       # the real get_season_anchor_date (see TestGetSeasonAnchorDate)
        yield

    @pytest.mark.asyncio
    async def test_after_clearing_the_anchor_is_read_again_from_the_store(self):
        from datetime import date, datetime
        from unittest.mock import AsyncMock, MagicMock
        from app.services import player_service as ps
        ps._season_anchor_cache.update({'season': '2026-27', 'date': date(2026, 11, 18), 'ts': datetime.now(),
                                        'gen': (0,), 'from_db': True})
        db = MagicMock(get_latest_game_date=AsyncMock(return_value=date(2026, 11, 19)))
        assert await ps.get_season_anchor_date('2026-27', db) == date(2026, 11, 18)    # cached
        ps.clear_night_caches()
        assert await ps.get_season_anchor_date('2026-27', db) == date(2026, 11, 19)
        ps.clear_night_caches()


class TestAvailabilityFilter:
    """availability=free_agents / waivers on get_all_players."""

    @staticmethod
    def _player(name, status, clears_at=None):
        p = _sample_player(name)
        return p.model_copy(update={'status': status, 'waiver_clears_at': clears_at})

    def _mixed(self):
        return [
            self._player("Rostered", "ONTEAM"),
            self._player("FA 1", "FREEAGENT"),
            self._player("Waiver late", "WAIVERS", "2026-12-20T08:00:00Z"),
            self._player("Waiver no date", "WAIVERS"),
            self._player("FA 2", "FREEAGENT"),
            self._player("Waiver soon", "WAIVERS", "2026-12-19T08:00:00Z"),
        ]

    def _wire(self, player_service, sample_window_players_df):
        player_service.data_provider.get_players_df = AsyncMock(return_value=sample_window_players_df)
        player_service.response_builder.build_all_players_response.return_value = self._mixed()

    @pytest.mark.asyncio
    async def test_all_is_the_unfiltered_list(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        default = await player_service.get_all_players(page=1, limit=1200)
        explicit = await player_service.get_all_players(
            page=1, limit=1200, availability=player_service_module.PlayerAvailability.ALL,
        )
        assert [p.player_name for p in default.players] == [p.player_name for p in self._mixed()]
        assert explicit.players == default.players
        assert explicit.total_count == default.total_count

    @pytest.mark.asyncio
    async def test_free_agents_keeps_list_order(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        result = await player_service.get_all_players(
            page=1, limit=1200, availability=player_service_module.PlayerAvailability.FREE_AGENTS,
        )
        assert [p.player_name for p in result.players] == ["FA 1", "FA 2"]
        assert result.total_count == 2
        assert result.has_more is False

    @pytest.mark.asyncio
    async def test_waivers_soonest_first_and_undated_last(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        result = await player_service.get_all_players(
            page=1, limit=1200, availability=player_service_module.PlayerAvailability.WAIVERS,
        )
        assert [p.player_name for p in result.players] == ["Waiver soon", "Waiver late", "Waiver no date"]
        assert result.total_count == 3

    @pytest.mark.asyncio
    async def test_waivers_paginates_the_filtered_list(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        page1 = await player_service.get_all_players(
            page=1, limit=2, availability=player_service_module.PlayerAvailability.WAIVERS,
        )
        page2 = await player_service.get_all_players(
            page=2, limit=2, availability=player_service_module.PlayerAvailability.WAIVERS,
        )
        assert [p.player_name for p in page1.players] == ["Waiver soon", "Waiver late"]
        assert page1.has_more is True
        assert [p.player_name for p in page2.players] == ["Waiver no date"]
        assert page2.has_more is False

    @pytest.mark.asyncio
    async def test_filter_does_not_change_the_cached_list(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        await player_service.get_all_players(
            page=1, limit=1200, availability=player_service_module.PlayerAvailability.WAIVERS,
        )
        full = await player_service.get_all_players(page=1, limit=1200)
        assert [p.player_name for p in full.players] == [p.player_name for p in self._mixed()]
        assert player_service.response_builder.build_all_players_response.call_count == 1

    @pytest.mark.asyncio
    async def test_etag_varies_by_availability_and_all_keeps_the_old_etag(self, player_service, sample_window_players_df):
        self._wire(player_service, sample_window_players_df)
        await player_service.get_all_players(page=1, limit=1200)
        A = player_service_module.PlayerAvailability
        plain = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200)
        assert player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200, A.ALL) == plain
        waivers = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200, A.WAIVERS)
        free_agents = player_service_module.players_etag(StatTimePeriod.SEASON, 1, 1200, A.FREE_AGENTS)
        assert len({plain, waivers, free_agents}) == 3


def _namesakes_frame():
    row = {'team_id': 0, 'Positions': 'PG', 'FG%': 0.0, 'FT%': 0.0,
           **{c: 0.0 for c in ('PTS', 'REB', 'AST', 'STL', 'BLK', 'FGM', 'FGA', 'FTM', 'FTA', '3PM', 'MIN')}, 'GP': 0}
    return pl.DataFrame([
        {'Name': 'Jalen Smith', 'player_id': 11, 'Pro Team': 'CHI', **row},
        {'Name': 'Jalen Smith', 'player_id': 22, 'Pro Team': 'DAL', **row},
        {'Name': 'Jalen Smith', 'player_id': 33, 'Pro Team': 'BOS', **row},   # has not played
        {'Name': 'Nikola Jokić', 'player_id': None, 'Pro Team': 'DEN', **row},
    ])


@pytest.mark.parametrize('period', [StatTimePeriod.LAST_7, StatTimePeriod.CUSTOM])
def test_players_who_share_a_name_get_their_own_numbers(period):
    """Two players with one name: matched on the name alone, both rows showed
    whichever of the two the database returned first."""
    from app.services.player_service import merge_windowed_players_df

    zeros = {c: 0.0 for c in ('reb', 'ast', 'stl', 'blk', 'fgm', 'fga', 'ftm', 'fta', 'three_pm', 'min', 'fg_pct', 'ft_pct')}
    agg = pl.DataFrame([
        {'player_id': 22, 'player_name': 'Jalen Smith', 'gp': 3, 'pts': 60.0, **zeros},
        {'player_id': 11, 'player_name': 'Jalen Smith', 'gp': 4, 'pts': 20.0, **zeros},
        {'player_id': 44, 'player_name': 'Nikola Jokic', 'gp': 2, 'pts': 50.0, **zeros},
    ])
    usg = ({'jalensmith': 21.0, 'nikolajokic': 30.0}, {11: 15.0, 22: 25.0, 44: 30.0})
    out = merge_windowed_players_df(period, _namesakes_frame(), agg, usg_lookup=usg)
    assert out['PTS'].to_list() == [20.0, 60.0, 0.0, 50.0]   # Jokić has no id here: still matched by name
    assert out['GP'].to_list() == [4, 3, 0, 2]
    assert out['USG%'].to_list() == [15.0, 25.0, 0.0, 30.0]
