"""A saved result that is being refreshed must not stay in the browser: the next
reload has to get the new data. Goes through the real app and its middleware."""
import time

import pytest

from app.utils import background_tasks
from app.utils.http_cache import HttpCacheMiddleware
from app.utils.single_flight import Saved, serve_saved


class Source:
    def __init__(self):
        self.value, self.age_s, self.inflight = "old", 0, {}

    async def get(self):
        async def refresh():
            self.value, self.age_s = "new", 0
            return self.value
        return await serve_saved(self.inflight, "k", Saved(self.value, self.age_s, 30, 60), refresh, "test")


@pytest.fixture
def source(monkeypatch):
    return Source()


def settle():
    deadline = time.monotonic() + 2
    while background_tasks._tasks and time.monotonic() < deadline:
        time.sleep(0.01)


@pytest.fixture(params=["/api/league/activity", "/api/rankings", "/api/injuries/badges"])
def client(request, source):
    """One path with a browser lifetime, one that always revalidates, one without rules."""
    from fastapi import FastAPI
    from fastapi.middleware.gzip import GZipMiddleware
    from fastapi.testclient import TestClient

    app = FastAPI()

    @app.get(request.param)
    async def answer():
        return {"value": await source.get()}

    app.add_middleware(HttpCacheMiddleware)
    app.add_middleware(GZipMiddleware, minimum_size=1)
    with TestClient(app) as c:
        c.path = request.param
        yield c


def test_old_result_is_not_kept_and_the_next_request_gets_the_new_data(client, source):
    fresh = client.get(client.path)
    assert fresh.headers.get("cache-control") != "no-store"
    etag = fresh.headers.get("etag", 'W/"none"')

    source.age_s = 40
    old = client.get(client.path, headers={"If-None-Match": etag})   # a reload while the copy is stale
    assert old.status_code == 200 and old.json() == {"value": "old"}
    assert old.headers["cache-control"] == "no-store"
    assert "etag" not in old.headers

    settle()
    new = client.get(client.path, headers={"If-None-Match": etag})
    assert new.status_code == 200 and new.json() == {"value": "new"}
    assert new.headers.get("cache-control") != "no-store"
    if "etag" in new.headers:   # the new version can be revalidated again
        again = client.get(client.path, headers={"If-None-Match": new.headers["etag"]})
        assert again.status_code == 304


def test_the_players_list_page_is_kept_compressed_and_identical(test_client):
    from app.routes import players
    players._pages.clear()
    url = "/api/players/?time_period=season&limit=1200"
    plain = test_client.get(url, headers={"Accept-Encoding": "identity"})
    first = test_client.get(url)
    assert len(players._pages) == 1
    second = test_client.get(url)
    assert plain.json() == first.json() == second.json()
    assert second.headers["content-encoding"] == "gzip"
    assert plain.headers["etag"] == first.headers["etag"] == second.headers["etag"]
    for limit in range(10, 10 + players._MAX_PAGES + 3):
        test_client.get(f"/api/players/?time_period=season&limit={limit}")
    assert len(players._pages) == players._MAX_PAGES
    players._pages.clear()


def test_a_team_page_built_on_a_stale_copy_is_not_cached(test_client, source, monkeypatch):
    from app.routes import teams
    teams.clear_team_detail_cache()
    real = teams.TeamService.get_team_detail

    async def detail(self, *args):
        await source.get()
        return await real(self, *args)

    monkeypatch.setattr(teams.TeamService, "get_team_detail", detail)
    source.age_s = 40
    response = test_client.get("/api/teams/1")
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    assert teams._response_cache == {}
    settle()
    assert test_client.get("/api/teams/1").headers["cache-control"] == "no-cache"
    assert len(teams._response_cache) == 1
    teams.clear_team_detail_cache()
