from types import SimpleNamespace
import pytest

from app.utils.name_matching import normalize_player_name
import polars as pl
from unittest.mock import AsyncMock, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.services.nba_matchup_service import GameInfo

_MOCK_RANKS = {
    'LAL': {'pts': 28, 'reb': 25, 'ast': 12, 'stl': 8, 'blk': 30, 'three_pm': 15, 'fg_pct': 22},
    'CHA': {'pts': 5, 'reb': 8, 'ast': 10, 'stl': 20, 'blk': 3, 'three_pm': 6, 'fg_pct': 7},
}
_MOCK_VALUES = {
    'LAL': {'pts': 113.2, 'reb': 43.1, 'ast': 24.5, 'stl': 7.2, 'blk': 5.8, 'three_pm': 13.4, 'fg_pct': 0.467},
    'CHA': {'pts': 119.8, 'reb': 46.2, 'ast': 26.1, 'stl': 8.4, 'blk': 4.9, 'three_pm': 14.2, 'fg_pct': 0.481},
}
_MOCK_LEAGUE_AVG_VALUES = {
    'pts': 115.0, 'reb': 44.0, 'ast': 25.0, 'stl': 7.8, 'blk': 5.2, 'three_pm': 13.8, 'fg_pct': 0.473,
}
_MOCK_PACE = {'LAL': 97.5, 'CHA': 101.8}
_MOCK_GAMES = {
    'LAL': GameInfo(opponent='CHA', is_home=True),
    'CHA': GameInfo(opponent='LAL', is_home=False),
}
_MOCK_PLAYERS = pl.DataFrame([
    {'Name': 'Anthony Davis', 'Pro Team': 'LAL', 'Positions': 'C', 'status': 'ONTEAM', 'team_id': 1},
    {'Name': 'Player Off', 'Pro Team': 'BOS', 'Positions': 'PG', 'status': 'ONTEAM', 'team_id': 2},
])


@pytest.fixture
def mock_services(monkeypatch):
    # The route caches responses per slate; clear so tests stay independent.
    monkeypatch.setattr('app.routes.matchups._response_cache', {})
    svc = MagicMock()
    svc.get_all_def_data = AsyncMock(return_value={
        'ranks': _MOCK_RANKS,
        'values': _MOCK_VALUES,
        'league_avg_values': _MOCK_LEAGUE_AVG_VALUES,
        'pace': _MOCK_PACE,
    })
    svc.get_games_today = AsyncMock(return_value=_MOCK_GAMES)
    svc.get_schedule_date = MagicMock(return_value='2026-01-15')

    provider = MagicMock()
    provider.get_players_df = AsyncMock(return_value=_MOCK_PLAYERS)

    depth_chart_svc = MagicMock()
    depth_chart_svc.get_on_depth_chart_names = AsyncMock(return_value={'LAL': {'anthonydavis'}})

    monkeypatch.setattr('app.routes.matchups._matchup_service', svc)
    monkeypatch.setattr('app.routes.matchups._data_provider', provider)
    monkeypatch.setattr('app.routes.matchups._depth_chart_service', depth_chart_svc)
    monkeypatch.setattr(
        'app.routes.matchups.DBService',
        lambda: MagicMock(
            load_all_injury_statuses=AsyncMock(return_value=[]),
            get_recent_game_dates=AsyncMock(return_value=[]),
        ),
    )
    from app.services import injury_service
    monkeypatch.setattr(
        injury_service, 'get_db_service',
        lambda: MagicMock(load_all_injury_statuses=AsyncMock(return_value=[])),
    )
    return svc, provider


def test_returns_only_players_with_games(mock_services):
    client = TestClient(app)
    resp = client.get('/api/matchups/today')
    assert resp.status_code == 200
    data = resp.json()
    # Only LAL (Anthony Davis) has a game; BOS has no game in mock
    assert len(data) == 1
    assert data[0]['player_name'] == 'Anthony Davis'


