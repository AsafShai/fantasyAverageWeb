import logging

from fastapi import APIRouter, HTTPException

from app.models.nba_team_models import (
    DepthChartPlayer,
    DepthChartPosition,
    InjuryInfo,
    NbaTeamInfo,
    TeamB2bRestResponse,
    TeamDepthChart,
    TeamGameResult,
)
from app.services import injury_service
from app.services.b2b_rest_service import get_team_b2b_rest
from app.services.team_results_service import UnknownTeam, get_team_results
from app.services.depth_chart_service import DepthChartFetchError, DepthChartService
from app.utils.constants import PRO_TEAM_MAP, NBA_TEAM_NAMES
from app.utils.name_matching import normalize_player_name
from model_stats_inference.espn.client import EspnUnavailableError

router = APIRouter()
logger = logging.getLogger(__name__)

_depth_chart_service = DepthChartService()


@router.get("/", response_model=list[NbaTeamInfo])
async def list_nba_teams():
    return [NbaTeamInfo(team_id=str(k), abbreviation=v, team_name=NBA_TEAM_NAMES[v]) for k, v in PRO_TEAM_MAP.items() if k != 0]


@router.get("/{team_id}/results", response_model=list[TeamGameResult])
async def get_results(team_id: int):
    """This season's finished games for the team, in date order, with final scores."""
    try:
        return await get_team_results(team_id)
    except UnknownTeam:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
    except EspnUnavailableError as exc:
        raise HTTPException(status_code=503, detail="NBA results are temporarily unavailable") from exc


@router.get("/{team_id}/depthchart", response_model=TeamDepthChart)
async def get_depth_chart(team_id: int):
    try:
        data = await _depth_chart_service.get_depth_chart_raw(team_id)
    except DepthChartFetchError as e:
        if e.is_network_error:
            raise HTTPException(status_code=502, detail="Failed to fetch depth chart from ESPN")
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found on ESPN")

    team_data = data.get("team", {})
    depthcharts = data.get("depthchart", [])

    all_statuses = await injury_service.load_injury_status_rows()
    injury_lookup = {normalize_player_name(row['player']): row['status'] for row in all_statuses}

    positions: list[DepthChartPosition] = []
    if depthcharts:
        pos_map = depthcharts[0].get("positions", {})
        for pos_key, pos_val in pos_map.items():
            pos_info = pos_val.get("position", {})
            athletes = pos_val.get("athletes", [])

            players: list[DepthChartPlayer] = []
            seen_ids: set[str] = set()
            for athlete in athletes:
                athlete_id = athlete.get("id", "")
                if athlete_id in seen_ids:
                    continue
                seen_ids.add(athlete_id)

                display_name = athlete.get("displayName", "")
                normalized = normalize_player_name(display_name)
                injury_status = injury_lookup.get(normalized)

                players.append(DepthChartPlayer(
                    id=athlete_id,
                    display_name=display_name,
                    short_name=athlete.get("shortName", ""),
                    injury=InjuryInfo(status=injury_status) if injury_status else None,
                ))

            positions.append(DepthChartPosition(
                abbreviation=pos_info.get("abbreviation", pos_key.upper()),
                display_name=pos_info.get("displayName", pos_key.upper()),
                players=players,
            ))

    return TeamDepthChart(
        team_id=str(team_data.get("id", team_id)),
        team_name=team_data.get("displayName", ""),
        team_abbreviation=team_data.get("abbreviation", ""),
        team_logo=team_data.get("logo", ""),
        record=team_data.get("recordSummary", ""),
        positions=positions,
    )


@router.get("/{team_id}/b2b-rest", response_model=TeamB2bRestResponse)
async def get_b2b_rest(team_id: int):
    """Depth-chart players who sat one leg of completed team B2B sets this season."""
    try:
        return await get_team_b2b_rest(team_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
