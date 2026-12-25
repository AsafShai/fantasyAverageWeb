import pytest
import pytest_asyncio
from app.services.ranking_service import RankingService
import polars as pl
from app.models.league import LeagueRankings
from app.models.stats import RankingStats
from app.exceptions import InvalidParameterError, ResourceNotFoundError
from unittest.mock import Mock, patch, AsyncMock, MagicMock


async def _no_memo(name, params, build):
    return await build()


@pytest.fixture
def ranking_service(sample_rankings_df, sample_totals_df):
    with patch('app.services.ranking_service.DataProvider'), \
            patch('app.services.ranking_service.ResponseBuilder') as mock_response_builder:
        service = RankingService()
        service.data_provider = AsyncMock()
        service.data_provider.get_live_state = AsyncMock(return_value=None)  # flag off
        service.data_provider.memo_response = _no_memo
        service.data_provider.get_data_date = MagicMock(return_value=None)
        service.data_provider.get_all_dataframes.return_value = (sample_totals_df, None, sample_rankings_df)
        service.response_builder = mock_response_builder.return_value
        return service


@pytest.mark.asyncio
async def test_settled_range_stays_on_stored_snapshots(ranking_service):
    """A settled range is the daily recap's night: a live slate must not replace it."""
    from datetime import date

    ranking_service.data_provider.db_service.get_snapshots_for_date_range = AsyncMock(return_value=(
        date(2026, 11, 18), date(2026, 11, 18),
        [{'team_id': 1, 'team_name': 'A', 'gp': 1, 'PTS': 10}],
        [{'team_id': 1, 'team_name': 'A', 'gp': 1, 'PTS': 4}],
    ))
    ranking_service.data_provider.get_live_state = AsyncMock(side_effect=AssertionError('live'))
    stored = pl.DataFrame({'team_id': [1]})
    ranking_service._compute_delta = Mock(return_value=stored)

    actual_start, actual_end, settled_delta, progress_delta, state = await ranking_service.range_deltas(
        date(2026, 11, 18), date(2026, 11, 19), settled=True,
    )

    assert (actual_start, actual_end, state) == (date(2026, 11, 18), date(2026, 11, 18), None)
    assert settled_delta is stored and progress_delta is stored
    ranking_service.data_provider.get_live_state.assert_not_called()


def _live_state(night, final, total, active=True):
    from app.services import tonight_changes
    from app.services.live_overlay_service import LiveState
    return LiveState(active=active, period=tonight_changes.period_of(night), as_of=None,
                     games_total=total, games_live=total - final, games_final=final,
                     official_updated_at=None)


def _stored_through(day, first_day):
    """A range's stored read: newest snapshot ``day``; the delta covers from
    ``first_day`` (the day after the baseline snapshot)."""
    return (day, first_day,
            [{'team_id': 1, 'team_name': 'A', 'gp': 1, 'PTS': 10}],
            [{'team_id': 1, 'team_name': 'A', 'gp': 1, 'PTS': 4}])


