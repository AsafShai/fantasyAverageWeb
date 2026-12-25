"""POST /api/projections/predict: the slider's re-predicted line is told who is out."""

from unittest.mock import AsyncMock, MagicMock

import polars as pl
from fastapi.testclient import TestClient

from app.main import app

_STATS = dict(pts=20.0, reb=5.0, ast=4.0, three_pm=2.0, stl=1.0, blk=0.5, fgm=7.0, fga=15.0, fg_pct=0.47, ftm=4.0, fta=5.0, ft_pct=0.8)
_PLAYERS = pl.DataFrame([
    {'Name': 'Austin Reaves', 'Pro Team': 'LAL'}, {'Name': 'Luka Doncic', 'Pro Team': 'LAL'},
    {'Name': 'Left The League', 'Pro Team': 'LAL'}, {'Name': 'Jaylen Brown', 'Pro Team': 'BOS'},
])
_BODY = {'player_name': 'Austin Reaves', 'opponent': 'MEM', 'is_home': True, 'minutes': 36}


def _mock(monkeypatch):
    project_one = AsyncMock(return_value={'stats': _STATS})
    monkeypatch.setattr('app.routes.projections._projection_service.project_one', project_one)
    provider = MagicMock()
    provider.saved_players_df.return_value = None
    provider.get_players_df = AsyncMock(return_value=_PLAYERS)
    monkeypatch.setattr('app.routes.projections.get_data_provider', lambda: provider)
    charts = MagicMock()
    charts.get_on_depth_chart_names = AsyncMock(return_value={'LAL': {'austinreaves', 'lukadoncic'}})
    monkeypatch.setattr('app.routes.projections.DepthChartService', lambda: charts)
    return project_one, provider


def test_the_line_is_told_the_team_and_who_is_out(monkeypatch):
    project_one, _ = _mock(monkeypatch)
    res = TestClient(app).post('/api/projections/predict', json={**_BODY, 'team': 'LAL', 'out_teammates': ['Luka Dončić']})
    assert res.status_code == 200 and res.json()['stats']['pts'] == 20.0
    kwargs = project_one.await_args.kwargs
    assert kwargs['team'] == 'LAL' and kwargs['out_names'] == frozenset({'lukadoncic'})
    # His team's roster, without a player the depth chart no longer lists.
    assert kwargs['players_df']['Name'].to_list() == ['Austin Reaves', 'Luka Doncic']


def test_a_team_alone_means_nobody_is_out(monkeypatch):
    project_one, _ = _mock(monkeypatch)
    assert TestClient(app).post('/api/projections/predict', json={**_BODY, 'team': 'LAL'}).status_code == 200
    assert project_one.await_args.kwargs['out_names'] == frozenset()


def test_without_a_team_the_line_is_not_told_who_is_out(monkeypatch):
    project_one, provider = _mock(monkeypatch)
    assert TestClient(app).post('/api/projections/predict', json=_BODY).status_code == 200
    kwargs = project_one.await_args.kwargs
    assert kwargs['players_df'] is None and kwargs['out_names'] is None
    provider.get_players_df.assert_not_awaited()


def test_the_saved_roster_is_used_however_old(monkeypatch):
    # A slider move does not wait for ESPN.
    project_one, provider = _mock(monkeypatch)
    provider.saved_players_df.return_value = _PLAYERS
    provider.get_players_df.side_effect = RuntimeError('ESPN is down')
    res = TestClient(app).post('/api/projections/predict', json={**_BODY, 'team': 'LAL', 'out_teammates': []})
    assert res.status_code == 200 and project_one.await_args.kwargs['out_names'] == frozenset()
    provider.get_players_df.assert_not_awaited()


def test_without_any_roster_there_is_no_line(monkeypatch):
    # Not a line that ignores who is out: the slider keeps the one it shows.
    project_one, provider = _mock(monkeypatch)
    provider.get_players_df.side_effect = RuntimeError('ESPN is down')
    res = TestClient(app).post('/api/projections/predict', json={**_BODY, 'team': 'LAL', 'out_teammates': []})
    assert res.status_code == 503
    project_one.assert_not_awaited()
