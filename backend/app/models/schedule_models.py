from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel


class NextGame(BaseModel):
    """An NBA team's current or next game."""
    game_id: str
    date: date  # Eastern game day, the box score page's slate date
    start_time: Optional[datetime] = None  # UTC; None until the time is announced
    opponent_abbreviation: str
    is_home: bool


class NextGames(BaseModel):
    teams: dict[str, NextGame]  # by team abbreviation
