from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services.depth_chart_service import DepthChartFetchError, DepthChartService


@pytest.fixture(autouse=True)
def reset_depth_chart_service_singleton():
    DepthChartService._instance = None
    DepthChartService._initialized = False
    yield
    DepthChartService._instance = None
    DepthChartService._initialized = False


@pytest.fixture(autouse=True)
def espn_players(monkeypatch):
    """The ESPN players frame injury statuses fall back to; empty unless a test fills it."""
    import polars as pl
    from app.services.data_provider import DataProvider

    frame = {"df": pl.DataFrame({"Name": [], "Pro Team": [], "injury_status": []}, schema={"Name": pl.Utf8, "Pro Team": pl.Utf8, "injury_status": pl.Utf8})}
    monkeypatch.setattr(DataProvider(), "get_players_df", AsyncMock(side_effect=lambda **_: frame["df"]))
    return frame


def _depthchart_json():
    return {
        "team": {
            "id": "13",
            "displayName": "Lakers",
            "abbreviation": "LAL",
            "logo": "https://example.com/logo.png",
            "recordSummary": "10-5",
        },
        "depthchart": [
            {
                "positions": {
                    "pg": {
                        "position": {"abbreviation": "PG", "displayName": "Point Guard"},
                        "athletes": [
                            {
                                "id": "900",
                                "displayName": "Test Player",
                                "shortName": "T. Player",
                            }
                        ],
                    }
                }
            }
        ],
    }


@patch("app.services.injury_service.get_db_service")
def test_list_nba_teams(mock_get_db, test_client):
    response = test_client.get("/api/nba-teams/")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) > 0
    assert "team_id" in data[0]
    assert "abbreviation" in data[0]
    assert "team_name" in data[0]


@patch("app.services.injury_service.get_db_service")
@patch("app.routes.nba_teams._depth_chart_service.get_depth_chart_raw")
def test_depthchart_success(mock_get_raw, mock_get_db, test_client):
    mock_get_raw.return_value = _depthchart_json()

    mock_db = MagicMock()
    mock_db.load_all_injury_statuses = AsyncMock(return_value=[])
    mock_get_db.return_value = mock_db

    response = test_client.get("/api/nba-teams/13/depthchart")
    assert response.status_code == 200
    body = response.json()
    assert body["team_id"] == "13"
    assert body["team_name"] == "Lakers"
    assert len(body["positions"]) == 1
    assert body["positions"][0]["abbreviation"] == "PG"
    assert body["positions"][0]["players"][0]["display_name"] == "Test Player"


@patch("app.services.injury_service.get_db_service")
@patch("app.routes.nba_teams._depth_chart_service.get_depth_chart_raw")
def test_depthchart_espn_404(mock_get_raw, mock_get_db, test_client):
    mock_get_raw.side_effect = DepthChartFetchError(99, is_network_error=False)
    mock_get_db.return_value = MagicMock(load_all_injury_statuses=AsyncMock(return_value=[]))

    response = test_client.get("/api/nba-teams/99/depthchart")
    assert response.status_code == 404


@patch("app.services.injury_service.get_db_service")
@patch("app.routes.nba_teams._depth_chart_service.get_depth_chart_raw")
def test_depthchart_timeout_502(mock_get_raw, mock_get_db, test_client):
    mock_get_raw.side_effect = DepthChartFetchError(13, is_network_error=True)
    mock_get_db.return_value = MagicMock(load_all_injury_statuses=AsyncMock(return_value=[]))

    response = test_client.get("/api/nba-teams/13/depthchart")
    assert response.status_code == 502


@patch("app.routes.nba_teams.get_team_results", new_callable=AsyncMock)
def test_results_returns_finished_games(mock_results, test_client):
    mock_results.return_value = [{
        "game_id": "401910007", "date": "2026-11-18", "is_home": True, "opponent_id": 29,
        "opponent_abbreviation": "MEM", "team_score": 121, "opponent_score": 124, "won": False,
    }]
    response = test_client.get("/api/nba-teams/5/results")
    assert response.status_code == 200
    assert response.json()[0]["opponent_abbreviation"] == "MEM"
    mock_results.assert_awaited_once_with(5)


def test_results_404_for_an_unknown_team(test_client):
    assert test_client.get("/api/nba-teams/99/results").status_code == 404


@patch("app.routes.nba_teams.get_team_b2b_rest", new_callable=AsyncMock)
def test_b2b_rest_success(mock_b2b, test_client):
    mock_b2b.return_value = {
        "team_id": 13,
        "season": "2026-27",
        "team_b2b_count": 5,
        "players": [{
            "player_id": "900",
            "player_name": "Test Player",
            "sat_once": 2,
            "participated": 3,
        }],
    }
    response = test_client.get("/api/nba-teams/13/b2b-rest")
    assert response.status_code == 200
    body = response.json()
    assert body["team_b2b_count"] == 5
    assert body["players"][0]["sat_once"] == 2
    mock_b2b.assert_awaited_once_with(13)


def test_b2b_rest_404_for_unknown_team(test_client):
    assert test_client.get("/api/nba-teams/99/b2b-rest").status_code == 404


@patch("app.routes.nba_teams.get_team_results", new_callable=AsyncMock)
def test_results_503_when_espn_is_down(mock_results, test_client):
    from model_stats_inference.espn.client import EspnUnavailableError
    mock_results.side_effect = EspnUnavailableError("down")
    assert test_client.get("/api/nba-teams/5/results").status_code == 503


@patch("app.services.injury_service.get_db_service")
@patch("app.routes.nba_teams._depth_chart_service.get_depth_chart_raw")
def test_depthchart_injury_follows_the_shared_rule(mock_get_raw, mock_get_db, test_client, espn_players, monkeypatch):
    """Same rule as every other page: the NBA report when his team submitted it
    for today, otherwise ESPN's status marked as such."""
    from datetime import date
    import polars as pl
    from app.models.injury_models import InjuryRecord
    from app.services import injury_service

    mock_get_raw.return_value = _depthchart_json()
    mock_get_db.return_value = MagicMock(load_all_injury_statuses=AsyncMock(return_value=[]))
    monkeypatch.setattr(injury_service, "today_et", lambda: date(2026, 12, 11))
    espn_players["df"] = pl.DataFrame({"Name": ["Test Player"], "Pro Team": ["LAL"], "injury_status": ["OUT"]})

    # No report covers the Lakers today: ESPN's Out.
    player = test_client.get("/api/nba-teams/13/depthchart").json()["positions"][0]["players"][0]
    assert player["injury"] == {"status": "Out", "source": "espn"}

    # The Lakers submitted and list him Questionable: the report wins.
    injury_service._reports_by_date["2026-12-11"] = injury_service.DateReport(
        report_time=None, teams_playing={"Los Angeles Lakers"}, submitted={"Los Angeles Lakers"},
        records={"testplayer": InjuryRecord(game="LAL@BOS", team="Los Angeles Lakers", player="Test Player",
                                             status="Questionable", injury="", last_update="", game_date="2026-12-11")},
    )
    player = test_client.get("/api/nba-teams/13/depthchart").json()["positions"][0]["players"][0]
    assert player["injury"] == {"status": "Questionable", "source": "report"}

    # Submitted without him: healthy, ESPN is not consulted.
    injury_service._reports_by_date["2026-12-11"].records = {}
    player = test_client.get("/api/nba-teams/13/depthchart").json()["positions"][0]["players"][0]
    assert player["injury"] is None
