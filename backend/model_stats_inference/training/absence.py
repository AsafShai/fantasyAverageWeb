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

import pandas as pd

from ..serving.minutes import ABSENCE_FEATURES
from . import train_minutes

TARGETS = ("PTS", "FGA", "FGM", "FTA", "FTM", "AST")


def attach(matrix: pd.DataFrame) -> pd.DataFrame:
    """The feature matrix with ABSENCE_FEATURES for every row."""
    features = train_minutes.dataset(train_minutes.load(), absence=True)[["PLAYER_ID", "GAME_ID", *ABSENCE_FEATURES]]
    return matrix.drop(columns=ABSENCE_FEATURES, errors="ignore").merge(features, on=["PLAYER_ID", "GAME_ID"], how="left")