@pytest.mark.parametrize('chart, sent', [
    ({'LAL': {'anthonydavis'}}, ['Anthony Davis']),            # a retired listing is dropped
    ({'LAL': set()}, ['Anthony Davis', 'Retired Listing']),    # an empty chart (failed fetch) proves nothing
])
def test_retired_listings_dropped_only_against_a_real_depth_chart(mock_services, monkeypatch, chart, sent):
    _, provider = mock_services
    provider.get_players_df = AsyncMock(return_value=pl.DataFrame([
        {'Name': 'Anthony Davis', 'Pro Team': 'LAL', 'Positions': 'C', 'status': 'ONTEAM', 'team_id': 1, 'GP': 0},
        {'Name': 'Retired Listing', 'Pro Team': 'LAL', 'Positions': 'PG', 'status': 'FREEAGENT', 'team_id': 0, 'GP': 0},
    ]))
    depth_chart_svc = MagicMock()
    depth_chart_svc.get_on_depth_chart_names = AsyncMock(return_value=chart)
    monkeypatch.setattr('app.routes.matchups._depth_chart_service', depth_chart_svc)
    data = TestClient(app).get('/api/matchups/today').json()
    assert [p['player_name'] for p in data] == sent


def test_response_shape(mock_services):
    client = TestClient(app)
    data = client.get('/api/matchups/today').json()
    player = data[0]
    assert player['opponent'] == 'CHA'
    assert player['def_ranks']['blk'] == 3  # CHA (opponent) ranks: blk=3
    assert set(player['def_ranks'].keys()) == {'pts', 'reb', 'ast', 'stl', 'blk', 'three_pm', 'fg_pct'}
    assert player['def_values']['pts'] == 119.8
    assert set(player['def_values'].keys()) == {'pts', 'reb', 'ast', 'stl', 'blk', 'three_pm', 'fg_pct'}
    assert player['league_avg_def_values']['pts'] == 115.0
    assert player['positions'] == ['C']
    assert 'pace' in player
    assert 'league_avg_pace' in player
    assert 'pace_badge' not in player
    assert player['game_date'] == '2026-01-15'
    assert player['on_depth_chart'] is True
    assert player['injury_status'] is None


def test_tags_player_not_on_depth_chart(mock_services, monkeypatch):
    depth_chart_svc = MagicMock()
    depth_chart_svc.get_on_depth_chart_names = AsyncMock(return_value={'LAL': set()})
    monkeypatch.setattr('app.routes.matchups._depth_chart_service', depth_chart_svc)
    client = TestClient(app)
    data = client.get('/api/matchups/today').json()
    # Backend tags only -- filtering happens client-side, so the player still
    # appears in the response even when absent from the depth chart.
    assert len(data) == 1
    assert data[0]['on_depth_chart'] is False


def test_injury_status_follows_the_shared_rule(mock_services, monkeypatch):
    """The slate's day decides, as on every page: the Lakers' NBA report when
    they submitted it, otherwise ESPN's status; nothing for a past slate."""
    from datetime import date
    from app.models.injury_models import InjuryRecord
    from app.services import injury_service

    _, provider = mock_services
    provider.get_players_df = AsyncMock(return_value=_MOCK_PLAYERS.with_columns(
        pl.Series('injury_status', ['DAY_TO_DAY', None]),
    ))
    monkeypatch.setattr(injury_service, 'today_et', lambda: date(2026, 1, 15))
    client = TestClient(app)

    # No report for the day: ESPN.
    data = client.get('/api/matchups/today').json()
    assert (data[0]['injury_status'], data[0]['injury_source']) == ('Day-To-Day', 'espn')

    # The Lakers submitted and list him Out: the report wins.
    monkeypatch.setattr('app.routes.matchups._response_cache', {})
    injury_service._reports_by_date['2026-01-15'] = injury_service.DateReport(
        report_time=None, teams_playing={'Los Angeles Lakers', 'Charlotte Hornets'}, submitted={'Los Angeles Lakers'},
        records={'anthonydavis': InjuryRecord(game='CHA@LAL', team='Los Angeles Lakers', player='Anthony Davis',
                                              status='Out', injury='', last_update='', game_date='2026-01-15')},
    )
    data = client.get('/api/matchups/today').json()
    assert (data[0]['injury_status'], data[0]['injury_source']) == ('Out', 'report')

    # A slate before today: no statuses.
    monkeypatch.setattr('app.routes.matchups._response_cache', {})
    monkeypatch.setattr(injury_service, 'today_et', lambda: date(2026, 1, 16))
    data = client.get('/api/matchups/today').json()
    assert data[0]['injury_status'] is None


