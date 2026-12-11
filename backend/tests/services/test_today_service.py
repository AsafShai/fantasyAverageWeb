import logging
from datetime import date

import pandas as pd

import polars as pl
import pytest

from app.models.injury_models import InjuryRecord
from app.services import today_service as today_module
from app.services.today_service import TodayService, classify_status


def rankings_row(period, team_id, name, **cats):
    base = {
        'scoring_period_id': period,
        'team_id': team_id,
        'team_name': name,
        'rk_fg_pct': 6.0, 'rk_ft_pct': 6.0, 'rk_three_pm': 6.0, 'rk_reb': 6.0,
        'rk_ast': 6.0, 'rk_stl': 6.0, 'rk_blk': 6.0, 'rk_pts': 6.0,
        'rk_total': 48.0, 'ranks': None,
    }
    base.update(cats)
    return base


def players_df(rows):
    return pl.DataFrame(rows)


def injury(player, status, team='LAL'):
    return InjuryRecord(
        game=f'{team}@BOS', team=team, player=player, status=status,
        injury='knee', last_update='2026-09-18T12:00:00',
    )


def set_report(monkeypatch, day, records):
    """Today's NBA report for `day` (today in ET for the test), every listed team submitted."""
    from app.services import injury_service
    from app.utils.name_matching import normalize_player_name

    monkeypatch.setattr(injury_service, 'today_et', lambda: day)
    teams = {r.team for r in records} or {'Los Angeles Lakers'}
    injury_service._reports_by_date[day.isoformat()] = injury_service.DateReport(
        report_time=None, teams_playing=set(teams), submitted=set(teams),
        records={normalize_player_name(r.player): r for r in records},
    )


@pytest.fixture(autouse=True)
def clear_cache():
    today_module.clear_today_hub_cache()
    yield
    today_module.clear_today_hub_cache()


class TestMovers:
    def test_deltas_between_the_two_latest_periods(self):
        rows = [
            rankings_row(10, 1, 'Alpha', rk_ast=4.0, rk_total=46.0),
            rankings_row(11, 1, 'Alpha', rk_ast=7.0, rk_total=49.0),
        ]
        movers = TodayService.build_movers(rows)

        by_cat = {m.category: m.delta for m in movers}
        assert by_cat['AST'] == 3.0
        assert by_cat['TOTAL'] == 3.0
        assert all(m.team_name == 'Alpha' for m in movers)

    def test_unchanged_categories_are_not_movers(self):
        rows = [
            rankings_row(10, 1, 'Alpha', rk_ast=4.0, rk_total=46.0),
            rankings_row(11, 1, 'Alpha', rk_ast=7.0, rk_total=49.0),
        ]
        assert {m.category for m in TodayService.build_movers(rows)} == {'AST', 'TOTAL'}

    def test_a_drop_is_a_negative_delta(self):
        rows = [
            rankings_row(10, 1, 'Alpha', rk_pts=9.0, rk_total=51.0),
            rankings_row(11, 1, 'Alpha', rk_pts=5.5, rk_total=47.5),
        ]
        by_cat = {m.category: m.delta for m in TodayService.build_movers(rows)}
        assert by_cat['PTS'] == -3.5

    def test_sorted_by_absolute_delta_descending_with_no_count_limit(self):
        previous = [rankings_row(10, tid, f'Team {tid}') for tid in range(1, 13)]
        latest = [
            rankings_row(11, tid, f'Team {tid}', rk_ast=6.0 + tid, rk_total=48.0 + tid)
            for tid in range(1, 13)
        ]
        movers = TodayService.build_movers(previous + latest)

        assert len(movers) == 24
        assert [abs(m.delta) for m in movers] == sorted((abs(m.delta) for m in movers), reverse=True)
        assert abs(movers[0].delta) == 12.0

    def test_zero_delta_movers_are_excluded_regardless_of_row_count(self):
        previous = [rankings_row(10, tid, f'Team {tid}') for tid in range(1, 21)]
        latest = [
            rankings_row(11, tid, f'Team {tid}', rk_ast=6.0 + (1.0 if tid % 2 == 0 else 0.0),
                         rk_total=48.0 + (1.0 if tid % 2 == 0 else 0.0))
            for tid in range(1, 21)
        ]
        movers = TodayService.build_movers(previous + latest)

        assert all(m.delta != 0 for m in movers)
        assert len(movers) == 20
        assert {int(m.delta) for m in movers} == {1}

    def test_single_period_yields_no_movers(self):
        assert TodayService.build_movers([rankings_row(11, 1, 'Alpha')]) == []

    def test_no_rows_yields_no_movers(self):
        assert TodayService.build_movers([]) == []

    def test_reads_a_category_that_only_exists_in_the_ranks_json(self):
        rows = [
            rankings_row(10, 1, 'Alpha', ranks={'TO': 3.0, 'TOTAL': 46.0}),
            rankings_row(11, 1, 'Alpha', ranks={'TO': 8.0, 'TOTAL': 46.0}),
        ]
        by_cat = {m.category: m.delta for m in TodayService.build_movers(rows)}
        assert by_cat == {'TO': 5.0}

    def test_a_team_missing_from_the_earlier_period_is_skipped(self):
        rows = [
            rankings_row(10, 1, 'Alpha'),
            rankings_row(11, 1, 'Alpha'),
            rankings_row(11, 2, 'Beta', rk_ast=12.0),
        ]
        assert TodayService.build_movers(rows) == []


