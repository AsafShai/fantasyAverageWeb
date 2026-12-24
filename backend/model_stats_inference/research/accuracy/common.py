"""Shared bits of the accuracy backtest: the cache, the data and the statistics."""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd

from .. import config, data

# Outside the repo on purpose: ~10 MB of box scores and ~200 MB of replayed rows.
CACHE = Path(os.environ.get("ACCURACY_CACHE", Path.home() / "nba-cache"))
SEASONS = config.SEASONS
TARGETS = config.TARGETS
# Seasons replayed night by night; everything before the first is history/training only.
REPLAY_SEASONS = ["2024-25", "2025-26", "2026-27"]
N_BOOT = 1000


def load_games() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """(player lines, team lines, box-score status rows) of every cached month."""
    def read(kind: str) -> pd.DataFrame:
        paths = sorted(CACHE.glob(f"espn_*_{kind}.parquet"))
        if not paths:
            raise SystemExit(f"no games in {CACHE}: run `... accuracy.fetch` first")
        return pd.concat([pd.read_parquet(p) for p in paths], ignore_index=True)

    players = data._to_datetime(read("players")).drop_duplicates(["PLAYER_ID", "GAME_ID"])
    teams = data._to_datetime(read("teams")).drop_duplicates(["TEAM_ID", "GAME_ID"])
    players = players[players["MIN"].notna() & (players["MIN"] > 0)]
    players["POSITION"] = players["POSITION"].fillna("")
    order = ["PLAYER_ID", "GAME_DATE"]
    return players.sort_values(order, kind="stable").reset_index(drop=True), teams, read("status")


def night_bootstrap(values: np.ndarray, nights: np.ndarray, n: int = N_BOOT, seed: int = 0) -> np.ndarray:
    """Means of ``values`` over ``n`` resamples of whole nights. Games of one night
    share a slate, so the night is the unit that is resampled, not the row."""
    _, idx = np.unique(nights, return_inverse=True)
    sums, counts = np.bincount(idx, weights=values), np.bincount(idx)
    draw = np.random.default_rng(seed).integers(0, len(sums), (n, len(sums)))
    return sums[draw].sum(1) / counts[draw].sum(1)


def interval(samples: np.ndarray) -> tuple[float, float]:
    lo, hi = np.percentile(samples, [2.5, 97.5])
    return float(lo), float(hi)


def mse_change(y, new, old, nights) -> tuple[float, float, float]:
    """(% change of RMSE going old -> new, 95% interval), nights resampled."""
    y, new, old = (np.asarray(v, float) for v in (y, new, old))
    a = night_bootstrap((y - new) ** 2, nights)
    b = night_bootstrap((y - old) ** 2, nights)   # same seed: the same nights
    point = 100 * (np.sqrt(np.mean((y - new) ** 2) / np.mean((y - old) ** 2)) - 1)
    return (float(point), *interval(100 * (np.sqrt(a / b) - 1)))


def mae_change(y, new, old, nights) -> tuple[float, float, float]:
    y, new, old = (np.asarray(v, float) for v in (y, new, old))
    a, b = night_bootstrap(np.abs(y - new), nights), night_bootstrap(np.abs(y - old), nights)
    point = 100 * (np.mean(np.abs(y - new)) / np.mean(np.abs(y - old)) - 1)
    return (float(point), *interval(100 * (a / b - 1)))


def rmse(y, p) -> float:
    return float(np.sqrt(np.mean((np.asarray(y, float) - np.asarray(p, float)) ** 2)))


def mae(y, p) -> float:
    return float(np.mean(np.abs(np.asarray(y, float) - np.asarray(p, float))))
