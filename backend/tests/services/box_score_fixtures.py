"""Hand-built fs_player_games / fs_team_games rows for the box score store tests."""

from __future__ import annotations

import time
from datetime import date

import polars as pl

from app.services import box_score_store

STATS = (
    "min", "pts", "reb", "oreb", "dreb", "ast", "fg3m", "fg3a", "stl", "blk",
    "tov", "fgm", "fga", "ftm", "fta", "pf", "plus_minus",
)


def player_row(player_id: int, game_id: str, game_date: date, team_id: int, *, name: str = "",
               matchup: str = "", season: str | None = None, **stats: float) -> dict:
    row = {
        "player_id": player_id, "game_id": game_id, "season": season or box_score_store.current_season(),
        "game_date": game_date, "player_name": name or f"Player {player_id}", "team_id": team_id,
        "matchup": matchup, "position": "G",
    }
    row.update({stat: float(stats.get(stat, 0.0)) for stat in STATS})
    return row


def team_row(team_id: int, game_id: str, game_date: date, *, season: str | None = None,
             pts: float = 100.0, fga: float = 85.0, fta: float = 20.0, tov: float = 12.0) -> dict:
    return {
        "team_id": team_id, "game_id": game_id, "season": season or box_score_store.current_season(),
        "game_date": game_date, "team_name": f"Team {team_id}", "matchup": "",
        "pts": pts, "reb": 40.0, "ast": 25.0, "stl": 7.0, "blk": 5.0, "fg3m": 12.0, "fg_pct": 0.47,
        "fga": fga, "fta": fta, "tov": tov,
    }


def frames(players: list[dict], teams: list[dict]) -> tuple[pl.DataFrame, pl.DataFrame]:
    """What DBService.get_season_box_rows returns for these rows (its columns only)."""
    from app.services.db_service import DBService

    p = pl.DataFrame(players).select(DBService.SEASON_BOX_PLAYER_COLUMNS) if players else pl.DataFrame()
    t = pl.DataFrame(teams).select(DBService.SEASON_BOX_TEAM_COLUMNS) if teams else pl.DataFrame()
    return p, t


def load_store(players: list[dict], teams: list[dict]) -> box_score_store.SeasonBoxScores:
    """Put a snapshot of these rows in the module store, current as of now."""
    from app.services import data_generation

    snapshot = box_score_store.SeasonBoxScores(box_score_store.current_season(), *frames(players, teams))
    box_score_store.store._snapshot = snapshot
    box_score_store.store._generation = data_generation.current(data_generation.BOX_SCORES)[0]
    box_score_store.store._full_loaded_at = time.monotonic()
    return snapshot
