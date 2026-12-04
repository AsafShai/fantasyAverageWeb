"""Temporary reachability probe for the shot-quality data sources
(plans/shot_quality_regression_plan.md). Delete once the sources are decided.

GET /health?probe=shot_sources fetches each candidate once, the way a nightly
sync would, and reports what came back: status, size, row count, timing. It
answers "can Render reach this host?" before anything is built on it.

- pbpstats: PBP Stats player totals for one team (zones, ShotQualityAvg).
- nba_ptshots: stats.nba.com shots dashboard for one player (closest
  defender, catch-and-shoot vs pull-up).
- nba_shotquality: stats.nba.com shotqualityleaders, the JSON behind NBA.com
  "Inside the Game: Shot Difficulty" (contest-aware xFG%).

Nothing is stored. The result is cached for five minutes and only one probe
runs at a time, so repeated hits never send more than three requests.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx

from app.config import settings
from app.utils.ssl_context import shared_ssl_context

CACHE_SECONDS = 300
ATLANTA_NBA_TEAM_ID = 1610612737
SAMPLE_NBA_PLAYER_ID = 1629638  # Nickeil Alexander-Walker, the analysis page's case study

# PBP Stats answers a cold query in 15-50 s (measured Dec 2026); a repeat is ~0.5 s.
PBP_TIMEOUT = httpx.Timeout(75.0, connect=10.0)
# stats.nba.com holds datacenter connections open and then drops them.
NBA_TIMEOUT = httpx.Timeout(30.0, connect=10.0)

PBP_HEADERS = {"User-Agent": "fantasy-league-dashboard/1.0 (nightly sync probe)", "Accept": "application/json"}
NBA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Referer": "https://www.nba.com/",
    "Origin": "https://www.nba.com",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

_cache: dict[str, Any] = {"at": 0.0, "result": None}
_lock = asyncio.Lock()


def nba_season_string(season_id: int) -> str:
    """ESPN's season id (the year it ends) -> "2026-27"."""
    return f"{season_id - 1}-{str(season_id)[-2:]}"


def _targets(season: str) -> dict[str, tuple[str, dict, dict, httpx.Timeout]]:
    return {
        "pbpstats": (
            "https://api.pbpstats.com/get-totals/nba",
            {"Season": season, "SeasonType": "Regular Season", "Type": "Player", "TeamId": ATLANTA_NBA_TEAM_ID},
            PBP_HEADERS,
            PBP_TIMEOUT,
        ),
        "nba_ptshots": (
            "https://stats.nba.com/stats/playerdashptshots",
            {
                "PlayerID": SAMPLE_NBA_PLAYER_ID, "Season": season, "SeasonType": "Regular Season", "LeagueID": "00",
                "PerMode": "Totals", "TeamID": 0, "LastNGames": 0, "Month": 0, "OpponentTeamID": 0, "Period": 0,
                "DateFrom": "", "DateTo": "", "GameSegment": "", "Location": "", "Outcome": "",
                "SeasonSegment": "", "VsConference": "", "VsDivision": "",
            },
            NBA_HEADERS,
            NBA_TIMEOUT,
        ),
        "nba_shotquality": (
            "https://stats.nba.com/stats/shotqualityleaders",
            {"LeagueID": "00", "Season": season, "SeasonType": "Regular Season", "TeamID": 0},
            NBA_HEADERS,
            NBA_TIMEOUT,
        ),
    }


def _summarize(name: str, payload: Any) -> dict[str, Any]:
    """What a sync would need from each body: does it hold the fields we'd store?"""
    if name == "pbpstats":
        rows = payload.get("multi_row_table_data") or []
        return {"rows": len(rows), "has_shot_quality": bool(rows) and "ShotQualityAvg" in rows[0]}
    if name == "nba_shotquality":
        rows = payload.get("shots") or []
        return {"rows": len(rows), "has_xfg": bool(rows) and "AVGSHOTQUALITY" in rows[0]}
    sets = payload.get("resultSets") or []
    return {"result_sets": [s.get("name") for s in sets]}


async def _probe_one(client: httpx.AsyncClient, name: str, url: str, params: dict, headers: dict,
                     timeout: httpx.Timeout) -> dict[str, Any]:
    started = time.monotonic()
    out: dict[str, Any] = {"url": url}
    try:
        response = await client.get(url, params=params, headers=headers, timeout=timeout)
        out["status_code"] = response.status_code
        out["bytes"] = len(response.content)
        out["server"] = response.headers.get("server")
        if response.status_code == 200:
            out.update(_summarize(name, response.json()))
            out["ok"] = bool(out.get("rows") or out.get("result_sets"))
        else:
            out["ok"] = False
            out["body_head"] = response.text[:200]
    except Exception as e:  # noqa: BLE001 - the probe reports any failure instead of raising
        out["ok"] = False
        out["error"] = f"{type(e).__name__}: {e}"[:300]
    out["elapsed_ms"] = int((time.monotonic() - started) * 1000)
    return out


async def probe() -> dict[str, Any]:
    """All three sources, concurrently. Never raises."""
    async with _lock:
        if _cache["result"] is not None and time.monotonic() - _cache["at"] < CACHE_SECONDS:
            return {**_cache["result"], "cached": True}
        season = nba_season_string(settings.season_id)
        async with httpx.AsyncClient(verify=shared_ssl_context(), follow_redirects=True) as client:
            targets = _targets(season)
            results = await asyncio.gather(*(
                _probe_one(client, name, *spec) for name, spec in targets.items()
            ))
        result = {"season": season, "sources": dict(zip(targets, results)), "cached": False}
        _cache.update(at=time.monotonic(), result=result)
        return result
