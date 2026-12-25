"""Try other settings of the stat models without fooling ourselves.

    uv run python -m model_stats_inference.research.accuracy.tune choose
    uv run python -m model_stats_inference.research.accuracy.tune confirm <name>

``choose`` trains every candidate on 2022-24 and scores it on 2024-25.
``confirm`` takes one name, trains it on 2022-25 and scores 2025-26, then trains
it on 2022-26 and scores 2026-27, each time against the shipped recipe trained
on the same rows. Real minutes are given, so only the models are compared, and
no reconciliation is applied to either side.
"""

from __future__ import annotations

import sys

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

from ...training.models import HGB_KW, ExposureRegressor
from .common import SEASONS, TARGETS, mse_change, rmse
from .players import blend, feature_set, fmt, load_replay, matrix_for

CANDIDATES = {
    "shipped": {},
    "slower": dict(learning_rate=0.025, max_iter=800),
    "smaller trees": dict(max_leaf_nodes=12, learning_rate=0.04, max_iter=600),
    "bigger leaves": dict(min_samples_leaf=150, l2_regularization=10.0),
    "small, slow, big leaves": dict(max_leaf_nodes=10, min_samples_leaf=200, learning_rate=0.03, max_iter=800),
}


def _one(m, rows, target: str, settings: dict) -> np.ndarray:
    feats = feature_set(target)
    model = ExposureRegressor(HistGradientBoostingRegressor(loss="poisson", **{**HGB_KW, **settings}))
    model.fit(m[feats], m[f"y_{target}"].astype(float))
    X = rows.assign(T_MIN=rows["MIN"], **{f: rows["MIN"] * rows[f[4:]] for f in feats if f.startswith("T_x_")})
    return np.clip(model.predict(X[feats]), 0, None)


def score(season: str, names: list[str]) -> None:
    m = matrix_for(SEASONS[: SEASONS.index(season)])
    m = m[m["HISTORY_GAMES"] >= 1]
    rows = load_replay(season)
    night = rows["GAME_DATE"].to_numpy()
    jobs = [(n, t) for n in names for t in TARGETS]
    done = dict(zip(jobs, joblib.Parallel(n_jobs=-1)(joblib.delayed(_one)(m, rows, t, CANDIDATES[n]) for n, t in jobs)))
    print(f"\n{season}: % change of the root-mean-square miss against the shipped settings")
    others = {n: {t: done[n, t] for t in TARGETS} for n in names if n != "shipped"}
    # Averaging the model with the player's own per-minute average needs no training.
    others["85% model + 15% averages"] = {
        t: .85 * done["shipped", t] + .15 * blend(rows, t) / blend(rows, "MIN") * rows["MIN"] for t in TARGETS}
    for n, pred in others.items():
        each = {t: mse_change(rows[t], pred[t], done["shipped", t], night) for t in TARGETS}
        print(f"  {n:<26} mean {np.mean([c[0] for c in each.values()]):+.2f}%   " + "  ".join(f"{t} {c[0]:+.2f}" for t, c in each.items()))
        print("       better beyond noise:", [t for t, c in each.items() if c[2] < 0], " worse:", [t for t, c in each.items() if c[1] > 0])
    if len(names) <= 2:
        n = names[-1]
        for t in TARGETS:
            print(f"  {t:<5} {rmse(rows[t], done['shipped', t]):.3f} -> {rmse(rows[t], done[n, t]):.3f}  "
                  f"{fmt(mse_change(rows[t], done[n, t], done['shipped', t], night))}")


def main() -> None:
    if sys.argv[1] == "choose":
        score("2024-25", list(CANDIDATES))
    else:
        for season in ("2025-26", "2026-27"):
            score(season, ["shipped", sys.argv[2]])


if __name__ == "__main__":
    main()
