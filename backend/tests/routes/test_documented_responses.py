"""Routes that send a ready-made payload declare their model for the OpenAPI
schema only (app/utils/openapi_docs.py), so nothing at run time notices a model
that has drifted from the payload. These tests do: each route runs on its real
builder with canned source data, and its JSON has to be exactly what the model
declares, key for key."""
import json
from datetime import date
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import TypeAdapter

from app.main import app
from app.services import box_score_service, box_score_value_service, nba_player_catalog, schedule_service
from app.services import with_without_service
from tests.api_routes import api_routes
from tests.services import test_box_score_service as box_fixtures
from tests.services import test_schedule_service as schedule_fixtures
from tests.services import test_with_without_service as with_without_fixtures

DOCUMENTED = {
    route.path: route.responses[200]["model"]
    for route in api_routes(app)
    if "model" in route.responses.get(200, {})
}
NIGHT = date(2026, 10, 25)


def check(path: str, body: bytes) -> dict:
    """The body fits the route's model with no key missing, extra or of another type."""
    adapter = TypeAdapter(DOCUMENTED[path])
    payload = json.loads(body)
    assert adapter.dump_python(adapter.validate_json(body, strict=True), mode="json", exclude_unset=True) == payload
    return payload


@pytest.fixture
def espn(monkeypatch):
    """ESPN's scoreboard and summary for one finished game."""
    summary = box_fixtures._summary()
    # A final line ESPN rounds to 0 minutes, which carries played_seconds.
    athletes = summary["boxscore"]["players"][0]["statistics"][0]["athletes"]
    next(a for a in athletes if not a.get("didNotPlay"))["stats"][0] = "0"
    competitors = [
        box_fixtures._team("8", "DET", "Detroit Pistons", "Pistons", "home", "112", True),
        box_fixtures._team("16", "MIN", "Minnesota Timberwolves", "Timberwolves", "away", "109"),
    ]
    scoreboard = {"events": [{
        "id": "100", "date": "2026-10-25T23:00Z", "competitions": [{"competitors": competitors}],
        "status": {"type": {"state": "post", "completed": True, "shortDetail": "Final"}},
    }]}

    async def get_json(url, params):
        if "event" in params:
            return summary
        return scoreboard if params["dates"] == NIGHT.strftime("%Y%m%d") else {"events": []}

    box_score_service.clear_box_score_cache()
    box_score_value_service.clear_box_score_value_cache()
    monkeypatch.setattr(box_score_service, "_get_json", get_json)
    monkeypatch.setattr(box_score_service, "_eastern_today", lambda: NIGHT)
    yield
    box_score_service.clear_box_score_cache()
    box_score_value_service.clear_box_score_value_cache()


def test_every_documented_route_is_checked_here():
    assert set(DOCUMENTED) == {
        "/api/minigames/players",
        "/api/nba/games/{game_id}/boxscore",
        "/api/nba/schedule",
        "/api/nba/scoreboard",
        "/api/nba/scoreboard/values",
        "/api/nba/with-without/{team_id}",
    }


def test_scoreboard(espn, test_client):
    path = "/api/nba/scoreboard"
    dated = check(path, test_client.get(f"{path}?date={NIGHT}").content)
    assert len(dated["games"]) == 1 and "next_tip" not in dated
    # With no date the payload also says when the next night starts.
    assert "next_tip" in check(path, test_client.get(path).content)


def test_scoreboard_lines_before_tip(espn, test_client):
    event = {
        "id": "200", "date": "2026-10-25T23:00Z", "status": {"type": {"state": "pre"}},
        "competitions": [{
            "odds": [box_fixtures._book()],
            "competitors": [
                box_fixtures._team("8", "DET", "Detroit Pistons", "Pistons", "home"),
                box_fixtures._team("16", "MIN", "Minnesota Timberwolves", "Timberwolves", "away"),
            ],
        }],
    }
    with patch.object(box_score_service, "_get_json", AsyncMock(return_value={"events": [event]})):
        payload = check("/api/nba/scoreboard", test_client.get(f"/api/nba/scoreboard?date={NIGHT}").content)
    assert payload["games"][0]["odds"]["total"] == 226.5