def gp_row(period, team_id, gp):
    return {'scoring_period_id': period, 'team_id': team_id, 'gp': gp}


class TestRankChanges:
    def test_places_points_and_games_between_the_two_latest_periods(self):
        rows = [
            rankings_row(10, 1, 'Alpha', rk_ast=4.0, rk_total=50.0),
            rankings_row(10, 2, 'Beta', rk_total=48.0),
            rankings_row(11, 1, 'Alpha', rk_ast=3.0, rk_total=47.0),
            rankings_row(11, 2, 'Beta', rk_total=49.0),
        ]
        gp = [gp_row(10, 1, 60), gp_row(11, 1, 64), gp_row(10, 2, 58), gp_row(11, 2, 58)]

        changes = TodayService.build_rank_changes(rows, gp)

        assert (changes.previous_period, changes.latest_period) == (10, 11)
        alpha, beta = changes.teams
        assert (alpha.rank_delta, alpha.total_delta, alpha.gp_delta) == (-1, -3.0, 4)
        assert alpha.categories['AST'] == -1.0
        assert alpha.categories['REB'] == 0.0
        assert 'TOTAL' not in alpha.categories
        assert (beta.rank_delta, beta.total_delta, beta.gp_delta) == (1, 1.0, 0)

    def test_a_tie_shares_the_higher_place(self):
        rows = [
            rankings_row(10, 1, 'Alpha', rk_total=50.0),
            rankings_row(10, 2, 'Beta', rk_total=48.0),
            rankings_row(11, 1, 'Alpha', rk_total=49.0),
            rankings_row(11, 2, 'Beta', rk_total=49.0),
        ]
        by_team = {t.team_id: t for t in TodayService.build_rank_changes(rows, []).teams}
        assert by_team[1].rank_delta == 0
        assert by_team[2].rank_delta == 1

    def test_games_played_unknown_without_both_snapshots(self):
        rows = [rankings_row(10, 1, 'Alpha'), rankings_row(11, 1, 'Alpha')]
        (alpha,) = TodayService.build_rank_changes(rows, [gp_row(11, 1, 64)]).teams
        assert alpha.gp_delta is None

    def test_totals_mode_says_how_much_of_each_counting_stat_was_added(self):
        rows = [rankings_row(10, 1, 'Alpha'), rankings_row(11, 1, 'Alpha')]
        snaps = [
            {**gp_row(10, 1, 60), 'three_pm': 300, 'reb': 1200, 'ast': 700, 'stl': 200, 'blk': 100, 'pts': 4700},
            {**gp_row(11, 1, 64), 'three_pm': 312, 'reb': 1241, 'ast': 722, 'stl': 207, 'blk': 100, 'pts': 4818},
        ]
        (alpha,) = TodayService.build_rank_changes(rows, snaps, with_stats=True).teams
        assert alpha.stat_deltas == {'3PM': 12.0, 'REB': 41.0, 'AST': 22.0, 'STL': 7.0, 'BLK': 0.0, 'PTS': 118.0}
        assert 'FG%' not in alpha.stat_deltas

    def test_scored_extras_come_from_the_stats_document_and_unscored_ones_stay_out(self):
        extras = '{"TO": 1.0, "FG%": 0.5}'
        rows = [rankings_row(10, 1, 'Alpha', ranks=extras), rankings_row(11, 1, 'Alpha', ranks=extras)]
        snaps = [
            {**gp_row(10, 1, 60), 'pts': 4700, 'stats': '{"TO": 300, "FGA": 4000}'},
            {**gp_row(11, 1, 64), 'pts': 4818, 'stats': '{"TO": 309, "FGA": 4090}'},
        ]
        (alpha,) = TodayService.build_rank_changes(rows, snaps, with_stats=True).teams
        assert alpha.stat_deltas == {'PTS': 118.0, 'TO': 9.0}

    def test_averages_mode_has_no_stat_deltas(self):
        rows = [rankings_row(10, 1, 'Alpha'), rankings_row(11, 1, 'Alpha')]
        snaps = [{**gp_row(10, 1, 60), 'pts': 4700}, {**gp_row(11, 1, 64), 'pts': 4818}]
        (alpha,) = TodayService.build_rank_changes(rows, snaps).teams
        assert alpha.stat_deltas == {}

    def test_one_period_has_nothing_to_compare(self):
        changes = TodayService.build_rank_changes([rankings_row(11, 1, 'Alpha')], [])
        assert changes.teams == [] and changes.latest_period is None

    @pytest.mark.asyncio
    @pytest.mark.parametrize('mode, table', [
        ('averages', 'team_rankings_averages'),
        ('totals', 'team_rankings_totals'),
    ])
    async def test_each_mode_reads_its_own_rankings_table(self, mode, table):
        from unittest.mock import AsyncMock, MagicMock

        service = TodayService()
        service.db_service = MagicMock(
            get_latest_two_periods_rankings=AsyncMock(return_value=[]),
            get_team_snapshots_for_periods=AsyncMock(return_value=[]),
        )
        await service.get_rank_changes(mode)
        assert service.db_service.get_latest_two_periods_rankings.await_args.args[2] == table



