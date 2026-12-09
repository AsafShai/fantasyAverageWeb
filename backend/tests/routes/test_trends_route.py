from unittest.mock import AsyncMock, MagicMock

import pandas as pd

import polars as pl
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.exceptions import DataSourceError, ResourceNotFoundError
from app.models.trend_models import (
    CategoryResponse,
    GameLogEntry,
    GameLogResponse,
    MinutesMoverItem,
    MinutesResponse,
    RegressionPlayerGroup,
    RegressionResponse,
    RegressionStatItem,
    UsageResponse,
    UsageRoleItem,
)

_MOCK_PLAYERS = pl.DataFrame([
    {'Name': 'Klay Thompson', 'Pro Team': 'DAL', 'Positions': 'SG', 'status': 'FREEAGENT', 'fantasy_team_name': None},
])

_MOCK_RESPONSE = RegressionResponse(
    items=[
        RegressionPlayerGroup(
            player_id=202691, player_name='Klay Thompson', pro_team='DAL', position='SG', fantasy_status='FA',
            games_last_15d=6,
            stats=[RegressionStatItem(
                stat='3P%', current_pct=33.1, baseline_pct=41.2, dev=-8.1,
                attempts_per_game=8.4, drift_score=0.68,
            )],
        ),
    ],
    window_days=15,
    baseline_seasons=2,
    mode='season',
    last_updated='2026-07-18T12:00:00',
    min_season_attempts={'3P%': 40, 'FT%': 40, 'FG%': 100},
    min_window_attempts=10,
    min_baseline_attempts=50,
)


_MOCK_MINUTES_RESPONSE = MinutesResponse(
    items=[
        MinutesMoverItem(
            player_id=1630245, player_name='Ayo Dosunmu', pro_team='CHI', position='PG', fantasy_status='FA',
            games_last_15d=7, season_mpg=24.1, l5_mpg=31.8, delta_mpg=7.7,
            season_gp=48, window_gp=5, low_sample=False,
        ),
    ],
    window_days=15,
    last_updated='2026-07-18T12:00:00',
    min_season_gp=10,
    min_window_gp=2,
)


_MOCK_USAGE_RESPONSE = UsageResponse(
    items=[
        UsageRoleItem(
            player_id=1630245, player_name='Ayo Dosunmu', pro_team='CHI', position='PG', fantasy_status='FA',
            games_last_15d=7, season_usg=18.2, l5_usg=24.6, delta_usg=6.4,
            season_mpg=24.1, l5_mpg=31.8, delta_mpg=7.7,
            season_gp=48, window_gp=5, role_badge='Role ↑',
        ),
    ],
    window_days=15,
    last_updated='2026-07-18T12:00:00',
    min_season_gp=10,
    min_window_gp=2,
)


_MOCK_GAME_LOG = GameLogResponse(
    player_id=1630245, player_name='Ayo Dosunmu', season='2025-26',
    window_days=15, window_start='2026-07-03', season_gp=2,
    season_mpg=28.0, season_usg=21.4,
    season_pct={'3P%': 35.0, 'FT%': 80.0, 'FG%': 47.0},
    baseline_pct={'3P%': 38.0, 'FT%': 78.0, 'FG%': 49.0},
    league_pct={'3P%': 36.0, 'FT%': 78.5, 'FG%': 47.0},
    baseline_seasons=2,
    games=[
        GameLogEntry(game_date='2026-07-10', matchup='CHI vs. MIL', min=30.0, usg=22.5,
                     fgm=7, fga=14, ftm=2, fta=2, fg3m=2, fg3a=5),
        GameLogEntry(game_date='2026-07-12', matchup='CHI @ DET', min=26.0, usg=20.3,
                     fgm=5, fga=12, ftm=4, fta=6, fg3m=1, fg3a=4),
    ],
)


_MOCK_CATEGORY_RESPONSE = CategoryResponse(
    items=[],
    window_days=15,
    last_updated='2026-07-18T12:00:00',
    league_categories=['3PM', 'REB', 'PTS'],
    reverse_categories=[],
    min_season_gp=10,
    min_window_gp=2,
    min_delta={'PTS': 3.0},
)


