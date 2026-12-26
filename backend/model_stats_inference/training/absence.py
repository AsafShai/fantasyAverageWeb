"""What the stat models are told about the teammates who are out.

The six models in ``TARGETS`` read ``minutes.ABSENCE_FEATURES`` on top of their
own feature sets: the minutes the significant teammates out leave, what those
teammates produce a game, and how both differ from the player's last games.
The server gets them from the minutes model's state for tonight's injury
report (``Night.absence``); here the same code replays the box scores, where a
teammate is out when he really sat (training/train_minutes.py).

Measured on a season the models did not see (2025-26, actual minutes, 95%
interval over nights), RMSE against the same models without them:

    FGA -1.4% [-1.7, -1.1]    PTS -0.5% [-0.6, -0.4]    FTA -0.4% [-0.6, -0.2]
    FTM -0.3% [-0.5, -0.2]    AST -0.3% [-0.5, -0.1]    FGM -0.3% [-0.4, -0.2]

and two to four times that in games where teammates are newly out. Rebounds,
threes, steals and blocks did not improve, so those models do not read them.
With/without splits for a pair of players, the same sums by position and the
player's share of what is vacated were measured too and added nothing.
"""

from __future__ import annotations

from functools import lru_cache

import pandas as pd

from ..serving.minutes import ABSENCE_FEATURES
from . import train_minutes

TARGETS = ("PTS", "FGA", "FGM", "FTA", "FTM", "AST")


@lru_cache(maxsize=1)
def table() -> pd.DataFrame:
    """ABSENCE_FEATURES for every player in every game on record, from who really
    sat. Each row uses earlier games only, so any training split may read it."""
    return train_minutes.dataset(train_minutes.load(), absence=True)[["PLAYER_ID", "GAME_ID", *ABSENCE_FEATURES]]


def attach(matrix: pd.DataFrame) -> pd.DataFrame:
    """The feature matrix with ABSENCE_FEATURES for every row."""
    return matrix.drop(columns=ABSENCE_FEATURES, errors="ignore").merge(table(), on=["PLAYER_ID", "GAME_ID"], how="left")


@lru_cache(maxsize=1)
def by_game() -> dict[tuple[int, str], dict[str, float]]:
    """(player id, game id) -> his ABSENCE_FEATURES in that game, for a replay
    that predicts played games as the server would have with a perfect report."""
    t = table()
    rows = t[ABSENCE_FEATURES].to_dict("records")
    return {(int(p), str(g)): row for p, g, row in zip(t["PLAYER_ID"], t["GAME_ID"], rows)}