class TestSettledRankChanges:
    """settled=True is the daily recap: the moves of the recap's night (named
    by the caller, else the newest night in the nightly ledger), never a slate
    in progress."""

    NIGHT = date(2026, 11, 19)

    def _service(self, night=NIGHT, stored_period=None, ledger_error=False):
        from unittest.mock import AsyncMock, MagicMock
        from app.models import RankChanges
        from app.services import tonight_changes

        service = TodayService()
        run = None if night is None else {'game_date': night, 'status': 'processed'}
        service.db_service = MagicMock(get_latest_model_nightly_run=AsyncMock(
            side_effect=RuntimeError('db down') if ledger_error else None, return_value=run))
        if stored_period is None and night is not None:
            stored_period = tonight_changes.period_of(night) - 1      # ESPN not rolled over yet
        stored = RankChanges(previous_period=(stored_period or 1) - 1, latest_period=stored_period)
        service._stored_rank_changes = AsyncMock(return_value=stored)
        return service, stored

    @staticmethod
    def _state(night, final, total, active=True):
        from app.services import tonight_changes
        from app.services.live_overlay_service import LiveState
        return LiveState(active=active, period=tonight_changes.period_of(night), as_of=None,
                         games_total=total, games_live=total - final, games_final=final,
                         official_updated_at=None)

    async def _run(self, service, state, tonight=None, synced=False, night=None):
        from unittest.mock import AsyncMock, MagicMock, patch
        provider = MagicMock(get_live_state=AsyncMock(return_value=state),
                             sync_db_now=AsyncMock(return_value=synced))
        with patch('app.services.today_service.DataProvider', return_value=provider), \
             patch('app.services.today_service.tonight_changes.tonight_rank_changes',
                   AsyncMock(return_value=tonight)) as live_moves:
            result = await service.get_rank_changes('averages', settled=True, night=night)
        return result, live_moves, provider

    @pytest.mark.asyncio
    async def test_the_finished_night_before_the_rollover_comes_from_the_live_overlay(self):
        service, _ = self._service()
        tonight = object()
        result, live_moves, _ = await self._run(service, self._state(self.NIGHT, final=4, total=4), tonight)
        assert result is tonight
        from app.services import tonight_changes
        assert live_moves.await_args.args[1:] == ('averages', tonight_changes.period_of(self.NIGHT))

    @pytest.mark.asyncio
    async def test_a_slate_still_in_progress_is_ignored(self):
        """The case settled exists for: the night's games are not all final."""
        service, stored = self._service()
        result, live_moves, _ = await self._run(service, self._state(self.NIGHT, final=3, total=4), object())
        assert result is stored
        live_moves.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_the_next_nights_slate_is_ignored_even_when_final(self):
        """The ledger is still on last night while tonight's games are live or
        done (the nightly hasn't run yet): the recap stays on the ledger night."""
        from datetime import timedelta
        service, stored = self._service(stored_period=None)
        nxt = self._state(self.NIGHT + timedelta(days=1), final=5, total=5)
        result, live_moves, _ = await self._run(service, nxt, object())
        assert result is stored
        live_moves.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_inactive_live_state_or_flag_off_falls_back_to_the_stored_periods(self):
        for state in (None, self._state(self.NIGHT, final=4, total=4, active=False)):
            service, stored = self._service()
            result, live_moves, _ = await self._run(service, state, object())
            assert result is stored
            live_moves.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_live_moves_unavailable_falls_back_to_the_stored_periods(self):
        service, stored = self._service()
        result, _, _ = await self._run(service, self._state(self.NIGHT, final=4, total=4), tonight=None)
        assert result is stored

    @pytest.mark.asyncio
    async def test_after_the_rollover_an_unwritten_snapshot_is_synced_then_reread(self):
        service, stored = self._service()
        # ESPN moved on: the live state is the next period, nothing started.
        from datetime import timedelta
        state = self._state(self.NIGHT + timedelta(days=1), final=0, total=5, active=False)
        result, _, provider = await self._run(service, state, synced=True)
        provider.sync_db_now.assert_awaited_once()
        assert service._stored_rank_changes.await_count == 2

    @pytest.mark.asyncio
    async def test_stored_periods_that_hold_the_night_need_no_sync(self):
        from app.services import tonight_changes
        service, stored = self._service(stored_period=tonight_changes.period_of(self.NIGHT))
        result, live_moves, provider = await self._run(service, None)
        assert result is stored
        provider.sync_db_now.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_espn_past_the_recap_night_reads_the_pair_that_ends_at_it(self):
        """The next night is in the ledger but not finished, and ESPN has rolled
        past the recap's night: the latest stored pair is the next night's
        riser and faller, so the pair that ends at the recap's night is read."""
        from unittest.mock import AsyncMock
        from app.models import RankChanges
        from app.services import tonight_changes
        period = tonight_changes.period_of(self.NIGHT)
        service, _ = self._service(stored_period=period + 1)
        pinned = RankChanges(previous_period=period - 1, latest_period=period)
        latest = RankChanges(previous_period=period, latest_period=period + 1)
        service._stored_rank_changes = AsyncMock(side_effect=[latest, pinned])
        result, _, provider = await self._run(service, None)
        assert result is pinned
        assert service._stored_rank_changes.await_args_list[1].kwargs == {'through': period}
        provider.sync_db_now.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_a_named_night_wins_over_the_ledger(self):
        """The recap names the night recap-night gave it, so a night that
        finishes between the two requests does not change the poster mid-load."""
        from app.services import tonight_changes
        from datetime import timedelta
        earlier = self.NIGHT - timedelta(days=1)
        service, _ = self._service()
        tonight = object()
        result, live_moves, _ = await self._run(service, self._state(earlier, final=4, total=4), tonight,
                                                night=earlier)
        assert result is tonight
        assert live_moves.await_args.args[2] == tonight_changes.period_of(earlier)
        service.db_service.get_latest_model_nightly_run.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_unreadable_ledger_serves_the_stored_periods(self):
        service, stored = self._service(ledger_error=True)
        result, live_moves, provider = await self._run(service, self._state(self.NIGHT, 4, 4), object())
        assert result is stored
        live_moves.assert_not_awaited()
        provider.sync_db_now.assert_not_awaited()