class TestSettledRangeBeforeTheRollover:
    """The daily recap asks for night..night+1 settled. Before ESPN rolls the
    night over the stored snapshots end the night before; then the night comes
    from the live frames, but only when they are that night, all final."""

    from datetime import date as _d
    NIGHT = _d(2026, 11, 19)

    def _arrange(self, ranking_service, state, synced=False, after_sync=None):
        from datetime import timedelta
        night = self.NIGHT
        reads = [_stored_through(night - timedelta(days=1), night)]
        if after_sync is not None:
            reads.append(after_sync)
        ranking_service.data_provider.db_service.get_snapshots_for_date_range = AsyncMock(side_effect=reads)
        ranking_service.data_provider.get_live_state = AsyncMock(return_value=state)
        ranking_service.data_provider.sync_db_now = AsyncMock(return_value=synced)
        live_frame = pl.DataFrame({'team_id': [1], 'live': [1]})
        ranking_service.data_provider.get_totals_df = AsyncMock(return_value=live_frame)
        deltas = {}

        def delta(end_df, start_df):
            key = 'live' if 'live' in end_df.columns else 'stored'
            deltas.setdefault(key, pl.DataFrame({'team_id': [1], 'kind': [key]}))
            return deltas[key]
        ranking_service._compute_delta = Mock(side_effect=delta)
        return deltas

    async def _call(self, ranking_service):
        from datetime import timedelta
        with patch('app.services.ranking_service.tonight_changes.as_snapshot', side_effect=lambda f: f):
            return await ranking_service.range_deltas(self.NIGHT, self.NIGHT + timedelta(days=1), settled=True)

    @pytest.mark.asyncio
    async def test_finished_night_comes_from_the_live_frames(self, ranking_service):
        state = _live_state(self.NIGHT, final=4, total=4)
        deltas = self._arrange(ranking_service, state)
        start, end, settled, progress, got_state = await self._call(ranking_service)
        assert (start, end) == (self.NIGHT, self.NIGHT)          # the headline matches the night
        assert settled is deltas['live'] and progress is deltas['live']
        assert got_state is state
        ranking_service.data_provider.sync_db_now.assert_not_awaited()
        calls = ranking_service.data_provider.get_totals_df.await_args_list
        assert all(c.kwargs.get('live') for c in calls)
        assert any(c.kwargs.get('settled') for c in calls)    # averages: finished games only

    @pytest.mark.asyncio
    async def test_a_slate_still_in_progress_stays_stored(self, ranking_service):
        from datetime import timedelta
        deltas = self._arrange(ranking_service, _live_state(self.NIGHT, final=3, total=4))
        start, end, settled, progress, got_state = await self._call(ranking_service)
        assert end == self.NIGHT - timedelta(days=1) and got_state is None
        assert settled is deltas['stored']
        # The official standings may be read for the team names, never the live ones.
        assert not any(c.kwargs.get('live') for c in ranking_service.data_provider.get_totals_df.await_args_list)

    @pytest.mark.asyncio
    async def test_another_nights_slate_stays_stored(self, ranking_service):
        from datetime import timedelta
        deltas = self._arrange(ranking_service, _live_state(self.NIGHT + timedelta(days=1), final=5, total=5))
        *_, settled, _, got_state = await self._call(ranking_service)
        assert settled is deltas['stored'] and got_state is None

    @pytest.mark.asyncio
    async def test_flag_off_stays_stored(self, ranking_service):
        deltas = self._arrange(ranking_service, None)
        *_, settled, _, got_state = await self._call(ranking_service)
        assert settled is deltas['stored'] and got_state is None
        ranking_service.data_provider.sync_db_now.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_after_the_rollover_the_snapshot_is_synced_and_reread(self, ranking_service):
        from datetime import timedelta
        after = _stored_through(self.NIGHT, self.NIGHT)
        deltas = self._arrange(ranking_service, _live_state(self.NIGHT + timedelta(days=1), 0, 5, active=False),
                               synced=True, after_sync=after)
        start, end, settled, _, got_state = await self._call(ranking_service)
        assert end == self.NIGHT and got_state is None
        assert ranking_service.data_provider.db_service.get_snapshots_for_date_range.await_count == 2
        assert settled is deltas['stored']

    @pytest.mark.asyncio
    async def test_a_sync_that_wrote_nothing_does_not_reread(self, ranking_service):
        self._arrange(ranking_service, None, synced=False)
        await self._call(ranking_service)
        assert ranking_service.data_provider.db_service.get_snapshots_for_date_range.await_count == 1


@pytest.mark.asyncio
async def test_get_league_rankings_success(ranking_service, sample_rankings_df):
    """Test successful league rankings retrieval"""
    expected_rankings = Mock(spec=LeagueRankings)

    ranking_service.response_builder.build_rankings_response.return_value = expected_rankings

    result = await ranking_service.get_league_rankings()

    assert result == expected_rankings
    ranking_service.data_provider.get_all_dataframes.assert_called_once()
    ranking_service.response_builder.build_rankings_response.assert_called_once()


@pytest.mark.asyncio
async def test_get_league_rankings_with_sort_by(ranking_service, sample_rankings_df):
    """Test league rankings with sort_by parameter"""
    expected_rankings = Mock(spec=LeagueRankings)

    ranking_service.response_builder.build_rankings_response.return_value = expected_rankings

    result = await ranking_service.get_league_rankings(sort_by='FG%')

    assert result == expected_rankings
    call_kwargs = ranking_service.response_builder.build_rankings_response.call_args
    assert call_kwargs.kwargs.get('sort_by') == 'FG%'


@pytest.mark.asyncio
async def test_get_league_rankings_with_order(ranking_service, sample_rankings_df):
    """Test league rankings with order parameter"""
    expected_rankings = Mock(spec=LeagueRankings)

    ranking_service.response_builder.build_rankings_response.return_value = expected_rankings

    result = await ranking_service.get_league_rankings(order='asc')

    assert result == expected_rankings
    call_kwargs = ranking_service.response_builder.build_rankings_response.call_args
    assert call_kwargs.kwargs.get('order') == 'asc'


