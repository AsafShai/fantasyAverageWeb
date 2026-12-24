from typing import List, Optional

from pydantic import BaseModel, Field

# Far above any real run (the best so far is 39), so only made-up scores hit them.
MAX_STREAK = 1000
MAX_HINTS = 100_000


class MinigameLeaderboardRow(BaseModel):
    rank: int
    displayName: str
    bestStreak: int
    hintsUsed: Optional[int] = None


class MinigameLeaderboardResponse(BaseModel):
    rows: List[MinigameLeaderboardRow]


class QualifyRequest(BaseModel):
    bestStreak: int = Field(..., ge=0, le=MAX_STREAK)
    hintsUsed: Optional[int] = Field(None, ge=0, le=MAX_HINTS)


class QualifyResponse(BaseModel):
    qualifies: bool


class SubmitLeaderboardRequest(BaseModel):
    displayName: str
    bestStreak: int = Field(..., ge=1, le=MAX_STREAK)
    hintsUsed: Optional[int] = Field(None, ge=0, le=MAX_HINTS)


class WhoAmIGuessRequest(BaseModel):
    secretPlayerId: str
    guessPlayerId: str


class NbaTeamOption(BaseModel):
    abbr: str
    label: str