class TestClassifyStatus:
    @pytest.mark.parametrize('raw, expected', [
        ('Out', 'out'),
        ('OUT', 'out'),
        ('  Doubtful ', 'doubtful'),
        ('Questionable', 'questionable'),
        ('Probable', 'probable'),
        ('Available', 'available'),
    ])
    def test_each_report_status_keeps_its_own_identity(self, raw, expected):
        assert classify_status(raw) == expected

    def test_game_time_decision_is_the_reports_wording_for_questionable(self):
        assert classify_status('Game Time Decision') == 'questionable'

    def test_an_unknown_status_is_questionable_and_logged_by_name(self, caplog):
        with caplog.at_level(logging.WARNING):
            assert classify_status('Reconditioning') == 'questionable'
        assert 'Reconditioning' in caplog.text


class TestRosterHealth:
    def test_five_counts_over_players_with_a_game_tonight(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Austin Reaves', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Rui Hachimura', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Dalton Knecht', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Jaxson Hayes', 'Pro Team': 'LAL'},
            {'team_id': 2, 'fantasy_team_name': 'Beta', 'Name': 'Jayson Tatum', 'Pro Team': 'BOS'},
        ])
        injuries = {
            'lebronjames': 'out',
            'austinreaves': 'questionable',
            'ruihachimura': 'doubtful',
            'daltonknecht': 'probable',
        }

        health = TodayService.build_roster_health(df, {'LAL', 'BOS'}, injuries)
        alpha = {t.team_name: t for t in health}['Alpha']

        assert (alpha.out, alpha.doubtful, alpha.questionable, alpha.probable, alpha.available_tonight) == (
            1, 1, 1, 1, 1,
        )

    def test_the_five_counts_sum_to_the_players_on_tonights_slate(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': f'Player {i}', 'Pro Team': 'LAL'}
            for i in range(7)
        ])
        injuries = {'player0': 'out', 'player1': 'doubtful', 'player2': 'probable'}

        team = TodayService.build_roster_health(df, {'LAL'}, injuries)[0]
        total = (team.available_tonight + team.probable + team.questionable
                 + team.doubtful + team.out)
        assert total == 7

    def test_a_player_with_no_game_tonight_is_in_no_column(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Anthony Davis', 'Pro Team': 'DAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Kyrie Irving', 'Pro Team': 'DAL'},
        ])
        injuries = {'anthonydavis': 'out', 'kyrieirving': 'questionable'}

        team = TodayService.build_roster_health(df, {'LAL'}, injuries)[0]
        assert (team.available_tonight, team.out, team.questionable) == (1, 0, 0)

    def test_a_team_with_nobody_playing_tonight_still_gets_a_row_of_zeros(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
            {'team_id': 2, 'fantasy_team_name': 'Beta', 'Name': 'Kyrie Irving', 'Pro Team': 'DAL'},
        ])
        health = {t.team_name: t for t in TodayService.build_roster_health(df, {'LAL'}, {})}

        assert set(health) == {'Alpha', 'Beta'}
        beta = health['Beta']
        assert beta.games_tonight == 0
        assert (beta.available_tonight, beta.probable, beta.questionable, beta.doubtful, beta.out) == (
            0, 0, 0, 0, 0,
        )

    def test_every_fantasy_team_gets_exactly_one_row(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Austin Reaves', 'Pro Team': 'LAL'},
            {'team_id': 2, 'fantasy_team_name': 'Beta', 'Name': 'Someone Idle', 'Pro Team': 'DAL'},
        ])
        health = TodayService.build_roster_health(df, {'LAL'}, {})
        assert len(health) == 2
        assert sorted(t.team_name for t in health) == ['Alpha', 'Beta']

    def test_an_unknown_status_lands_in_questionable(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
        ])
        team = TodayService.build_roster_health(df, {'LAL'}, {'lebronjames': 'questionable'})[0]
        assert (team.questionable, team.available_tonight) == (1, 0)

    def test_free_agents_are_not_a_fantasy_team(self):
        df = players_df([
            {'team_id': 0, 'fantasy_team_name': None, 'Name': 'Free Agent', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
        ])
        health = TodayService.build_roster_health(df, {'LAL'}, {})
        assert [t.team_name for t in health] == ['Alpha']
        assert health[0].available_tonight == 1

    def test_sorted_by_out_then_doubtful_then_questionable_then_name(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'A One', 'Pro Team': 'LAL'},
            {'team_id': 2, 'fantasy_team_name': 'Beta', 'Name': 'B One', 'Pro Team': 'LAL'},
            {'team_id': 3, 'fantasy_team_name': 'Gamma', 'Name': 'C One', 'Pro Team': 'LAL'},
            {'team_id': 4, 'fantasy_team_name': 'Delta', 'Name': 'D One', 'Pro Team': 'LAL'},
        ])
        injuries = {'bone': 'out', 'cone': 'doubtful', 'done': 'questionable'}
        assert [t.team_name for t in TodayService.build_roster_health(df, {'LAL'}, injuries)] == [
            'Beta', 'Gamma', 'Delta', 'Alpha',
        ]

    def test_games_tonight_equals_the_sum_of_the_five_counts(self):
        df = players_df([
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'LeBron James', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Austin Reaves', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Rui Hachimura', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Dalton Knecht', 'Pro Team': 'LAL'},
            {'team_id': 1, 'fantasy_team_name': 'Alpha', 'Name': 'Jaxson Hayes', 'Pro Team': 'LAL'},
        ])
        injuries = {
            'lebronjames': 'out',
            'austinreaves': 'questionable',
            'ruihachimura': 'doubtful',
            'daltonknecht': 'probable',
        }

        team = TodayService.build_roster_health(df, {'LAL'}, injuries)[0]
        assert team.games_tonight == (
            team.available_tonight + team.probable + team.questionable + team.doubtful + team.out
        )
        assert team.games_tonight == 5

    def test_empty_frame_is_no_rows(self):
        assert TodayService.build_roster_health(pl.DataFrame(), {'LAL'}, {}) == []

    def test_injury_lookup_follows_the_shared_injury_rule(self, monkeypatch):
        """Report statuses where the team submitted (Available = no entry), ESPN
        elsewhere; every status lands in one of the five buckets."""
        set_report(monkeypatch, date(2026, 11, 1), [
            injury('James, LeBron', 'Out', team='Los Angeles Lakers'),
            injury('Reaves, Austin', 'Game Time Decision', team='Los Angeles Lakers'),
            injury('Hachimura, Rui', 'Doubtful', team='Los Angeles Lakers'),
            injury('Knecht, Dalton', 'Available', team='Los Angeles Lakers'),
        ])
        frame = pl.DataFrame({
            'Name': ['Jayson Tatum', 'Jaylen Brown', 'Dalton Knecht'],
            'Pro Team': ['BOS', 'BOS', 'LAL'],
            'injury_status': ['DAY_TO_DAY', 'SUSPENSION', 'OUT'],
        })

        assert TodayService._injury_lookup(frame, date(2026, 11, 1)) == {
            'jameslebron': 'out',
            'reavesaustin': 'questionable',
            'hachimurarui': 'doubtful',
            'jaysontatum': 'questionable',  # Boston has no report: ESPN
            'jaylenbrown': 'out',
            # Knecht: the Lakers' report lists him Available, so ESPN's OUT is not used.
        }