@pytest.fixture
def mock_services(monkeypatch):
    svc = MagicMock()
    svc.get_shooting_regression = AsyncMock(return_value=_MOCK_RESPONSE)
    svc.get_minutes_movers = AsyncMock(return_value=_MOCK_MINUTES_RESPONSE)
    svc.get_usage_role = AsyncMock(return_value=_MOCK_USAGE_RESPONSE)
    svc.get_player_game_log = AsyncMock(return_value=_MOCK_GAME_LOG)
    svc.get_category_movers = AsyncMock(return_value=_MOCK_CATEGORY_RESPONSE)

    provider = MagicMock()
    provider.get_players_df = AsyncMock(return_value=_MOCK_PLAYERS)
    provider.get_ranking_categories = AsyncMock(return_value=['FG%', '3PM', 'REB', 'PTS', 'TO'])
    provider.get_reverse_categories = AsyncMock(return_value={'TO'})

    monkeypatch.setattr('app.routes.trends._trend_service', svc)
    monkeypatch.setattr('app.routes.trends._data_provider', provider)
    return svc, provider


def test_get_regression_returns_response(mock_services):
    client = TestClient(app)
    resp = client.get('/api/trends/regression')

    assert resp.status_code == 200
    data = resp.json()
    assert len(data['items']) == 1
    group = data['items'][0]
    assert group['player_name'] == 'Klay Thompson'
    assert group['fantasy_status'] == 'FA'
    assert group['stats'][0]['stat'] == '3P%'


def test_get_regression_passes_players_df_to_service(mock_services):
    svc, provider = mock_services
    client = TestClient(app)
    client.get('/api/trends/regression')

    provider.get_players_df.assert_awaited_once()
    svc.get_shooting_regression.assert_awaited_once()
    called_df = svc.get_shooting_regression.call_args.args[0]
    assert called_df.equals(_MOCK_PLAYERS)


def test_get_minutes_returns_response(mock_services):
    client = TestClient(app)
    resp = client.get('/api/trends/minutes')

    assert resp.status_code == 200
    data = resp.json()
    assert len(data['items']) == 1
    item = data['items'][0]
    assert item['player_name'] == 'Ayo Dosunmu'
    assert item['delta_mpg'] == pytest.approx(7.7)


def test_get_minutes_passes_players_df_to_service(mock_services):
    svc, provider = mock_services
    client = TestClient(app)
    client.get('/api/trends/minutes')

    svc.get_minutes_movers.assert_awaited_once()
    called_df = svc.get_minutes_movers.call_args.args[0]
    assert called_df.equals(_MOCK_PLAYERS)


def test_get_usage_returns_response(mock_services):
    client = TestClient(app)
    resp = client.get('/api/trends/usage')

    assert resp.status_code == 200
    data = resp.json()
    assert len(data['items']) == 1
    item = data['items'][0]
    assert item['player_name'] == 'Ayo Dosunmu'
    assert item['role_badge'] == 'Role ↑'


def test_get_usage_passes_players_df_to_service(mock_services):
    svc, provider = mock_services
    client = TestClient(app)
    client.get('/api/trends/usage')

    svc.get_usage_role.assert_awaited_once()
    called_df = svc.get_usage_role.call_args.args[0]
    assert called_df.equals(_MOCK_PLAYERS)