def test_boxscore(espn, test_client):
    payload = check("/api/nba/games/{game_id}/boxscore", test_client.get("/api/nba/games/100/boxscore").content)
    assert payload["away"]["starters"] and payload["home"]["totals"]


def test_boxscore_plays_and_did_not_play(espn, test_client):
    summary = box_fixtures._summary()
    summary["plays"] = [{
        "id": "1", "text": "Tip", "period": {"number": 1}, "clock": {"displayValue": "12:00"},
        "participants": [{"athlete": {"id": "7"}}],
    }]
    summary["boxscore"]["players"][0]["statistics"][0]["athletes"].append(
        box_fixtures._athlete("99", "Hurt Guy", [], dnp=True, reason="KNEE"))
    with patch.object(box_score_service, "_get_json", AsyncMock(return_value=summary)):
        payload = check("/api/nba/games/{game_id}/boxscore", test_client.get("/api/nba/games/101/boxscore").content)
    assert payload["plays"][0]["athlete_ids"] == ["7"]
    assert any(p["player_id"] == "99" for side in ("away", "home") for p in payload[side]["did_not_play"])


def test_slate_values(espn, test_client):
    box = box_score_service.parse_boxscore(box_fixtures._summary(), "100")
    owned = int(box["away"]["starters"][0]["player_id"])
    with patch.object(box_score_value_service, "fantasy_roster_for", AsyncMock(return_value={owned: {"team_id": 1, "slot": "PG"}})), \
         patch.object(box_score_value_service, "_fantasy_teams", AsyncMock(return_value=({1: "AAA"}, {1: "Alpha"}))), \
         patch.object(box_score_value_service, "_rounded_zero_seconds", lambda box, candidates: {pid: 12.5 for pid in candidates}):
        payload = check("/api/nba/scoreboard/values", test_client.get(f"/api/nba/scoreboard/values?date={NIGHT}").content)
    assert {p["fantasy_team"] for p in payload["players"]} == {"AAA", None}   # an owned player and a free agent
    # played_seconds is only on the lines that rounded to 0.
    assert {"played_seconds" in p for p in payload["players"]} == {True, False}
    assert payload["fantasy_players"]


def test_schedule(test_client, monkeypatch):
    schedule_service.invalidate_schedule_cache()
    games = schedule_service.games_by_team_from_pro_team_schedules(schedule_fixtures._load_pro_team_schedules())
    monkeypatch.setattr(schedule_service, "_fetch_games", AsyncMock(return_value=games))
    payload = check("/api/nba/schedule", test_client.get("/api/nba/schedule").content)
    schedule_service.invalidate_schedule_cache()
    assert len(payload["teams"]) == 30 and any(team["games"] for team in payload["teams"])


def test_minigame_players(test_client, monkeypatch):
    row = dict.fromkeys(("photo_url", "height", "nationality", "age", "jersey_number"))
    row.update(player_id="espn-1", display_name="A", team="Boston Celtics", team_abbr="BOS",
               conference="East", division="Atlantic", position="Guard")
    full = {**row, "photo_url": "p.png", "height": "6' 5\"", "nationality": "USA", "age": 25, "jersey_number": "00"}
    monkeypatch.setattr(nba_player_catalog, "_players_raw", [nba_player_catalog._row_to_raw(r) for r in (row, full)])
    assert len(check("/api/minigames/players", test_client.get("/api/minigames/players").content)["players"]) == 2


def test_with_without_team(test_client):
    line, stint = with_without_fixtures.line, with_without_fixtures.stint
    payload = with_without_fixtures.build(
        [line(1, "g1", name="Out Guy"), line(1, "g2", name="Out Guy", mins=0)],
        [stint(1, "2026-10-01", "2026-10-24", name="Out Guy"), stint(2, "2026-10-01", name="Other")],
        owners={1: {"team_id": 1, "abbrev": "AAA", "name": "Alpha"}},
        outs={with_without_service._key("Out Guy"): {"status": "Out", "note": "Knee"}},
    )
    with patch.object(with_without_service, "team_payload", AsyncMock(return_value=payload)):
        body = check("/api/nba/with-without/{team_id}", test_client.get("/api/nba/with-without/11").content)
    first = body["players"][0]
    assert first["owner"] and first["out_today"]
    # Played, sat, and not on the team.
    assert [type(entry) for entry in first["lines"]] == [list, int, type(None)]