class TestFailOpen:
    @pytest.mark.asyncio
    async def test_a_dead_source_leaves_the_rest_of_the_hub_intact(self, monkeypatch):
        service = TodayService()

        async def boom():
            raise RuntimeError('injury feed down')

        async def movers():
            return [
                today_module.RankMover(team_id=1, team_name='Alpha', category='AST', delta=2.0)
            ]

        async def nightly():
            return None

        monkeypatch.setattr(service, '_get_tonight', boom)
        monkeypatch.setattr(service, '_get_movers', movers)
        monkeypatch.setattr(service, '_get_last_nightly', nightly)

        hub = await service.get_today_hub()

        assert len(hub.movers) == 1
        assert hub.roster_health == []
        assert hub.slate_date is None
        assert hub.games_count == 0

    @pytest.mark.asyncio
    async def test_every_source_failing_still_returns_a_hub(self, monkeypatch):
        service = TodayService()

        async def boom():
            raise RuntimeError('everything is down')

        monkeypatch.setattr(service, '_get_tonight', boom)
        monkeypatch.setattr(service, '_get_movers', boom)
        monkeypatch.setattr(service, '_get_last_nightly', boom)

        hub = await service.get_today_hub()
        assert hub.movers == []
        assert hub.roster_health == []
        assert hub.last_nightly is None

    @pytest.mark.asyncio
    async def test_the_composed_response_is_cached(self, monkeypatch):
        service = TodayService()
        calls = {'n': 0}

        async def movers():
            calls['n'] += 1
            return []

        async def tonight():
            return (None, 0, [])

        async def nightly():
            return None

        monkeypatch.setattr(service, '_get_movers', movers)
        monkeypatch.setattr(service, '_get_tonight', tonight)
        monkeypatch.setattr(service, '_get_last_nightly', nightly)

        await service.get_today_hub()
        await service.get_today_hub()
        assert calls['n'] == 1


class TestGamesCount:
    @pytest.mark.asyncio
    async def test_games_count_is_matchups_not_teams(self, monkeypatch):
        """get_games_today keys both teams of each game — 2 games is 4 entries."""
        from unittest.mock import AsyncMock, MagicMock
        from app.services.nba_matchup_service import GameInfo

        service = TodayService()
        service.matchup_service = MagicMock(
            get_games_today=AsyncMock(return_value={
                'LAL': GameInfo(opponent='BOS', is_home=True),
                'BOS': GameInfo(opponent='LAL', is_home=False),
                'NY': GameInfo(opponent='PHI', is_home=True),
                'PHI': GameInfo(opponent='NY', is_home=False),
            }),
            get_schedule_date=MagicMock(return_value='2026-10-20'),
        )
        service.data_provider = MagicMock(get_players_df=AsyncMock(return_value=players_df([
            {'Name': 'LeBron James', 'Pro Team': 'LAL', 'team_id': 1, 'fantasy_team_name': 'Alpha'},
        ])))
        monkeypatch.setattr(service, '_injury_lookup', lambda *_: {})

        _, games_count, _ = await service._get_tonight()
        assert games_count == 2