def test_get_regression_passes_baseline_seasons(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    client.get('/api/trends/regression?baseline_seasons=1')

    assert svc.get_shooting_regression.call_args.args[2] == 1


def test_get_regression_defaults_to_two_baseline_seasons(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    client.get('/api/trends/regression')

    assert svc.get_shooting_regression.call_args.args[2] == 2


def test_get_regression_defaults_to_season_mode(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    client.get('/api/trends/regression')

    assert svc.get_shooting_regression.call_args.args[3] == 'season'


def test_get_regression_passes_form_mode(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    client.get('/api/trends/regression?mode=form')

    assert svc.get_shooting_regression.call_args.args[3] == 'form'


def test_get_regression_rejects_unknown_mode(mock_services):
    client = TestClient(app)
    assert client.get('/api/trends/regression?mode=vibes').status_code == 422


def test_get_game_log_returns_response(mock_services):
    client = TestClient(app)
    resp = client.get('/api/trends/player/1630245/gamelog')

    assert resp.status_code == 200
    data = resp.json()
    assert data['player_name'] == 'Ayo Dosunmu'
    assert len(data['games']) == 2
    assert data['games'][0]['usg'] == pytest.approx(22.5)
    assert data['baseline_pct']['3P%'] == pytest.approx(38.0)


def test_get_game_log_passes_params_to_service(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    client.get('/api/trends/player/1630245/gamelog?window_days=30&baseline_seasons=1')

    svc.get_player_game_log.assert_awaited_once_with(1630245, 30, 1, 'season')


def test_get_game_log_404_when_no_rows(mock_services):
    svc, _ = mock_services
    svc.get_player_game_log = AsyncMock(return_value=None)
    client = TestClient(app)
    resp = client.get('/api/trends/player/999/gamelog')

    assert resp.status_code == 404


@pytest.mark.parametrize('endpoint', [
    '/api/trends/regression',
    '/api/trends/minutes',
    '/api/trends/usage',
    '/api/trends/player/1630245/gamelog',
])
@pytest.mark.parametrize('window_days', [0, 4, 61, 500])
def test_out_of_range_window_days_returns_422(mock_services, endpoint, window_days):
    client = TestClient(app)
    resp = client.get(f'{endpoint}?window_days={window_days}')

    assert resp.status_code == 422


def test_in_range_off_preset_window_days_is_honoured(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    resp = client.get('/api/trends/minutes?window_days=21')

    assert resp.status_code == 200
    svc.get_minutes_movers.assert_awaited_once()
    assert svc.get_minutes_movers.call_args.args[1] == 21


class TestGlobalExceptionHandlers:
    """trends routes don't catch DataSourceError/ResourceNotFoundError
    themselves, so they're a good probe for main.py's app-wide handlers that
    map these to 503/404 instead of a generic 500."""

    def test_data_source_error_surfaces_as_503(self, mock_services):
        _, provider = mock_services
        provider.get_players_df = AsyncMock(side_effect=DataSourceError("ESPN unavailable"))
        client = TestClient(app)

        resp = client.get('/api/trends/regression')

        assert resp.status_code == 503
        assert resp.json()['detail'] == "ESPN unavailable"

    def test_resource_not_found_error_surfaces_as_404(self, mock_services):
        _, provider = mock_services
        provider.get_players_df = AsyncMock(side_effect=ResourceNotFoundError("No players found"))
        client = TestClient(app)

        resp = client.get('/api/trends/regression')

        assert resp.status_code == 404
        assert resp.json()['detail'] == "No players found"


def test_get_categories_passes_league_categories(mock_services):
    svc, _ = mock_services
    client = TestClient(app)
    resp = client.get('/api/trends/categories?window_days=7')

    assert resp.status_code == 200
    assert resp.json()['min_delta'] == {'PTS': 3.0}
    args = svc.get_category_movers.call_args.args
    assert args[0].equals(_MOCK_PLAYERS)
    assert args[1:] == (7, ['FG%', '3PM', 'REB', 'PTS', 'TO'], ['TO'])


def _breakdown(time_period='season'):
    from app.models.trend_models import ShootingBreakdownResponse
    return ShootingBreakdownResponse(
        player_id=1, player_name='Sample Wing', season='2026-27', as_of='2026-12-07', games=6,
        normal_range_sigma=1.5, stats=[], time_period=time_period,
        period_start='2026-11-23', period_end='2026-12-07',
    )


def test_shooting_breakdown_passes_the_time_frame(mock_services):
    from datetime import date
    from app.models.player import StatTimePeriod
    svc, _ = mock_services
    svc.get_shooting_breakdown = AsyncMock(return_value=_breakdown('last_15'))
    client = TestClient(app)

    resp = client.get('/api/trends/player/1/shooting-breakdown?time_period=last_15')
    assert resp.status_code == 200 and resp.json()['time_period'] == 'last_15'
    svc.get_shooting_breakdown.assert_awaited_with(1, StatTimePeriod.LAST_15, None, None)

    # no time frame: the whole season, as before
    client.get('/api/trends/player/1/shooting-breakdown')
    svc.get_shooting_breakdown.assert_awaited_with(1, StatTimePeriod.SEASON, None, None)

    resp = client.get('/api/trends/player/1/shooting-breakdown?time_period=custom&start=2026-11-01&end=2026-11-20')
    assert resp.status_code == 200
    svc.get_shooting_breakdown.assert_awaited_with(1, StatTimePeriod.CUSTOM, date(2026, 11, 1), date(2026, 11, 20))


def test_shooting_breakdown_rejects_bad_time_frames(mock_services):
    svc, _ = mock_services
    svc.get_shooting_breakdown = AsyncMock(return_value=_breakdown())
    client = TestClient(app)
    assert client.get('/api/trends/player/1/shooting-breakdown?time_period=custom').status_code == 422
    assert client.get('/api/trends/player/1/shooting-breakdown?time_period=custom&start=2026-11-20&end=2026-11-01').status_code == 422
    assert client.get('/api/trends/player/1/shooting-breakdown?time_period=last_99').status_code == 422
    svc.get_shooting_breakdown.assert_not_awaited()


def test_shooting_breakdown_404_without_games_this_season(mock_services):
    svc, _ = mock_services
    svc.get_shooting_breakdown = AsyncMock(return_value=None)
    assert TestClient(app).get('/api/trends/player/1/shooting-breakdown').status_code == 404