def test_game_date_reflects_explicit_date_param(mock_services, monkeypatch):
    svc, _ = mock_services
    svc.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-16'])
    monkeypatch.setattr(
        'app.routes.matchups.DBService',
        lambda: MagicMock(get_recent_game_dates=AsyncMock(return_value=[]), load_all_injury_statuses=AsyncMock(return_value=[])),
    )
    client = TestClient(app)
    data = client.get('/api/matchups/today?date=20260116').json()
    assert data[0]['game_date'] == '2026-01-16'


def test_current_slate_date_reflects_resolved_date(mock_services):
    """Must be independent of /today's player list -- the label needs a
    correct answer even when zero players end up matched for a real slate."""
    client = TestClient(app)
    resp = client.get('/api/matchups/current-slate-date')
    assert resp.status_code == 200
    assert resp.json() == '2026-01-15'


def test_current_slate_date_is_null_in_offseason(mock_services):
    svc, _ = mock_services
    svc.get_schedule_date = MagicMock(return_value=None)
    client = TestClient(app)
    resp = client.get('/api/matchups/current-slate-date')
    assert resp.status_code == 200
    assert resp.json() is None


def test_current_slate_date_null_even_with_no_matched_players(mock_services):
    """The resolved date must not depend on whether any player happened to
    match -- a real slate can exist with zero matched fantasy-relevant
    players (edge case), and the picker still needs the correct date."""
    svc, _ = mock_services
    svc.get_schedule_date = MagicMock(return_value='2026-02-20')
    svc.get_games_today = AsyncMock(return_value={})  # no games matched to any player
    client = TestClient(app)
    resp = client.get('/api/matchups/current-slate-date')
    assert resp.status_code == 200
    assert resp.json() == '2026-02-20'


def test_returns_empty_on_no_games(mock_services):
    svc, provider = mock_services
    svc.get_games_today = AsyncMock(return_value={})
    client = TestClient(app)
    resp = client.get('/api/matchups/today')
    assert resp.status_code == 200
    assert resp.json() == []


def test_returns_empty_on_service_error(mock_services):
    svc, _ = mock_services
    svc.get_games_today = AsyncMock(side_effect=Exception('data source down'))
    client = TestClient(app)
    resp = client.get('/api/matchups/today')
    assert resp.status_code == 200
    assert resp.json() == []


def test_rejects_malformed_date(mock_services):
    client = TestClient(app)
    resp = client.get('/api/matchups/today?date=2026-01-15')  # dashes, not YYYYMMDD
    assert resp.status_code == 422


def test_rejects_date_outside_known_slates(mock_services, monkeypatch):
    svc, _ = mock_services
    svc.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-16'])
    monkeypatch.setattr(
        'app.routes.matchups.DBService',
        lambda: MagicMock(get_recent_game_dates=AsyncMock(return_value=[]), load_all_injury_statuses=AsyncMock(return_value=[])),
    )
    client = TestClient(app)
    resp = client.get('/api/matchups/today?date=20990101')
    assert resp.status_code == 404


def test_accepts_upcoming_date_in_whitelist(mock_services, monkeypatch):
    svc, _ = mock_services
    svc.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-16'])
    monkeypatch.setattr(
        'app.routes.matchups.DBService',
        lambda: MagicMock(get_recent_game_dates=AsyncMock(return_value=[]), load_all_injury_statuses=AsyncMock(return_value=[])),
    )
    client = TestClient(app)
    resp = client.get('/api/matchups/today?date=20260116')
    assert resp.status_code == 200


def test_clear_matchup_response_cache_empties_dict(monkeypatch):
    import app.routes.matchups as matchups_module
    monkeypatch.setattr(matchups_module, '_response_cache', {'today': (0.0, [])})
    matchups_module.clear_matchup_response_cache()
    assert matchups_module._response_cache == {}


# --- stale-while-revalidate --------------------------------------------------
# Past the TTL but inside the stale window, the cached slate is served at once
# and rebuilt in the background for the next caller.

import asyncio  # noqa: E402

from datetime import date  # noqa: E402

import app.routes.matchups as matchups_route  # noqa: E402
from app.services import freshness  # noqa: E402
from app.utils import background_tasks  # noqa: E402


async def _drain_background():
    while background_tasks._tasks:
        await asyncio.gather(*list(background_tasks._tasks), return_exceptions=True)