@pytest.mark.asyncio
async def test_get_league_rankings_with_sort_by_and_order(ranking_service, sample_rankings_df):
    """Test league rankings with both sort_by and order parameters"""
    expected_rankings = Mock(spec=LeagueRankings)

    ranking_service.response_builder.build_rankings_response.return_value = expected_rankings

    result = await ranking_service.get_league_rankings(sort_by='FG%', order='asc')

    assert result == expected_rankings
    call_kwargs = ranking_service.response_builder.build_rankings_response.call_args
    assert call_kwargs.kwargs.get('sort_by') == 'FG%'
    assert call_kwargs.kwargs.get('order') == 'asc'


@pytest.mark.asyncio
async def test_get_league_rankings_data_provider_returns_none(ranking_service):
    """Test get_league_rankings when data provider returns None"""
    ranking_service.data_provider.get_all_dataframes.return_value = (None, None, None)

    with pytest.raises(ResourceNotFoundError, match="Unable to fetch rankings data from ESPN API"):
        await ranking_service.get_league_rankings()


@pytest.mark.asyncio
async def test_get_league_rankings_invalid_sort_column(ranking_service, sample_rankings_df):
    """Test get_league_rankings with invalid sort column"""
    with pytest.raises(InvalidParameterError, match="Invalid sort column: INVALID_COLUMN"):
        await ranking_service.get_league_rankings(sort_by='INVALID_COLUMN')


@pytest.mark.asyncio
async def test_get_league_rankings_invalid_order(ranking_service, sample_rankings_df):
    """Test get_league_rankings with invalid order parameter"""
    with pytest.raises(InvalidParameterError, match="Order must be 'asc' or 'desc'"):
        await ranking_service.get_league_rankings(order='invalid')


def test_is_valid_sort_column_case_insensitive(ranking_service, sample_rankings_df):
    """Test _is_valid_sort_column is case insensitive"""
    result = ranking_service._is_valid_sort_column('fg%', sample_rankings_df)
    assert result is True


# Integration test
class TestRankingServiceResponseBuilding:
    """Response building tests for RankingService with mocked data provider but real response building"""

    @pytest.fixture
    def response_building_ranking_service(self, sample_rankings_df, sample_totals_df, sample_averages_df):
        """Create RankingService with mocked DataProvider but real ResponseBuilder"""
        with patch('app.services.ranking_service.DataProvider'):
            service = RankingService()
            service.data_provider = AsyncMock()
            service.data_provider.get_live_state = AsyncMock(return_value=None)  # flag off
            service.data_provider.memo_response = _no_memo
            service.data_provider.get_all_dataframes.return_value = (sample_totals_df, sample_averages_df, sample_rankings_df)
            service.data_provider.get_data_date = MagicMock(return_value=None)
            from app.utils.constants import RANKING_CATEGORIES
            service.data_provider.get_ranking_categories.return_value = list(RANKING_CATEGORIES)
            service.data_provider.get_reverse_categories.return_value = set()
            return service

    @pytest.mark.asyncio
    async def test_get_league_rankings_response_building(self, response_building_ranking_service):
        """Integration test: Verify real LeagueRankings response building with default asc order by rank"""
        league_rankings = await response_building_ranking_service.get_league_rankings()

        assert isinstance(league_rankings, LeagueRankings), "Should return LeagueRankings object"
        assert len(league_rankings.averages_rankings) == 3, "Should have 3 rankings from sample data"

        expected_ranks = [1, 2, 3]
        actual_ranks = [ranking.rank for ranking in league_rankings.averages_rankings]
        assert actual_ranks == expected_ranks, f"Expected {expected_ranks}, got {actual_ranks}"

        expected_team_names = ['Team Alpha', 'Team Beta', 'Team Gamma']
        actual_team_names = [ranking.team.team_name for ranking in league_rankings.averages_rankings]
        assert actual_team_names == expected_team_names, f"Expected {expected_team_names}, got {actual_team_names}"

        first_ranking = league_rankings.averages_rankings[0]
        assert first_ranking.team.team_id == 1, "First team should be Team Alpha (best rank)"
        assert first_ranking.rank == 1, "First ranking should have rank 1"
        assert first_ranking.total_points == 18, "Should have correct total points from sample data"

    @pytest.mark.asyncio
    async def test_get_league_rankings_sorting_by_category(self, response_building_ranking_service):
        """Integration test: Verify sorting by specific category works correctly"""
        league_rankings = await response_building_ranking_service.get_league_rankings(sort_by='FG%', order='desc')

        expected_fg_ranks = [3, 2, 1]
        actual_fg_ranks = [ranking.category_ranks['FG%'] for ranking in league_rankings.averages_rankings]
        assert actual_fg_ranks == expected_fg_ranks, f"Expected {expected_fg_ranks}, got {actual_fg_ranks}"

        expected_team_names = ['Team Beta', 'Team Alpha', 'Team Gamma']
        actual_team_names = [ranking.team.team_name for ranking in league_rankings.averages_rankings]
        assert actual_team_names == expected_team_names, f"Expected {expected_team_names}, got {actual_team_names}"

    @pytest.mark.asyncio
    async def test_get_league_rankings_asc_order(self, response_building_ranking_service):
        """Integration test: Verify ascending order works correctly"""
        league_rankings = await response_building_ranking_service.get_league_rankings(order='asc')

        expected_ranks = [1, 2, 3]
        actual_ranks = [ranking.rank for ranking in league_rankings.averages_rankings]
        assert actual_ranks == expected_ranks, f"Expected {expected_ranks}, got {actual_ranks}"

        expected_team_names = ['Team Alpha', 'Team Beta', 'Team Gamma']
        actual_team_names = [ranking.team.team_name for ranking in league_rankings.averages_rankings]
        assert actual_team_names == expected_team_names, f"Expected {expected_team_names}, got {actual_team_names}"

    @pytest.mark.asyncio
    async def test_get_league_rankings_desc_order_by_total_points(self, response_building_ranking_service):
        """Integration test: Verify descending order by TOTAL_POINTS"""
        league_rankings = await response_building_ranking_service.get_league_rankings(sort_by='TOTAL_POINTS', order='desc')

        expected_total_points = [18, 17, 15]
        actual_total_points = [ranking.total_points for ranking in league_rankings.averages_rankings]
        assert actual_total_points == expected_total_points, f"Expected {expected_total_points}, got {actual_total_points}"

        expected_team_names = ['Team Alpha', 'Team Beta', 'Team Gamma']
        actual_team_names = [ranking.team.team_name for ranking in league_rankings.averages_rankings]
        assert actual_team_names == expected_team_names, f"Expected {expected_team_names}, got {actual_team_names}"


