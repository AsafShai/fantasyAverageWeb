import logging

from fastapi import APIRouter, HTTPException, Request

from app.exceptions import DataSourceError
from app.minigames import GAME_SLUGS
from app.minigames import leaderboard as lb
from app.minigames.players import build_nba_team_options, find_player_by_id, get_players
from app.services import nba_player_catalog
from app.minigames.who_am_i import compute_who_am_i_feedback
from app.models.minigame_models import (
    MinigameLeaderboardResponse,
    MinigamePlayerBundle,
    NbaTeamOptions,
    QualifyRequest,
    QualifyResponse,
    SubmitLeaderboardRequest,
    WhoAmIGuessRequest,
    WhoAmIGuessRow,
)
from app.utils.openapi_docs import documented
from app.utils.rate_limit import limiter

router = APIRouter()
logger = logging.getLogger(__name__)


def _slug_or_404(game_slug: str) -> str:
    if game_slug not in GAME_SLUGS:
        raise HTTPException(status_code=404, detail=f"Unknown game: {game_slug}")
    return game_slug


@router.get("/players", responses=documented(MinigamePlayerBundle))
async def get_minigame_players():
    return await nba_player_catalog.get_minigame_bundle()


@router.get("/teams", response_model=NbaTeamOptions)
async def get_minigame_teams():
    return {"teams": build_nba_team_options(get_players())}


@router.get("/{game_slug}/leaderboard", response_model=MinigameLeaderboardResponse)
async def get_leaderboard(game_slug: str):
    _slug_or_404(game_slug)
    try:
        rows = await lb.get_top5(game_slug)
        return {"rows": rows}
    except DataSourceError:
        raise
    except Exception as e:
        logger.exception("leaderboard get failed: %s", e)
        raise HTTPException(status_code=500, detail="Failed to load leaderboard")


@router.post("/{game_slug}/leaderboard/qualify", response_model=QualifyResponse)
async def qualify_leaderboard(game_slug: str, body: QualifyRequest):
    _slug_or_404(game_slug)
    try:
        ok = await lb.check_qualifies(game_slug, body.bestStreak, body.hintsUsed)
        return {"qualifies": ok}
    except Exception as e:
        logger.exception("qualify check failed: %s", e)
        raise HTTPException(status_code=500, detail="Failed to check qualification")


@router.post("/{game_slug}/leaderboard", response_model=MinigameLeaderboardResponse)
@limiter.limit("10/minute")
async def submit_leaderboard(request: Request, game_slug: str, body: SubmitLeaderboardRequest):
    _slug_or_404(game_slug)
    try:
        rows = await lb.submit_score(
            game_slug, body.displayName, body.bestStreak, body.hintsUsed
        )
        return {"rows": rows}
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except DataSourceError:
        raise
    except Exception as e:
        logger.exception("leaderboard submit failed: %s", e)
        raise HTTPException(status_code=500, detail="Failed to submit score")


@router.post("/who-am-i/feedback", response_model=WhoAmIGuessRow)
async def who_am_i_feedback(body: WhoAmIGuessRequest):
    players = get_players()
    secret = find_player_by_id(players, body.secretPlayerId)
    guess = find_player_by_id(players, body.guessPlayerId)
    if secret is None or guess is None:
        raise HTTPException(status_code=404, detail="Player not found")
    return compute_who_am_i_feedback(secret, guess)