class TestInjuryReportRefreshesCachedHub:
    """A new injury report recounts the cached hub's roster health at once,
    without re-fetching the slate or resetting the hub's age."""

    @staticmethod
    def _service(monkeypatch, records):
        from unittest.mock import AsyncMock, MagicMock
        from app.services.nba_matchup_service import GameInfo

        set_report(monkeypatch, date(2026, 11, 1), records)
        service = TodayService()
        service.matchup_service = MagicMock(
            get_games_today=AsyncMock(return_value={'LAL': GameInfo(opponent='BOS', is_home=True)}),
            get_schedule_date=MagicMock(return_value='2026-11-01'),
        )
        service.data_provider = MagicMock(get_players_df=AsyncMock(return_value=players_df([
            {'Name': 'LeBron James', 'Pro Team': 'LAL', 'team_id': 1, 'fantasy_team_name': 'Alpha'},
            {'Name': 'Austin Reaves', 'Pro Team': 'LAL', 'team_id': 1, 'fantasy_team_name': 'Alpha'},
        ])))

        async def movers():
            return []

        async def nightly():
            return None

        monkeypatch.setattr(service, '_get_movers', movers)
        monkeypatch.setattr(service, '_get_last_nightly', nightly)
        return service

    @pytest.mark.asyncio
    async def test_report_recounts_cached_roster_health(self, monkeypatch):
        service = self._service(monkeypatch, [injury('LeBron James', 'Questionable', team='Los Angeles Lakers')])

        first = await service.get_today_hub()
        assert (first.roster_health[0].questionable, first.roster_health[0].out) == (1, 0)
        cached_at = today_module._hub_cache['ts']

        set_report(monkeypatch, date(2026, 11, 1), [
            injury('LeBron James', 'Out', team='Los Angeles Lakers'),
            injury('Austin Reaves', 'Doubtful', team='Los Angeles Lakers'),
        ])
        today_module.refresh_roster_health()

        hub = await service.get_today_hub()
        row = hub.roster_health[0]
        assert (row.out, row.doubtful, row.questionable, row.available_tonight) == (1, 1, 0, 0)
        assert today_module._hub_cache['ts'] == cached_at
        assert service.matchup_service.get_games_today.await_count == 1
        assert hub.slate_date == first.slate_date and hub.games_count == first.games_count
        assert first.roster_health[0].questionable == 1  # already-served hub untouched

    @pytest.mark.asyncio
    async def test_hub_composed_across_a_report_is_not_cached(self, monkeypatch):
        import asyncio
        from unittest.mock import AsyncMock
        from app.services.nba_matchup_service import GameInfo

        service = self._service(monkeypatch, [])
        release = asyncio.Event()

        async def slow_games():
            await release.wait()
            return {'LAL': GameInfo(opponent='BOS', is_home=True)}

        service.matchup_service.get_games_today = AsyncMock(side_effect=slow_games)
        build = asyncio.create_task(service.get_today_hub())
        await asyncio.sleep(0)
        today_module.refresh_roster_health()  # report lands mid-build
        release.set()
        await build

        assert today_module._hub_cache['value'] is None

    def test_refresh_without_a_cached_hub_is_a_no_op(self):
        today_module.refresh_roster_health()
        assert today_module._hub_cache['value'] is None