class TestRankingServiceIntegration:
    """True integration tests for RankingService with real component interaction"""

    @pytest_asyncio.fixture
    async def integration_ranking_service(self):
        """Create RankingService with real dependencies working together"""
        from app.services.ranking_service import RankingService
        service = RankingService()

        try:
            yield service
        finally:
            if hasattr(service.data_provider, '_client'):
                await service.data_provider.close()

    @pytest.mark.asyncio
    async def test_integration_ranking_data_flow(self, integration_ranking_service):
        """Test complete data flow: DataProvider -> ResponseBuilder for rankings"""
        league_rankings = await integration_ranking_service.get_league_rankings()

        assert isinstance(league_rankings, LeagueRankings)
        assert len(league_rankings.averages_rankings) == 3

        rankings = league_rankings.averages_rankings
        for i in range(len(rankings) - 1):
            assert rankings[i].rank <= rankings[i + 1].rank

        for ranking in rankings:
            assert isinstance(ranking, RankingStats)
            assert hasattr(ranking, 'team')
            assert hasattr(ranking, 'pts')
            assert hasattr(ranking, 'ast')
            assert hasattr(ranking, 'reb')
            assert hasattr(ranking, 'rank')
            assert ranking.rank is not None

    @pytest.mark.asyncio
    async def test_integration_sorting_functionality(self, integration_ranking_service):
        """Test that sorting parameters actually affect the service pipeline"""
        league_rankings = await integration_ranking_service.get_league_rankings(
            sort_by='PTS', order='desc'
        )

        assert isinstance(league_rankings, LeagueRankings)
        rankings = league_rankings.averages_rankings

        pts_ranks = [ranking.category_ranks['PTS'] for ranking in rankings]
        assert pts_ranks == sorted(pts_ranks, reverse=True), "PTS rank-in-category should be in descending order"

        league_rankings_asc = await integration_ranking_service.get_league_rankings(
            sort_by='AST', order='asc'
        )

        rankings_asc = league_rankings_asc.averages_rankings
        ast_ranks = [ranking.category_ranks['AST'] for ranking in rankings_asc]
        assert ast_ranks == sorted(ast_ranks), "AST rank-in-category should be in ascending order"

