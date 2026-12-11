import httpx
import pytest

from . import site_host

SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"


def _espn(refuse_primary: bool = True, mirror_status: int = 200, primary_status: int = 403):
    """A fake ESPN that records every URL asked and answers by host."""
    asked: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        if request.url.host == site_host.PRIMARY_HOST:
            return httpx.Response(primary_status if refuse_primary else 200, json={"host": "primary"})
        return httpx.Response(mirror_status, json={"host": "mirror"})

    return httpx.MockTransport(handler), asked


@pytest.mark.asyncio
async def test_an_answered_request_stays_on_the_first_host():
    transport, asked = _espn(refuse_primary=False)
    async with httpx.AsyncClient(transport=transport) as client:
        response = await site_host.get(client, SCOREBOARD, params={"dates": "20261210"})
    assert response.json() == {"host": "primary"}
    assert asked == [f"{SCOREBOARD}?dates=20261210"]
    assert not site_host.mirror_active()


@pytest.mark.asyncio
async def test_a_403_is_asked_again_on_the_mirror_with_the_same_path_and_params():
    transport, asked = _espn()
    async with httpx.AsyncClient(transport=transport) as client:
        response = await site_host.get(client, SCOREBOARD, params={"dates": "20261210", "limit": "100"})
    assert response.status_code == 200
    assert response.json() == {"host": "mirror"}
    assert asked == [
        f"{SCOREBOARD}?dates=20261210&limit=100",
        "https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261210&limit=100",
    ]
    assert site_host.mirror_active()


@pytest.mark.asyncio
async def test_after_a_403_requests_go_straight_to_the_mirror_until_the_hold_ends(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(site_host.time, "monotonic", lambda: now[0])
    transport, asked = _espn()
    async with httpx.AsyncClient(transport=transport) as client:
        await site_host.get(client, SCOREBOARD)
        asked.clear()

        await site_host.get(client, f"{SCOREBOARD}?dates=20261211")
        assert asked == ["https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261211"]

        asked.clear()
        now[0] += site_host.MIRROR_HOLD_S + 1
        await site_host.get(client, SCOREBOARD)
        assert [httpx.URL(url).host for url in asked] == [site_host.PRIMARY_HOST, site_host.MIRROR_HOST]


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [404, 429, 500, 503])
async def test_other_errors_stay_with_the_caller(status):
    transport, asked = _espn(primary_status=status)
    async with httpx.AsyncClient(transport=transport) as client:
        response = await site_host.get(client, SCOREBOARD)
    assert response.status_code == status
    assert len(asked) == 1
    assert not site_host.mirror_active()


@pytest.mark.asyncio
async def test_a_403_from_the_mirror_too_reaches_the_caller():
    transport, asked = _espn(mirror_status=403)
    async with httpx.AsyncClient(transport=transport) as client:
        response = await site_host.get(client, SCOREBOARD)
    assert response.status_code == 403
    assert len(asked) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [
    "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/1966/stats",
    "https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/2027",
])
async def test_other_hosts_are_left_alone_even_on_a_403(url):
    asked: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return httpx.Response(403)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        response = await site_host.get(client, url)
    assert response.status_code == 403
    assert asked == [url]
    assert not site_host.mirror_active()


def test_the_blocking_client_falls_back_the_same_way():
    transport, asked = _espn()
    with httpx.Client(transport=transport) as client:
        response = site_host.get_sync(client, SCOREBOARD, params={"event": "401"})
        assert response.json() == {"host": "mirror"}
        assert [httpx.URL(url).host for url in asked] == [site_host.PRIMARY_HOST, site_host.MIRROR_HOST]
        asked.clear()
        site_host.get_sync(client, SCOREBOARD)
    assert [httpx.URL(url).host for url in asked] == [site_host.MIRROR_HOST]
