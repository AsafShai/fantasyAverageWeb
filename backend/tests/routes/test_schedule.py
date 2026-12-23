from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, patch

from app.models.schedule_models import NextGame
from app.utils.http_cache import CACHE_RULES
from model_stats_inference.espn.client import EspnUnavailableError

GAME = NextGame(
    game_id="401", date=date(2026, 12, 23), start_time=datetime(2026, 12, 24, 3, 30, tzinfo=timezone.utc),
    opponent_abbreviation="LAC", is_home=False,
)


@patch("app.routes.schedule.get_next_games", new_callable=AsyncMock, return_value={"GSW": GAME})
def test_next_games(_mock, test_client):
    response = test_client.get("/api/nba/next-games")
    assert response.status_code == 200
    assert response.json() == {"teams": {"GSW": {
        "game_id": "401", "date": "2026-12-23", "start_time": "2026-12-24T03:30:00Z",
        "opponent_abbreviation": "LAC", "is_home": False,
    }}}
    assert response.headers["cache-control"] == CACHE_RULES["/api/nba/next-games"]


@patch("app.routes.schedule.get_next_games", new_callable=AsyncMock, side_effect=EspnUnavailableError("down"))
def test_next_games_espn_down(_mock, test_client):
    assert test_client.get("/api/nba/next-games").status_code == 503