@pytest.mark.real_dataprovider
class TestDynamicCategoriesEndToEnd:
    """Full pipeline test: a real (unmocked) DataProvider + DataTransformer +
    StatsCalculator + ResponseBuilder, with only the ESPN HTTP call stubbed,
    proving a league that scores turnovers on top of the default 8 categories
    actually surfaces TO through RankingService.get_league_rankings()."""

    @staticmethod
    def _turnovers_league_payload():
        def team(team_id, name, pts, to):
            return {
                "id": team_id,
                "name": name,
                "valuesByStat": {
                    "0": pts, "1": 20, "2": 50, "3": 200, "6": 400,
                    "13": 400, "14": 850, "15": 150, "16": 200, "17": 100,
                    "19": 47.1, "20": 75.0, "42": 82, "40": 2000, "11": to,
                },
            }
        return {
            "scoringPeriodId": 5,
            "teams": [team(1, "Alpha", 1000, 120), team(2, "Beta", 1100, 90)],
            "settings": {"scoringSettings": {"scoringItems": [
                {"statId": sid} for sid in (19, 20, 17, 3, 6, 2, 1, 0, 11)
            ]}},
        }

    @pytest_asyncio.fixture
    async def real_ranking_service(self):
        from app.services.data_provider import DataProvider
        from unittest.mock import AsyncMock, MagicMock

        DataProvider._instance = None
        DataProvider._initialized = False
        service = RankingService()
        service.data_provider = DataProvider()
        service.data_provider.db_service = AsyncMock()
        # The cache is a singleton that outlives the DataProvider reset above,
        # so a payload another test warmed would answer this league's settings.
        service.data_provider.cache_manager.invalidate_cache()

        resp = MagicMock()
        resp.status_code = 200
        resp.headers = {"ETag": "e1"}
        resp.json.return_value = self._turnovers_league_payload()
        resp.raise_for_status = MagicMock()
        service.data_provider._client.get = AsyncMock(return_value=resp)

        yield service
        DataProvider._instance = None
        DataProvider._initialized = False

    @pytest.mark.asyncio
    async def test_turnovers_category_flows_through_to_response(self, real_ranking_service):
        result = await real_ranking_service.get_league_rankings()

        assert 'TO' in result.categories
        beta = next(r for r in result.averages_rankings if r.team.team_name == 'Beta')
        assert beta.stats['TO'] == pytest.approx(90 / 82)
        assert 'TO' in beta.category_ranks
        # This payload's scoringItems don't set isReverseItem, so TO is scored
        # as a normal (higher-is-better) category: Beta has fewer turnovers,
        # so it scores lowest (1) here. See TestReverseScoredRankings below
        # for the isReverseItem=True case.
        assert beta.category_ranks['TO'] == 1


@pytest.mark.real_dataprovider
class TestReverseScoredRankings:
    """Full pipeline test for a league where ESPN flags TO as isReverseItem —
    the team with fewer turnovers should score highest, not lowest."""

    @staticmethod
    def _reverse_turnovers_league_payload():
        def team(team_id, name, pts, to):
            return {
                "id": team_id,
                "name": name,
                "valuesByStat": {
                    "0": pts, "1": 20, "2": 50, "3": 200, "6": 400,
                    "13": 400, "14": 850, "15": 150, "16": 200, "17": 100,
                    "19": 47.1, "20": 75.0, "42": 82, "40": 2000, "11": to,
                },
            }
        return {
            "scoringPeriodId": 5,
            "teams": [team(1, "Alpha", 1000, 120), team(2, "Beta", 1100, 90)],
            "settings": {"scoringSettings": {"scoringItems": [
                {"statId": sid, "isReverseItem": sid == 11}
                for sid in (19, 20, 17, 3, 6, 2, 1, 0, 11)
            ]}},
        }

    @pytest_asyncio.fixture
    async def real_ranking_service(self):
        from app.services.data_provider import DataProvider

        DataProvider._instance = None
        DataProvider._initialized = False
        service = RankingService()
        service.data_provider = DataProvider()
        service.data_provider.db_service = AsyncMock()
        # The cache is a singleton that outlives the DataProvider reset above,
        # so a payload another test warmed would answer this league's settings.
        service.data_provider.cache_manager.invalidate_cache()

        resp = MagicMock()
        resp.status_code = 200
        resp.headers = {"ETag": "e1"}
        resp.json.return_value = self._reverse_turnovers_league_payload()
        resp.raise_for_status = MagicMock()
        service.data_provider._client.get = AsyncMock(return_value=resp)

        yield service
        DataProvider._instance = None
        DataProvider._initialized = False

    @pytest.mark.asyncio
    async def test_fewer_turnovers_scores_higher_in_averages_view(self, real_ranking_service):
        result = await real_ranking_service.get_league_rankings()
        beta = next(r for r in result.averages_rankings if r.team.team_name == 'Beta')
        alpha = next(r for r in result.averages_rankings if r.team.team_name == 'Alpha')
        # Beta has fewer turnovers (90 vs 120) -> should score highest (2)
        assert beta.category_ranks['TO'] == 2
        assert alpha.category_ranks['TO'] == 1

    @pytest.mark.asyncio
    async def test_fewer_turnovers_scores_higher_in_totals_view(self, real_ranking_service):
        result = await real_ranking_service.get_league_rankings()
        beta = next(r for r in result.totals_rankings if r.team.team_name == 'Beta')
        alpha = next(r for r in result.totals_rankings if r.team.team_name == 'Alpha')
        assert beta.category_ranks['TO'] == 2
        assert alpha.category_ranks['TO'] == 1


