from unittest.mock import AsyncMock, patch

import pytest

from app.exceptions import DataSourceError
from app.main import limiter

URL = "/api/minigames/hangman/leaderboard"
SCORE = {"displayName": "Dana", "bestStreak": 4, "hintsUsed": 0}


@pytest.fixture(autouse=True)
def _fresh_limits():
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def submit():
    with patch("app.routes.minigames.lb.submit_score", new_callable=AsyncMock, return_value=[]) as mock:
        yield mock


@pytest.mark.parametrize("change", [{"bestStreak": 1001}, {"bestStreak": 0}, {"bestStreak": 2**40},
                                    {"hintsUsed": -1}, {"hintsUsed": 100_001}])
def test_impossible_scores_are_refused(test_client, submit, change):
    assert test_client.post(URL, json={**SCORE, **change}).status_code == 422
    submit.assert_not_awaited()


def test_highest_allowed_score_is_accepted(test_client, submit):
    assert test_client.post(URL, json={**SCORE, "bestStreak": 1000}).status_code == 200


def test_submits_are_limited_per_minute_but_reading_is_not(test_client, submit):
    assert [test_client.post(URL, json=SCORE).status_code for _ in range(11)] == [200] * 10 + [429]
    with patch("app.routes.minigames.lb.get_top5", new_callable=AsyncMock, return_value=[]):
        assert {test_client.get(URL).status_code for _ in range(30)} == {200}


def test_database_down_is_a_503_with_a_message_for_the_player(test_client, submit):
    submit.side_effect = DataSourceError("Please try again")
    response = test_client.post(URL, json=SCORE)
    assert (response.status_code, response.json()) == (503, {"detail": "Please try again"})
    with patch("app.routes.minigames.lb.get_top5", new_callable=AsyncMock, side_effect=DataSourceError("down")):
        assert test_client.get(URL).status_code == 503


def test_adp_refresh_limit_is_shared_by_all_callers(test_client):
    with patch("app.routes.adp.refresh_adp_sources", new_callable=AsyncMock, return_value=[]) as refresh:
        codes = [test_client.post("/api/adp/refresh", headers={"X-Forwarded-For": f"203.0.113.{i}"}).status_code
                 for i in range(7)]
    assert codes == [200] * 6 + [429]
    assert refresh.await_count == 6
