"""Is the Boom or Bust score as rare as it says?

    uv run python -m model_stats_inference.research.accuracy.boom [--old-calibration FILE] [--write-calibration]

The score has no probability of its own; it claims to be a standard normal
against the reference season (2025-26), so "past 2.1" claims to be a 1.8% night.
The shipped score is applied to 2026-27 nights, which neither the models nor the
calibration saw, and the claim is compared with how often it happened. The report's "before"
numbers use the calibration that was shipped until December 2026:
    git show ae009c4:backend/model_stats_inference/serving/surprise_calibration.json > old.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import norm

from .. import surprise_pandas as surprise
from .common import CACHE, interval, load_games, night_bootstrap
from .players import groups, load_replay, models_dir, predict

BARS = [("booms past 2.1", lambda s: s >= 2.1, norm.sf(2.1)), ("busts past -2.2", lambda s: s <= -2.2, norm.cdf(-2.2)),
        ("past 1.7", lambda s: s >= 1.7, norm.sf(1.7)), ("past -1.7", lambda s: s <= -1.7, norm.cdf(-1.7))]


def lines(season: str, z: pd.DataFrame, players: pd.DataFrame) -> pd.DataFrame:
    """Every played line of the season with its z columns, estimates and errors."""
    rows = load_replay(season)
    pred = predict(rows, rows["MIN"], models_dir(season)).round(2).add_prefix("PRED_")
    pred = pd.concat([rows[["PLAYER_ID", "GAME_ID"]], pred], axis=1)
    extra = ["PLAYER_ID", "GAME_ID", "AVG_L10_MIN", "REST", "MISSED", "TEAM_GAME_NO", "GAMES_SINCE_TRADE", "AVG_SEASON_PTS"]
    df = players[players["SEASON"] == season].merge(pred, on=["PLAYER_ID", "GAME_ID"], how="left")
    df = df.merge(rows[extra], on=["PLAYER_ID", "GAME_ID"], how="left").merge(z, on=["PLAYER_ID", "GAME_ID"], how="left")
    return surprise.add_errors(df.reset_index(drop=True))


def tails(name: str, score: pd.Series, nights: pd.Series) -> None:
    ok = score.notna()
    s, n = score[ok].to_numpy(), nights[ok].to_numpy()
    parts = []
    for label, hit, claimed in BARS:
        h = hit(s).astype(float)
        lo, hi = interval(night_bootstrap(h, n))
        parts.append(f"{label} {100 * h.mean():.2f}% [{100 * lo:.2f}, {100 * hi:.2f}] (claims {100 * claimed:.2f}%)")
    lo, hi = interval(night_bootstrap(s, n))
    print(f"  {name:<36} n={len(s):>6,} mean {s.mean():+.3f} [{lo:+.3f}, {hi:+.3f}] sd {s.std():.3f}\n      " + "; ".join(parts))


def tail_miss(score: pd.Series, nights: pd.Series, n: int = 1000) -> np.ndarray:
    """How far the four shares are from their claims, on average, in points of a
    percent: first the real sample, then resamples of whole nights."""
    ok = score.notna()
    s, idx = score[ok].to_numpy(), np.unique(nights[ok].to_numpy(), return_inverse=True)[1]
    draw = np.random.default_rng(0).integers(0, idx.max() + 1, (n, idx.max() + 1))
    draw = np.vstack([np.arange(idx.max() + 1), draw])
    size = np.bincount(idx)[draw].sum(1)
    return np.mean([np.abs(100 * np.bincount(idx, weights=hit(s))[draw].sum(1) / size - 100 * claimed)
                    for _, hit, claimed in BARS], axis=0)


def main() -> None:
    players, _, _ = load_games()
    path = CACHE / "zscores.parquet"
    if not path.exists() or "--refresh" in sys.argv:
        surprise.compute_zscores(players, families=("PZ",)).to_parquet(path)
    z = pd.read_parquet(path)
    ref, new = lines("2025-26", z, players), lines("2026-27", z, players)
    shipped = surprise.load_calibration(
        Path(sys.argv[sys.argv.index("--old-calibration") + 1]) if "--old-calibration" in sys.argv
        else surprise.CALIBRATION_PATH)

    print("SHIPPED SCORE on 2026-27 (never seen by the models or the calibration)")
    out = surprise.score_frame(new, shipped)
    has = out["HAS_ESTIMATE"]
    tails("all lines", out["SCORE"], new["GAME_DATE"])
    tails("with a model estimate", out["SCORE"][has], new["GAME_DATE"][has])
    tails("history only", out["SCORE"][~has], new["GAME_DATE"][~has])
    for name, mask in groups(new).items():
        if name != "all" and mask.sum() > 100:
            tails(name, out["SCORE"][mask], new["GAME_DATE"][mask])
    month = new["GAME_DATE"].dt.strftime("%Y-%m")
    for m in sorted(month.unique()):
        tails(m, out["SCORE"][month == m], new["GAME_DATE"][month == m])

    print("\nSIMPLE SCORES mapped onto the same scale by their rank in 2025-26, on 2026-27")
    simple = {"points minus season average": lambda d: d["PTS"] - d["AVG_SEASON_PTS"],
              "averages part alone (metric 1)": lambda d: surprise.score_frame(d, shipped)["METRIC_Z"],
              "model-error part alone (metric 2)": lambda d: surprise.score_frame(d, shipped)["METRIC_ERR"]}
    for name, f in simple.items():
        a, b = f(ref).dropna(), f(new)
        s = surprise.to_standard_normal_with(b, np.quantile(a, np.linspace(0, 1, 1001)).tolist(), len(a))
        tails(name, pd.Series(s, index=new.index), new["GAME_DATE"])

    print("\nREFITTED CALIBRATION: 2025-26 with estimates from 10 career games, as production gives them")
    refit = surprise.build_calibration(ref, source="replay_2025-26")
    if "--write-calibration" in sys.argv:
        surprise.CALIBRATION_PATH.write_text(json.dumps(refit, indent=1))
    out2 = surprise.score_frame(new, refit)
    tails("all lines", out2["SCORE"], new["GAME_DATE"])
    tails("with a model estimate", out2["SCORE"][has], new["GAME_DATE"][has])
    tails("history only", out2["SCORE"][~has], new["GAME_DATE"][~has])
    a, b = tail_miss(out["SCORE"], new["GAME_DATE"]), tail_miss(out2["SCORE"], new["GAME_DATE"])
    lo, hi = interval(b[1:] - a[1:])
    print(f"  average distance of the four shares from their claims: shipped {a[0]:.2f} points, refitted {b[0]:.2f}; "
          f"change {b[0] - a[0]:+.2f} [{lo:+.2f}, {hi:+.2f}]")
    flips = [(out["SCORE"] >= 2.1) != (out2["SCORE"] >= 2.1), (out["SCORE"] <= -2.2) != (out2["SCORE"] <= -2.2)]
    print(f"  verdicts that change: {int(flips[0].sum())} booms, {int(flips[1].sum())} busts")
    new.assign(SCORE=out["SCORE"], SCORE_REFIT=out2["SCORE"]).to_parquet(CACHE / "boom_2026-27.parquet")


if __name__ == "__main__":
    main()