@pytest.mark.real_dataprovider
class TestDynamicCategoriesDateRange:
    """Full pipeline for the DB-backed date-range path: real DataProvider,
    DataTransformer and StatsCalculator, only the ESPN HTTP call and the
    snapshot rows stubbed, for a turnovers-scoring league."""

    @staticmethod
    def _turnovers_league_payload():
        return {
            "scoringPeriodId": 5,
            "teams": [
                {"id": 1, "name": "Alpha", "valuesByStat": {
                    "0": 1000, "1": 20, "2": 50, "3": 200, "6": 400,
                    "13": 400, "14": 850, "15": 150, "16": 200, "17": 100,
                    "19": 47.1, "20": 75.0, "42": 82, "40": 2000, "11": 120,
                }},
            ],
            "settings": {"scoringSettings": {"scoringItems": [
                {"statId": sid} for sid in (19, 20, 17, 3, 6, 2, 1, 0)
            ] + [{"statId": 11, "isReverseItem": True}]}},
        }

    @staticmethod
    def _snapshot(team_id, name, pts, to, gp, fgm, fga):
        return {
            "team_id": team_id, "team_name": name,
            "GP": float(gp), "FGM": float(fgm), "FGA": float(fga),
            "FG%": fgm / fga, "FTM": 100.0, "FTA": 125.0, "FT%": 0.8,
            "3PM": 100.0, "REB": 400.0, "AST": 200.0, "STL": 50.0,
            "BLK": 20.0, "PTS": float(pts), "TO": float(to),
        }

    @pytest_asyncio.fixture
    async def real_ranking_service(self):
        from app.services.data_provider import DataProvider

        DataProvider._instance = None
        DataProvider._initialized = False
        service = RankingService()
        service.data_provider = DataProvider()
        service.data_provider.db_service = AsyncMock()
        # The cache is a singleton that outlives the DataProvider reset above,
        # so a payload another test warmed would answer this league's settings.
        service.data_provider.cache_manager.invalidate_cache()

        resp = MagicMock()
        resp.status_code = 200
        resp.headers = {"ETag": "e1"}
        resp.json.return_value = self._turnovers_league_payload()
        resp.raise_for_status = MagicMock()
        service.data_provider._client.get = AsyncMock(return_value=resp)

        yield service
        DataProvider._instance = None
        DataProvider._initialized = False

    def _stub_range(self, service, rows_end, rows_start):
        from datetime import date as _date
        service.data_provider.db_service.get_snapshots_for_date_range = AsyncMock(
            return_value=(_date(2026, 1, 31), _date(2026, 1, 1), rows_end, rows_start)
        )

    @pytest.mark.asyncio
    async def test_range_rankings_include_turnovers(self, real_ranking_service):
        from datetime import date as _date
        self._stub_range(
            real_ranking_service,
            [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850),
             self._snapshot(2, "Beta", 900, 60, 40, 380, 800)],
            [self._snapshot(1, "Alpha", 400, 60, 20, 160, 340),
             self._snapshot(2, "Beta", 300, 20, 20, 150, 320)],
        )

        result = await real_ranking_service.get_league_rankings(
            start_date=_date(2026, 1, 1), end_date=_date(2026, 1, 31)
        )

        assert 'TO' in result.categories

    @pytest.mark.asyncio
    async def test_a_past_range_shows_the_current_team_name(self, real_ranking_service):
        """Team 1 is "Alpha" on ESPN today; its stored rows still say "Old Alpha"."""
        from datetime import date as _date
        self._stub_range(
            real_ranking_service,
            [self._snapshot(1, "Old Alpha", 1000, 120, 40, 400, 850),
             self._snapshot(2, "Beta", 900, 60, 40, 380, 800)],
            [self._snapshot(1, "Old Alpha", 400, 60, 20, 160, 340),
             self._snapshot(2, "Beta", 300, 20, 20, 150, 320)],
        )

        result = await real_ranking_service.get_league_rankings(
            start_date=_date(2026, 1, 1), end_date=_date(2026, 1, 31)
        )

        for table in (result.averages_rankings, result.totals_rankings):
            assert {row.team.team_id: row.team.team_name for row in table} == {1: "Alpha", 2: "Beta"}

    @pytest.mark.asyncio
    async def test_turnovers_are_differenced_and_reverse_ranked(self, real_ranking_service):
        """Alpha commits 60 turnovers over the window and Beta 40, so Beta --
        the lower raw value -- must score higher in TO, not lower."""
        from datetime import date as _date
        self._stub_range(
            real_ranking_service,
            [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850),
             self._snapshot(2, "Beta", 900, 60, 40, 380, 800)],
            [self._snapshot(1, "Alpha", 400, 60, 20, 160, 340),
             self._snapshot(2, "Beta", 300, 20, 20, 150, 320)],
        )

        result = await real_ranking_service.get_league_rankings(
            start_date=_date(2026, 1, 1), end_date=_date(2026, 1, 31)
        )

        to_rank = {row.team.team_name: row.category_ranks['TO']
                   for row in result.averages_rankings}
        assert to_rank['Beta'] > to_rank['Alpha']

    @pytest.mark.asyncio
    async def test_percentage_is_rebuilt_over_the_window_not_differenced(self, real_ranking_service):
        """FG% over the window is (FGM end-start)/(FGA end-start), not the
        difference of two cumulative percentages."""
        rows_end = [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850),
                    self._snapshot(2, "Beta", 900, 60, 40, 380, 800)]
        rows_start = [self._snapshot(1, "Alpha", 400, 60, 20, 160, 340),
                      self._snapshot(2, "Beta", 300, 20, 20, 150, 320)]
        delta = real_ranking_service._compute_delta(
            pl.DataFrame(rows_end), pl.DataFrame(rows_start)
        )

        alpha = delta.to_pandas().set_index('team_id').loc[1]
        assert alpha['FG%'] == pytest.approx((400 - 160) / (850 - 340))
        assert alpha['TO'] == 60.0

    @pytest.mark.asyncio
    async def test_missing_start_snapshot_treats_window_as_everything_so_far(self, real_ranking_service):
        rows_end = [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850)]
        delta = real_ranking_service._compute_delta(pl.DataFrame(rows_end), None)

        assert delta.to_pandas().set_index('team_id').loc[1]['TO'] == 120.0


