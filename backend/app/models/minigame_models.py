from typing import ClassVar, List, Literal, Optional

from pydantic import BaseModel, Field

from .live import OmitWhenNone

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


class NbaTeamOptions(BaseModel):
    teams: List[NbaTeamOption]


class MinigamePlayer(BaseModel):
    id: str
    displayName: str
    team: str
    teamAbbr: str
    conference: str
    division: str
    position: str
    photoUrl: Optional[str]
    height: Optional[str]
    nationality: Optional[str]
    age: Optional[int]
    jerseyNumber: Optional[str]


class MinigamePlayerBundle(BaseModel):
    """Every NBA player. Describes the payload in the OpenAPI schema only: the
    route sends the catalog's own dicts."""
    seasonLabel: str
    source: str
    updatedAt: str
    players: List[MinigamePlayer]


class WhoAmICellFeedback(OmitWhenNone):
    omit_when_none: ClassVar[tuple[str, ...]] = ("dir",)
    state: Literal["correct", "close", "wrong"]
    # Height, age and jersey number: which way the answer is from the guess.
    # Left out when the numbers match or one of them is unknown.
    dir: Optional[Literal["higher", "lower"]] = None


class WhoAmIDisplay(BaseModel):
    team: str
    conference: str
    division: str
    position: str
    height: str
    age: str
    jerseyNumber: str
    nationality: str


class WhoAmIFeedback(BaseModel):
    team: WhoAmICellFeedback
    conference: WhoAmICellFeedback
    division: WhoAmICellFeedback
    position: WhoAmICellFeedback
    height: WhoAmICellFeedback
    age: WhoAmICellFeedback
    jerseyNumber: WhoAmICellFeedback
    nationality: WhoAmICellFeedback


class WhoAmIGuessRow(BaseModel):
    guessedPlayerId: str
    guessedName: str
    display: WhoAmIDisplay
    feedback: WhoAmIFeedback