@pytest.fixture
def swr_clock(monkeypatch):
    clock = {'now': 10_000.0}
    monkeypatch.setattr(matchups_route.time, 'monotonic', lambda: clock['now'])
    monkeypatch.setattr(matchups_route, '_building', {})
    # The mocked slate's own day: yesterday's slate is never served as today's.
    monkeypatch.setattr(matchups_route.injury_service, 'today_et', lambda: date(2026, 1, 15))
    # No game on: while one is, a slate past its fresh time is rebuilt first.
    monkeypatch.setattr(freshness, 'games_on_since', lambda age_s: False)
    return clock


@pytest.mark.asyncio
async def test_stale_slate_is_served_at_once_and_rebuilt_in_background(mock_services, swr_clock):
    svc, provider = mock_services
    first = await matchups_route.get_matchups_today(date=None)
    assert svc.get_games_today.await_count == 1

    swr_clock['now'] += matchups_route._RESPONSE_CACHE_TTL_S + 1
    served = await matchups_route.get_matchups_today(date=None)
    assert served is first
    assert svc.get_games_today.await_count == 1

    await _drain_background()
    assert svc.get_games_today.await_count == 2
    rebuilt = await matchups_route.get_matchups_today(date=None)
    assert rebuilt is not first
    assert [r.player_name for r in rebuilt] == [r.player_name for r in first]
    assert svc.get_games_today.await_count == 2


@pytest.mark.asyncio
async def test_stale_slate_concurrent_callers_trigger_one_rebuild(mock_services, swr_clock):
    svc, _ = mock_services
    first = await matchups_route.get_matchups_today(date=None)

    swr_clock['now'] += matchups_route._RESPONSE_CACHE_TTL_S + 1
    served = await asyncio.gather(*(matchups_route.get_matchups_today(date=None) for _ in range(10)))
    await _drain_background()

    assert all(r is first for r in served)
    assert svc.get_games_today.await_count == 2


@pytest.mark.asyncio
async def test_slate_past_stale_window_is_rebuilt_before_answering(mock_services, swr_clock):
    svc, _ = mock_services
    first = await matchups_route.get_matchups_today(date=None)

    swr_clock['now'] += freshness.MATCHUPS.quiet_s + 1
    again = await matchups_route.get_matchups_today(date=None)

    assert again is not first
    assert svc.get_games_today.await_count == 2


@pytest.mark.asyncio
async def test_yesterdays_default_slate_is_not_served_as_the_upcoming_one(mock_services, swr_clock, monkeypatch):
    svc, _ = mock_services
    await matchups_route.get_matchups_today(date=None)
    monkeypatch.setattr(matchups_route.injury_service, 'today_et', lambda: date(2026, 1, 16))
    await matchups_route.get_matchups_today(date=None)
    assert svc.get_games_today.await_count == 2


@pytest.mark.asyncio
async def test_background_rebuild_failure_keeps_serving_cached_slate(mock_services, swr_clock):
    _, provider = mock_services
    first = await matchups_route.get_matchups_today(date=None)

    swr_clock['now'] += matchups_route._RESPONSE_CACHE_TTL_S + 1
    provider.get_players_df = AsyncMock(side_effect=RuntimeError('espn down'))
    assert await matchups_route.get_matchups_today(date=None) is first
    await _drain_background()

    assert matchups_route._response_cache['today'][1] is first
    assert matchups_route._building == {}


@pytest.mark.asyncio
async def test_rebuild_started_before_nightly_invalidation_is_not_cached(mock_services, swr_clock):
    svc, _ = mock_services
    await matchups_route.get_matchups_today(date=None)
    swr_clock['now'] += matchups_route._RESPONSE_CACHE_TTL_S + 1

    release = asyncio.Event()
    real_games = svc.get_games_today.return_value

    async def slow_games(date=None):
        await release.wait()
        return real_games

    svc.get_games_today = AsyncMock(side_effect=slow_games)
    await matchups_route.get_matchups_today(date=None)  # stale hit, spawns rebuild
    await asyncio.sleep(0)
    matchups_route.clear_matchup_response_cache()  # nightly fold-in lands mid-rebuild
    release.set()
    await _drain_background()

    assert 'today' not in matchups_route._response_cache