class TestPlayedOnlyDateRange(TestDynamicCategoriesDateRange):
    """The daily recap's night: a team with no games is left out of the
    ranking, so the others are scored among themselves."""

    def _night(self, service):
        self._stub_range(
            service,
            [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850),
             self._snapshot(2, "Beta", 950, 60, 40, 380, 800),
             self._snapshot(3, "Idle", 500, 30, 20, 200, 400)],
            [self._snapshot(1, "Alpha", 400, 60, 20, 160, 340),
             self._snapshot(2, "Beta", 300, 20, 20, 150, 320),
             self._snapshot(3, "Idle", 500, 30, 20, 200, 400)],
        )

    @pytest.mark.asyncio
    async def test_idle_team_is_left_out(self, real_ranking_service):
        from datetime import date as _date
        self._night(real_ranking_service)

        result = await real_ranking_service.get_league_rankings(
            start_date=_date(2026, 1, 1), end_date=_date(2026, 1, 31), played_only=True,
        )

        assert {row.team.team_name for row in result.averages_rankings} == {"Alpha", "Beta"}
        assert {row.team.team_name for row in result.totals_rankings} == {"Alpha", "Beta"}
        assert result.league_team_count == 3
        # Two teams score 1 and 2 in a category, never 2 and 3.
        points = sorted(row.category_ranks['PTS'] for row in result.averages_rankings)
        assert points == [1, 2]

    @pytest.mark.asyncio
    async def test_a_night_nobody_played_is_no_data_not_an_error(self, real_ranking_service):
        """An off night (All-Star break): there is nothing to rank, which the
        route answers as 404, not as a server error."""
        from datetime import date as _date
        from app.exceptions import ResourceNotFoundError
        same = [self._snapshot(1, "Alpha", 1000, 120, 40, 400, 850), self._snapshot(2, "Beta", 950, 60, 40, 380, 800)]
        self._stub_range(real_ranking_service, same, same)

        with pytest.raises(ResourceNotFoundError):
            await real_ranking_service.get_league_rankings(
                start_date=_date(2026, 2, 14), end_date=_date(2026, 2, 14), played_only=True,
            )

    @pytest.mark.asyncio
    async def test_default_keeps_every_team(self, real_ranking_service):
        from datetime import date as _date
        self._night(real_ranking_service)

        result = await real_ranking_service.get_league_rankings(
            start_date=_date(2026, 1, 1), end_date=_date(2026, 1, 31),
        )

        assert len(result.averages_rankings) == 3
        assert result.league_team_count == 3


