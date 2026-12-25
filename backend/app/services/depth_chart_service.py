import asyncio
import logging
import time

import httpx
import polars as pl

from app.services import freshness
from app.utils.constants import PRO_TEAM_MAP
from app.utils.name_matching import normalize_player_name
from app.utils.single_flight import serve_saved
from app.utils.ssl_context import shared_ssl_context
from model_stats_inference.espn import site_host

logger = logging.getLogger(__name__)

_ABBREV_TO_TEAM_ID = {v: k for k, v in PRO_TEAM_MAP.items() if k != 0}
_DEPTHCHART_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/{team_id}/depthcharts"
_CONCURRENCY = 30


class DepthChartFetchError(Exception):
    def __init__(self, team_id: int, is_network_error: bool):
        self.team_id = team_id
        self.is_network_error = is_network_error
        super().__init__(f"Depth chart fetch failed for team {team_id}")


def inactive_listing(row: dict, on_depth_chart: bool) -> bool:
    """ESPN's fantasy player universe keeps retired players under their last
    NBA team (Zhou Qi on HOU, Paul Zipser on CHI...), ~200 of them. A player
    no fantasy team owns, with no game this season and not on his team's
    depth chart is one of those: no projection, no game, hidden by every page
    (Projections drops anyone off a depth chart), so not sent at all."""
    if on_depth_chart or row.get('status') == 'ONTEAM':
        return False
    try:
        return float(row.get('GP') or 0) == 0
    except (TypeError, ValueError):
        return False


def without_inactive(players_df: pl.DataFrame, charts: dict[str, set[str]]) -> pl.DataFrame:
    """The players frame without inactive listings, so a player who left the
    league is not taken as a teammate who plays tonight. A team with an empty
    chart (a failed fetch) keeps everyone: it says nothing about who is retired."""
    keep = []
    for row in players_df.to_dicts():
        chart = charts.get(str(row.get('Pro Team', '')))
        keep.append(not (chart and inactive_listing(row, normalize_player_name(str(row.get('Name', ''))) in chart)))
    return players_df.filter(pl.Series(keep, dtype=pl.Boolean))


class DepthChartService:
    """Fetches and caches ESPN depth charts for pro teams. Shared by the
    matchups slate (get_on_depth_chart_names, fail-open per team) and the
    depth-chart page (get_depth_chart_raw, raises so the route can map to an
    HTTP status). Singleton so both callers hit the same 2h cache."""

    _instance = None
    _initialized = False

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self) -> None:
        if not DepthChartService._initialized:
            self._client = httpx.AsyncClient(timeout=15.0, verify=shared_ssl_context())
            self._cache: dict[int, tuple[float, dict]] = {}
            # Running fetches by team: a second request for a team whose chart
            # is already being fetched waits for that one.
            self._inflight: dict[int, asyncio.Future] = {}
            DepthChartService._initialized = True

    async def get_on_depth_chart_names(self, pro_teams: set[str]) -> dict[str, set[str]]:
        semaphore = asyncio.Semaphore(_CONCURRENCY)
        team_ids = {abbrev: _ABBREV_TO_TEAM_ID[abbrev] for abbrev in pro_teams if abbrev in _ABBREV_TO_TEAM_ID}

        async def fetch_one(abbrev: str, team_id: int) -> tuple[str, set[str]]:
            async with semaphore:
                try:
                    data = await self.get_depth_chart_raw(team_id)
                except Exception as e:
                    logger.error(f"Depth chart fetch/parse failed for team {team_id}: {type(e).__name__}: {e}")
                    return abbrev, set()
                return abbrev, self._extract_names(data)

        results = await asyncio.gather(*(fetch_one(abbrev, tid) for abbrev, tid in team_ids.items()))
        return dict(results)

    async def get_depth_chart_raw(self, team_id: int) -> dict:
        cached = self._cache.get(team_id)
        saved = None
        if cached is not None:
            saved = freshness.DEPTH_CHARTS.saved(cached[1], time.monotonic() - cached[0])
        return await serve_saved(self._inflight, team_id, saved, lambda: self._fetch_depth_chart(team_id),
                                 name=f"depth-chart-refresh-{team_id}")

    async def _fetch_depth_chart(self, team_id: int) -> dict:
        try:
            resp = await site_host.get(self._client, _DEPTHCHART_URL.format(team_id=team_id))
        except httpx.HTTPError as e:
            logger.error(f"ESPN depth chart fetch failed for team {team_id}: {type(e).__name__}: {e}")
            raise DepthChartFetchError(team_id, is_network_error=True) from e

        if resp.status_code != 200:
            logger.error(f"Depth chart fetch for team {team_id} returned HTTP {resp.status_code}")
            raise DepthChartFetchError(team_id, is_network_error=False)

        data = resp.json()
        self._cache[team_id] = (time.monotonic(), data)
        return data

    @staticmethod
    def _extract_names(data: dict) -> set[str]:
        depthcharts = data.get("depthchart", [])
        if not depthcharts:
            return set()

        names: set[str] = set()
        for pos_val in depthcharts[0].get("positions", {}).values():
            for athlete in pos_val.get("athletes", []):
                display_name = athlete.get("displayName", "")
                if display_name:
                    names.add(normalize_player_name(display_name))
        return names