@pytest.mark.asyncio
async def test_pinned_date_stale_hit_skips_revalidation_and_rebuilds_that_date(mock_services, swr_clock, monkeypatch):
    svc, _ = mock_services
    known = AsyncMock(return_value=True)
    monkeypatch.setattr(matchups_route, '_is_known_slate_date', known)
    first = await matchups_route.get_matchups_today(date='20260115')
    assert known.await_count == 1

    swr_clock['now'] += matchups_route._RESPONSE_CACHE_TTL_S + 1
    assert await matchups_route.get_matchups_today(date='20260115') is first
    await _drain_background()

    assert known.await_count == 1
    assert svc.get_games_today.await_args_list[-1].kwargs == {'date': '20260115'}


# --- injury reports patch cached slates ---------------------------------------

@pytest.mark.asyncio
async def test_injury_report_patches_cached_slate_without_resetting_its_age(mock_services, swr_clock):
    svc, _ = mock_services
    first = await matchups_route.get_matchups_today(date=None)
    assert first[0].injury_status is None
    cached_at = matchups_route._response_cache['today'][0]

    matchups_route.apply_injury_changes({'anthonydavis': 'Questionable', 'someoneelse': 'Doubtful'})

    served = await matchups_route.get_matchups_today(date=None)
    assert served[0].injury_status == 'Questionable'
    assert served[0].player_name == 'Anthony Davis'
    assert matchups_route._response_cache['today'][0] == cached_at
    assert svc.get_games_today.await_count == 1  # patched in place, not rebuilt
    assert first[0].injury_status is None  # an already-served list is not mutated

    matchups_route.apply_injury_changes({'anthonydavis': None})
    assert (await matchups_route.get_matchups_today(date=None))[0].injury_status is None


@pytest.mark.asyncio
async def test_a_player_going_out_rebuilds_the_slate(mock_services, swr_clock):
    """Out and Doubtful move the teammates' default minutes, so that slate is
    built again rather than patched."""
    svc, _ = mock_services
    await matchups_route.get_matchups_today(date=None)

    matchups_route.apply_injury_changes({'anthonydavis': 'Out'})

    assert 'today' not in matchups_route._response_cache
    await matchups_route.get_matchups_today(date=None)
    assert svc.get_games_today.await_count == 2


@pytest.mark.asyncio
async def test_a_report_ruling_out_a_player_taken_as_playing_rebuilds_the_slate(mock_services, swr_clock):
    """On a later day ESPN's Out with a return date by the game is taken as
    playing. The report then says Out: the tag is the same, the minutes are not."""
    await matchups_route.get_matchups_today(date=None)
    cached_at, rows = matchups_route._response_cache['today']
    playing = rows[0].model_copy(update={'injury_status': 'Out', 'projection': SimpleNamespace(counted_out=False)})
    matchups_route._response_cache['today'] = (cached_at, [playing, *rows[1:]])

    matchups_route.apply_injury_changes({normalize_player_name(rows[0].player_name): 'Out'})

    assert 'today' not in matchups_route._response_cache


@pytest.mark.asyncio
async def test_slate_built_across_an_injury_report_is_not_cached(mock_services, swr_clock):
    svc, _ = mock_services
    release = asyncio.Event()
    real_games = svc.get_games_today.return_value

    async def slow_games(date=None):
        await release.wait()
        return real_games

    svc.get_games_today = AsyncMock(side_effect=slow_games)
    build = asyncio.create_task(matchups_route.get_matchups_today(date=None))
    await asyncio.sleep(0)
    matchups_route.apply_injury_changes({'anthonydavis': 'Out'})  # lands mid-build
    release.set()
    await build

    assert 'today' not in matchups_route._response_cache


@pytest.mark.asyncio
async def test_foreground_build_started_before_nightly_invalidation_is_not_cached(mock_services, swr_clock):
    # A cold request (nothing cached) builds in the foreground; the nightly
    # fold-in clearing the cache mid-build must keep its pre-fold-in result out.
    svc, _ = mock_services
    release = asyncio.Event()
    real_games = svc.get_games_today.return_value

    async def slow_games(date=None):
        await release.wait()
        return real_games

    svc.get_games_today = AsyncMock(side_effect=slow_games)
    build = asyncio.create_task(matchups_route.get_matchups_today(date=None))
    await asyncio.sleep(0)
    matchups_route.clear_matchup_response_cache()  # nightly fold-in lands mid-build
    release.set()
    served = await build

    assert served  # the caller still gets its slate
    assert 'today' not in matchups_route._response_cache