class TestRecapNight:
    """GET /league/recap-night: the newest night whose every part is in. The
    nightly writes the ledger row before it scores Boom or Bust, and ESPN's
    standings (the night's ranking, riser and faller) can reach the night
    later still: until both are in, the recap stays on the night before."""

    NIGHT = date(2026, 11, 19)
    BEFORE = date(2026, 11, 18)

    def _service(self, latest, ready, before=None, stored_period=None):
        from unittest.mock import AsyncMock, MagicMock
        from app.models import RankChanges
        from app.services import tonight_changes

        async def ready_run(require, before=None):
            return before_run if before is not None else ready

        before_run = before
        service = TodayService()
        service.db_service = MagicMock(
            get_latest_model_nightly_run=AsyncMock(return_value=latest),
            get_latest_recap_ready_run=AsyncMock(side_effect=ready_run),
        )
        if stored_period is None:
            stored_period = tonight_changes.period_of(self.NIGHT)        # the standings hold the night
        service._stored_rank_changes = AsyncMock(
            return_value=RankChanges(previous_period=stored_period - 1, latest_period=stored_period))
        return service

    async def _recap(self, service, state=None, synced=False):
        from unittest.mock import AsyncMock, MagicMock, patch
        provider = MagicMock(get_live_state=AsyncMock(return_value=state),
                             sync_db_now=AsyncMock(return_value=synced))
        with patch('app.services.today_service.DataProvider', return_value=provider):
            recap = await service.get_recap_night()
        return recap, provider

    @staticmethod
    def _finished(night):
        from app.services import tonight_changes
        from app.services.live_overlay_service import LiveState
        return LiveState(active=True, period=tonight_changes.period_of(night), as_of=None,
                         games_total=4, games_live=0, games_final=4, official_updated_at=None)

    @pytest.mark.asyncio
    async def test_a_finished_newest_night_is_the_recap_night(self):
        run = {'game_date': self.NIGHT, 'status': 'processed', 'num_rows': 240}
        service = self._service(run, run)
        recap, provider = await self._recap(service)
        assert recap.night.game_date == self.NIGHT
        assert recap.newest.game_date == self.NIGHT
        service.db_service.get_latest_recap_ready_run.assert_awaited_once_with(True)
        provider.sync_db_now.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_a_night_still_being_scored_keeps_the_night_before(self):
        latest = {'game_date': self.NIGHT, 'status': 'processed', 'num_rows': 240}
        before = {'game_date': self.BEFORE, 'status': 'processed', 'num_rows': 200}
        service = self._service(latest, before)
        recap, _ = await self._recap(service)
        assert recap.night.game_date == self.BEFORE
        assert recap.newest.game_date == self.NIGHT

    @pytest.mark.asyncio
    async def test_standings_without_the_night_keep_the_night_before(self):
        """The bug on the poster: Boom or Bust of the new night with the riser
        and faller of the night before. Until the standings hold the night
        (stored, live and final, or after a sync), the whole recap waits."""
        from app.services import tonight_changes
        latest = {'game_date': self.NIGHT, 'status': 'processed'}
        before = {'game_date': self.BEFORE, 'status': 'processed'}
        service = self._service(latest, latest, before=before,
                                stored_period=tonight_changes.period_of(self.NIGHT) - 1)
        recap, provider = await self._recap(service, state=None, synced=False)
        assert recap.night.game_date == self.BEFORE
        assert recap.newest.game_date == self.NIGHT
        provider.sync_db_now.assert_awaited_once()
        assert service.db_service.get_latest_recap_ready_run.await_args.kwargs == {'before': self.NIGHT}

    @pytest.mark.asyncio
    async def test_the_live_overlay_with_the_night_final_holds_it(self):
        from app.services import tonight_changes
        run = {'game_date': self.NIGHT, 'status': 'processed'}
        service = self._service(run, run, stored_period=tonight_changes.period_of(self.NIGHT) - 1)
        recap, provider = await self._recap(service, state=self._finished(self.NIGHT))
        assert recap.night.game_date == self.NIGHT
        provider.sync_db_now.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_a_sync_that_writes_the_night_holds_it(self):
        from unittest.mock import AsyncMock
        from app.models import RankChanges
        from app.services import tonight_changes
        period = tonight_changes.period_of(self.NIGHT)
        run = {'game_date': self.NIGHT, 'status': 'processed'}
        service = self._service(run, run)
        service._stored_rank_changes = AsyncMock(side_effect=[
            RankChanges(previous_period=period - 2, latest_period=period - 1),
            RankChanges(previous_period=period - 1, latest_period=period),
        ])
        recap, _ = await self._recap(service, synced=True)
        assert recap.night.game_date == self.NIGHT

    @pytest.mark.asyncio
    async def test_an_off_night_needs_no_surprises_or_standings(self):
        """The night with no games is ready as soon as the ledger says so."""
        from app.services import tonight_changes
        run = {'game_date': self.NIGHT, 'status': 'no_games'}
        service = self._service(run, None, stored_period=tonight_changes.period_of(self.NIGHT) - 1)
        recap, provider = await self._recap(service)
        assert recap.night.status == 'no_games'
        service.db_service.get_latest_recap_ready_run.assert_not_awaited()
        provider.sync_db_now.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_with_surprises_off_the_ledger_row_is_enough(self, monkeypatch):
        monkeypatch.setattr(today_module.settings, 'surprise_nightly_enabled', False)
        run = {'game_date': self.NIGHT, 'status': 'processed'}
        service = self._service(run, None)
        recap, _ = await self._recap(service)
        assert recap.night.game_date == self.NIGHT
        service.db_service.get_latest_recap_ready_run.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_an_empty_ledger_has_no_recap_night(self):
        service = self._service(None, None)
        recap, _ = await self._recap(service)
        assert recap.night is None and recap.newest is None

    @pytest.mark.asyncio
    async def test_a_failing_standings_check_keeps_the_night(self):
        from unittest.mock import AsyncMock
        run = {'game_date': self.NIGHT, 'status': 'processed'}
        service = self._service(run, run)
        service._stored_rank_changes = AsyncMock(side_effect=RuntimeError('db down'))
        recap, _ = await self._recap(service)
        assert recap.night.game_date == self.NIGHT

    @pytest.mark.asyncio
    async def test_a_lagging_answer_is_read_again_until_the_night_is_scored(self):
        """Not cached while it lags, so a backfill by another process (no
        generation bump here) still moves the recap on at the next look."""
        latest = {'game_date': self.NIGHT, 'status': 'processed'}
        before = {'game_date': self.BEFORE, 'status': 'processed'}
        service = self._service(latest, before)
        await service._recap_night_run()
        service.db_service.get_latest_recap_ready_run.side_effect = None
        service.db_service.get_latest_recap_ready_run.return_value = latest
        assert (await service._recap_night_run())['game_date'] == self.NIGHT
        await service._recap_night_run()
        assert service.db_service.get_latest_recap_ready_run.await_count == 2   # then cached