class _SnapshotConn:
    """Answers the category probe and the season load; counts the loads."""

    def __init__(self, days):
        self.days = days
        self.loads = 0

    async def fetchval(self, query, *args):
        return False

    async def fetch(self, query, *args):
        self.loads += 1
        return [{
            "scoring_period_id": i + 1, "date": day, "team_id": 1, "team_name": "A", "gp": i + 1,
            "fgm": i, "fga": 2 * i, "fg_pct": 0.5, "ftm": i, "fta": i, "ft_pct": 1.0,
            "three_pm": i, "reb": i, "ast": i, "stl": i, "blk": i, "pts": 100 * (i + 1),
        } for i, day in enumerate(self.days)]


class TestRangeReadsAreKept:
    """Every date range is answered from the season's rows, which DBService
    reads once per standings write."""

    @pytest.fixture
    def conn(self, ranking_service, monkeypatch):
        from datetime import date
        from types import SimpleNamespace
        from app.services.db_service import DBService

        conn = _SnapshotConn([date(2026, 11, d) for d in (9, 17, 18)])

        class Acquire:
            async def __aenter__(self):
                return conn

            async def __aexit__(self, *exc):
                return False

        db = object.__new__(DBService)
        monkeypatch.setattr(DBService, "_dynamic_columns", None)
        monkeypatch.setattr(db, "_get_pool", AsyncMock(return_value=SimpleNamespace(acquire=Acquire)), raising=False)
        ranking_service.data_provider.db_service = db
        return conn

    @pytest.mark.asyncio
    async def test_read_once_until_a_standings_write(self, ranking_service, conn):
        from datetime import date
        from app.utils import data_generation

        span = (date(2026, 11, 18), date(2026, 11, 19))
        start, end, delta, _, _ = await ranking_service.range_deltas(*span, settled=True)
        assert (start, end) == (date(2026, 11, 18), date(2026, 11, 18))
        assert delta["PTS"].to_list() == [100]
        again = await ranking_service.range_deltas(*span, settled=True)
        assert again[2].equals(delta) and conn.loads == 1

        # Another range needs no read of its own.
        start, _, delta, _, _ = await ranking_service.range_deltas(date(2026, 11, 10), date(2026, 11, 19), settled=True)
        assert start == date(2026, 11, 10) and delta["PTS"].to_list() == [200]
        assert conn.loads == 1

        data_generation.bump(data_generation.NIGHTLY, data_generation.BOX_SCORES)   # other tables
        await ranking_service.range_deltas(*span, settled=True)
        assert conn.loads == 1

        conn.days.append(date(2026, 11, 19))
        data_generation.bump(data_generation.STANDINGS)   # the snapshot sync
        _, end, _, _, _ = await ranking_service.range_deltas(*span, settled=True)
        assert end == date(2026, 11, 19) and conn.loads == 2

    @pytest.mark.asyncio
    async def test_a_range_before_the_first_snapshot_is_not_found(self, ranking_service, conn):
        from datetime import date

        for _ in range(2):
            with pytest.raises(ResourceNotFoundError):
                await ranking_service.range_deltas(date(2026, 11, 1), date(2026, 11, 8))
        assert conn.loads == 1   # a real answer, from the rows in memory

    @pytest.mark.asyncio
    async def test_a_sync_that_wrote_is_read_in_the_same_request(self, ranking_service, conn):
        """The recap's night right after ESPN's rollover: synced, then read again."""
        from datetime import date
        from app.utils import data_generation

        async def sync():
            conn.days.append(date(2026, 11, 19))
            data_generation.bump(data_generation.STANDINGS)
            return True
        ranking_service.data_provider.sync_db_now = AsyncMock(side_effect=sync)
        _, end, _, _, _ = await ranking_service.range_deltas(date(2026, 11, 19), date(2026, 11, 20), settled=True)
        assert end == date(2026, 11, 19) and conn.loads == 2