class TestInactiveListing:
    """ESPN keeps retired players under their last NBA team; they are not sent."""

    def test_unowned_never_played_off_depth_chart_is_inactive(self):
        assert matchups_route.inactive_listing({'status': 'FREEAGENT', 'GP': 0}, on_depth_chart=False)

    def test_depth_chart_player_is_kept_even_without_games(self):
        # e.g. an injured rookie yet to debut, still listed by his team
        assert not matchups_route.inactive_listing({'status': 'FREEAGENT', 'GP': 0}, on_depth_chart=True)

    def test_rostered_player_is_kept(self):
        assert not matchups_route.inactive_listing({'status': 'ONTEAM', 'GP': 0}, on_depth_chart=False)

    def test_free_agent_who_played_is_kept(self):
        assert not matchups_route.inactive_listing({'status': 'FREEAGENT', 'GP': 3}, on_depth_chart=False)


class TestTeamMinutes:
    """POST /team-minutes: the what-if for one team of the upcoming slate."""

    def _client(self, monkeypatch, *, model: bool = True):
        projections = MagicMock()
        projections.has_minutes_model = AsyncMock(return_value=model)
        projections.project_today = AsyncMock(return_value={})
        monkeypatch.setattr('app.routes.matchups._projection_service', projections)
        from app.utils.rate_limit import limiter
        monkeypatch.setattr(limiter, 'enabled', False)
        return TestClient(app), projections

    def test_answers_for_the_slate_the_page_shows(self, mock_services, monkeypatch):
        client, projections = self._client(monkeypatch)
        resp = client.post('/api/matchups/team-minutes', json={'team': 'LAL', 'out': ['Anthony Davis'], 'game_date': '2026-01-15'})
        assert resp.status_code == 200
        assert projections.project_today.await_args.args[2] == frozenset({'anthonydavis'})

    def test_answers_for_a_coming_game_day_with_that_days_games(self, mock_services, monkeypatch):
        client, projections = self._client(monkeypatch)
        from app.routes import matchups
        matchups._matchup_service.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-15', '2026-01-18'])
        monkeypatch.setattr(matchups.injury_service, 'espn_return_dates', AsyncMock(return_value={}))
        resp = client.post('/api/matchups/team-minutes', json={'team': 'LAL', 'out': [], 'game_date': '2026-01-18'})
        assert resp.status_code == 200
        assert matchups._matchup_service.get_games_today.await_args.kwargs == {'date': '20260118'}
        projections.project_today.assert_awaited_once()

    def test_a_coming_day_without_espns_return_dates_is_not_answered(self, mock_services, monkeypatch):
        """That day's slate shows plain defaults then: a what-if would not match it."""
        client, projections = self._client(monkeypatch)
        from app.routes import matchups
        matchups._matchup_service.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-15', '2026-01-18'])
        monkeypatch.setattr(matchups.injury_service, 'espn_return_dates', AsyncMock(return_value=None))
        resp = client.post('/api/matchups/team-minutes', json={'team': 'LAL', 'out': [], 'game_date': '2026-01-18'})
        assert resp.status_code == 503
        projections.project_today.assert_not_awaited()

    def test_refuses_a_what_if_for_a_slate_that_moved_on(self, mock_services, monkeypatch):
        client, projections = self._client(monkeypatch)
        from app.routes import matchups
        matchups._matchup_service.get_upcoming_game_dates = AsyncMock(return_value=['2026-01-15', '2026-01-18'])
        resp = client.post('/api/matchups/team-minutes', json={'team': 'LAL', 'out': [], 'game_date': '2026-01-14'})
        assert resp.status_code == 409
        projections.project_today.assert_not_awaited()

    def test_a_team_off_the_slate_is_not_found(self, mock_services, monkeypatch):
        client, _ = self._client(monkeypatch)
        assert client.post('/api/matchups/team-minutes', json={'team': 'BOS', 'out': []}).status_code == 404

    def test_without_the_minutes_model_it_fails_instead_of_answering_plain_defaults(self, mock_services, monkeypatch):
        client, projections = self._client(monkeypatch, model=False)
        resp = client.post('/api/matchups/team-minutes', json={'team': 'LAL', 'out': [], 'game_date': '2026-01-15'})
        assert resp.status_code == 503
        projections.project_today.assert_not_awaited()
