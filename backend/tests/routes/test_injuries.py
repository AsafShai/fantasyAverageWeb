from unittest.mock import patch

from app.models.injury_models import InjuryNotification, InjuryRecord


def _sample_record(key_suffix: str = "1") -> InjuryRecord:
    return InjuryRecord(
        game=f"g{key_suffix}",
        team=f"t{key_suffix}",
        player=f"p{key_suffix}",
        status="Out",
        injury="knee",
        last_update="2025-01-01T00:00:00Z",
    )


@patch("app.routes.injuries.injury_service.injury_store", {"a": _sample_record()})
def test_get_injuries_returns_records(test_client):
    response = test_client.get("/api/injuries/")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["player"] == "p1"


@patch("app.routes.injuries.injury_service.injury_store", {})
def test_get_injuries_empty_store(test_client):
    response = test_client.get("/api/injuries/")
    assert response.status_code == 200
    assert response.json() == []


@patch(
    "app.routes.injuries.injury_service.notification_history",
    [
        InjuryNotification(
            type="added",
            player="X",
            team="Y",
            new_status="Out",
            timestamp="2025-01-01T00:00:00Z",
        )
    ],
)
def test_get_notifications(test_client):
    response = test_client.get("/api/injuries/notifications")
    assert response.status_code == 200
    assert response.json()[0]["player"] == "X"


@patch("app.routes.injuries.injury_service.notification_history", [])
def test_get_notifications_empty(test_client):
    response = test_client.get("/api/injuries/notifications")
    assert response.status_code == 200
    assert response.json() == []


@patch("app.routes.injuries.injury_service.last_report_time", "2025-02-02T12:00:00Z")
def test_get_status(test_client):
    response = test_client.get("/api/injuries/status")
    assert response.status_code == 200
    body = response.json()
    assert body["last_report_time"] == "2025-02-02T12:00:00Z"
    assert body["version"]


def test_injury_status_version_moves_only_with_the_report():
    from app.models.injury_models import InjuryRecord
    from app.services import injury_service

    def record(status):
        return InjuryRecord(game="GSW@TOR", team="Golden State Warriors", player="Stephen Curry",
                            status=status, injury="Elbow", last_update="2026-12-17T23:45:08+00:00")

    with patch.object(injury_service, "injury_store", {"a": record("Questionable")}):
        first = injury_service.report_version()
        with patch.object(injury_service, "last_report_time", "2026-12-18T00:00:00Z"):
            assert injury_service.report_version() == first
    with patch.object(injury_service, "injury_store", {"a": record("Out")}):
        assert injury_service.report_version() != first


def test_badges_merge_report_and_espn(test_client, monkeypatch):
    from datetime import date
    from unittest.mock import AsyncMock
    import polars as pl
    from app.services.data_provider import DataProvider
    from app.services import injury_service

    monkeypatch.setattr(injury_service, "today_et", lambda: date(2026, 12, 11))
    injury_service._reports_by_date["2026-12-11"] = injury_service.DateReport(
        report_time="2026-12-11T19:15+00:00",
        teams_playing={"New York Knicks", "Boston Celtics"},
        submitted={"New York Knicks", "Boston Celtics"},
        records={
            "jalenbrunson": InjuryRecord(
                game="07:30 (ET) BOS@NYK", team="New York Knicks", player="Jalen Brunson",
                status="Questionable", injury="Ankle", last_update="", game_date="2026-12-11",
            ),
            "derrickwhite": InjuryRecord(
                game="07:30 (ET) BOS@NYK", team="Boston Celtics", player="Derrick White",
                status="Available", injury="Knee", last_update="", game_date="2026-12-11",
            ),
        },
    )
    df = pl.DataFrame({
        "Name": ["Jalen Brunson", "Kawhi Leonard", "Jayson Tatum", "Derrick White"],
        "Pro Team": ["NYK", "TOR", "BOS", "BOS"],
        "injury_status": ["OUT", "OUT", "DAY_TO_DAY", "OUT"],
    })
    monkeypatch.setattr(DataProvider(), "get_players_df", AsyncMock(return_value=df))

    data = test_client.get("/api/injuries/badges").json()
    assert data["date"] == "2026-12-11"
    by_player = {b["player"]: b for b in data["badges"]}
    assert by_player["Jalen Brunson"]["source"] == "report"
    assert by_player["Jalen Brunson"]["status"] == "Questionable"
    assert by_player["Kawhi Leonard"]["source"] == "espn"
    assert by_player["Kawhi Leonard"]["reason"] == "no_game"
    assert "Jayson Tatum" not in by_player  # Boston submitted, he is not listed
    assert "Derrick White" not in by_player  # Existing callers keep Available hidden.

    response = test_client.get("/api/injuries/badges?include_available=true")
    assert response.status_code == 200
    listed = {b["player"]: b for b in response.json()["badges"]}
    available = listed.pop("Derrick White")
    assert (available["status"], available["source"], available["injury"]) == ("Available", "report", "Knee")
    assert listed == by_player

    assert test_client.get("/api/injuries/badges?date=2026-12-10&include_available=true").json()["badges"] == []
    assert test_client.get("/api/injuries/badges?date=bad").status_code == 400


def test_badges_keep_report_when_espn_fails(test_client, monkeypatch):
    from datetime import date
    from unittest.mock import AsyncMock
    from app.services.data_provider import DataProvider
    from app.services import injury_service

    monkeypatch.setattr(injury_service, "today_et", lambda: date(2026, 12, 11))
    injury_service._reports_by_date["2026-12-11"] = injury_service.DateReport(
        report_time=None, teams_playing={"Boston Celtics"}, submitted={"Boston Celtics"},
        records={"x": InjuryRecord(game="BOS@NYK", team="Boston Celtics", player="X",
                                   status="Out", injury="", last_update="", game_date="2026-12-11")},
    )
    monkeypatch.setattr(DataProvider(), "get_players_df", AsyncMock(side_effect=RuntimeError("espn down")))
    data = test_client.get("/api/injuries/badges").json()
    assert [b["player"] for b in data["badges"]] == ["X"]