@pytest.mark.asyncio
async def test_last_nightly_reports_a_no_games_night(monkeypatch):
    service = TodayService()

    async def run():
        return {'game_date': date(2026, 11, 19), 'num_rows': 0, 'status': 'no_games'}

    # DBService is a process-wide singleton: patch, don't assign.
    monkeypatch.setattr(service.db_service, 'get_latest_model_nightly_run', run)
    nightly = await service._get_last_nightly()
    assert nightly is not None
    assert nightly.game_date == date(2026, 11, 19)
    assert nightly.rows == 0
    assert nightly.status == 'no_games'


class TestDbReadCache:
    """The hub's and the Rankings table's DB reads are reused across page views
    until the tables are written again, so a visit need not wake the database."""

    def _service(self, rows):
        from unittest.mock import AsyncMock, MagicMock

        service = TodayService()
        service.db_service = MagicMock(
            get_latest_two_periods_rankings=AsyncMock(return_value=rows),
            get_team_snapshots_for_periods=AsyncMock(return_value=[]),
            get_latest_model_nightly_run=AsyncMock(return_value={'game_date': date(2026, 11, 19)}),
        )
        return service

    ROWS = [rankings_row(10, 1, 'Alpha'), rankings_row(11, 1, 'Alpha', rk_total=50.0)]

    @pytest.mark.asyncio
    async def test_rank_changes_read_once_until_a_write(self):
        from app.utils import data_generation
        service = self._service(self.ROWS)

        first = await service._stored_rank_changes('averages')
        assert await service._stored_rank_changes('averages') is first
        assert service.db_service.get_latest_two_periods_rankings.await_count == 1

        data_generation.bump(data_generation.STANDINGS)    # what an upsert_rankings_* does
        await service._stored_rank_changes('averages')
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

    @pytest.mark.asyncio
    async def test_a_write_drops_only_the_reads_of_its_tables(self):
        from app.utils import data_generation
        service = self._service(self.ROWS)
        await service._latest_nightly_run()
        await service._get_movers()

        data_generation.bump(data_generation.NIGHTLY)
        await service._latest_nightly_run()
        await service._get_movers()
        assert service.db_service.get_latest_model_nightly_run.await_count == 2
        assert service.db_service.get_latest_two_periods_rankings.await_count == 1

        data_generation.bump(data_generation.STANDINGS)
        await service._latest_nightly_run()
        await service._get_movers()
        assert service.db_service.get_latest_model_nightly_run.await_count == 2
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

        # Unrelated writes (injuries, roster days, box scores) leave both.
        data_generation.bump(data_generation.INJURIES, data_generation.ROSTER_DAY, data_generation.BOX_SCORES)
        await service._latest_nightly_run()
        await service._get_movers()
        assert service.db_service.get_latest_model_nightly_run.await_count == 2
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

    @pytest.mark.asyncio
    async def test_the_standings_upsert_itself_invalidates(self):
        """No writer has to remember a counter: the DBService write bumps it."""
        from unittest.mock import AsyncMock
        from app.services.db_service import DBService
        service = self._service(self.ROWS)
        await service._stored_rank_changes('totals')
        db = DBService()
        db._get_pool = AsyncMock(return_value=None)     # no database: the write is a no-op
        try:
            await db.upsert_rankings_totals(5, None, 1, 2026)
        finally:
            del db._get_pool
        await service._stored_rank_changes('totals')
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

    @pytest.mark.asyncio
    async def test_modes_are_cached_separately(self):
        service = self._service(self.ROWS)
        await service._stored_rank_changes('averages')
        await service._stored_rank_changes('totals')
        await service._stored_rank_changes('totals')
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

    @pytest.mark.asyncio
    async def test_empty_result_is_not_kept(self):
        """The DB helpers return [] on failure; that must not stick."""
        service = self._service([])
        await service._stored_rank_changes('averages')
        await service._stored_rank_changes('averages')
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2

    @pytest.mark.asyncio
    async def test_expires_after_the_safety_cap(self, monkeypatch):
        """Without a write the reads last about a day (a write by another
        process shows within that), no longer an hour."""
        assert today_module._DB_READ_TTL_S >= 12 * 3600
        clock = [1000.0]
        monkeypatch.setattr(today_module.time, 'monotonic', lambda: clock[0])
        service = self._service(self.ROWS)
        await service._latest_nightly_run()
        clock[0] += today_module._DB_READ_TTL_S - 1
        await service._latest_nightly_run()
        assert service.db_service.get_latest_model_nightly_run.await_count == 1
        clock[0] += 1
        await service._latest_nightly_run()
        assert service.db_service.get_latest_model_nightly_run.await_count == 2

    @pytest.mark.asyncio
    async def test_nightly_clear_drops_the_reads(self):
        service = self._service(self.ROWS)
        await service._latest_nightly_run()
        await service._get_movers()
        today_module.clear_today_hub_cache()
        await service._latest_nightly_run()
        await service._get_movers()
        assert service.db_service.get_latest_model_nightly_run.await_count == 2
        assert service.db_service.get_latest_two_periods_rankings.await_count == 2


def test_peek_latest_nightly_run_reads_only_the_cache(monkeypatch):
    from app.services import today_service
    monkeypatch.setattr(today_service, "_db_reads", {})
    assert today_service.peek_latest_nightly_run() is None
    row = {"game_date": "2026-12-10", "status": "processed"}
    today_service._db_reads["nightly_run"] = (0.0, (), row)
    assert today_service.peek_latest_nightly_run() is row
