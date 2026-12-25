"""Research: does tying a team's predicted minutes to the 240 of a game help?

    uv run python -m model_stats_inference.research.minutes_240

The minutes model (minutes_model.py) predicts every player on his own, so the
predictions of one team need not add up to the minutes a game has. This script
measures four ways of pulling them to the team total, after the prediction:

  uniform     every player scaled by the same factor
  rotation    only players predicted SIGNIFICANT minutes or more are scaled; the
              rest keep their prediction and take a fixed share of the budget
  expected    as rotation, but the share a bench player takes depends on how
              much he is predicted and on how many of the team's latest games
              he sat out
  variance    the excess is taken off each player in proportion to how far the
              model usually misses players predicted about as much as him

in two settings:

  played      the team is exactly the players who played (known only afterwards):
              what the constraint is worth when the list of players is right
  live-like   as on a live slate, the team also holds bench players who are
              available and do not get in. They are rebuilt from the box scores:
              not significant, on the roster, played one of the team's last three
              games and not this one. They enter with their 60/40 default.

Measured 2026-12-25 (lightgbm on 'report', validation 2025-26): with the right
list of players every way gains about 2% of the RMSE (uniform -2.2% [-2.6, -1.8])
and the team sum misses by 2.7 minutes instead of 11.1. Live-like, where the
plain team sum is 11.8 minutes too high, none gains: uniform +2.1%, rotation
+0.6%, expected +0.3% [-0.1, +0.8], variance +0.9%. The minutes taken off the
players who do play are the ones the idle bench never uses. So the constraint
is worth what is known about who gets in, and is not in the server.

The players scored are the same in every line: those who played, as in
minutes_model.py. The constants of ``rotation`` and ``variance`` are learned on
the fit seasons from predictions made across them (each season predicted by the
others), never on the season scored.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .minutes_model import (MIN_CAREER, SETS, SIGNIFICANT, change, dataset, fit_predict, load, mae, own_history, rmse,
                            roster)

MODEL, FEATURES = "lightgbm", "report"
RECENT = 2          # team games missed at most, for a bench player to count as available
BINS = [0, 5, 10, 15, 20, 25, 30, 35, 49]
KEY = ["TEAM_ID", "GAME_ID"]


def phantoms() -> pd.DataFrame:
    """Bench players who were available and did not play, one row per team game."""
    p, t = load()
    own_history(p)   # sets BASE_POST, which roster() reads
    c = roster(p, t)
    c = c[c["OUT"] & ~c["SIG"] & c["DEF_MIN"].notna() & (c["MISSED"] <= RECENT)]
    return pd.DataFrame({"TEAM_ID": c["TEAM_ID"], "GAME_ID": c["GAME_ID"], "SEASON": c["SEASON"],
                         "GAME_DATE": c["GAME_DATE"], "PLAYER_ID": c["PLAYER_ID"],
                         "MIN": 0.0, "PRED": c["DEF_MIN"].astype(float), "MISSED": c["MISSED"].astype(float),
                         "SCORED": False, "PHANTOM": True})


def played(d: pd.DataFrame, pred: np.ndarray) -> pd.DataFrame:
    out = d[[*KEY, "SEASON", "GAME_DATE", "PLAYER_ID", "MIN", "MISSED"]].copy()
    # No default yet (first game on record): live he has no projection at all.
    out["PRED"] = np.where(d["BASE"].notna(), pred, 0.0)
    out["SCORED"] = ((d["CAREER_G"] >= MIN_CAREER) & d["BASE"].notna()).to_numpy()
    out["PHANTOM"] = False
    return out


def _cell(f: pd.DataFrame) -> pd.Series:
    """Bench players alike: how much he is predicted, and how many of the
    team's latest games he sat out (-1: none for it yet)."""
    size = pd.cut(f["PRED"], [0, 5, 10, SIGNIFICANT], right=False, labels=False)
    return size * 10 + f["MISSED"].fillna(-1).clip(-1, 3)


def constants(f: pd.DataFrame) -> tuple[float, pd.Series, pd.Series]:
    """The share of their predicted minutes that non-rotation players really
    play (overall, and by kind of bench player), and the mean squared miss by
    size of the prediction."""
    fringe = f[f["PRED"] < SIGNIFICANT]
    share = fringe["MIN"].sum() / fringe["PRED"].sum()
    known = fringe[fringe["PRED"] > 0]   # a player with no prediction says nothing about a kind
    by = known.groupby(_cell(known))
    var = ((f["MIN"] - f["PRED"]) ** 2).groupby(pd.cut(f["PRED"], BINS, right=False), observed=False).mean()
    cells = by["MIN"].sum() / by["PRED"].sum()
    return float(share), cells, var


def reconcile(f: pd.DataFrame, how: str, total: float, share: float, cells: pd.Series, var: pd.Series) -> np.ndarray:
    pred, g = f["PRED"], [f[k] for k in KEY]
    team = pred.groupby(g).transform("sum")
    if how == "uniform":
        out = pred * total / team
    elif how in ("rotation", "expected"):
        rot = pred >= SIGNIFICANT
        rot_sum = pred.where(rot, 0.0).groupby(g).transform("sum")
        if how == "rotation":
            bench = share * (team - rot_sum)
        else:
            plays = _cell(f).map(cells).fillna(share)
            bench = (pred * plays).where(~rot, 0.0).groupby(g).transform("sum")
        factor = (total - bench) / rot_sum.where(rot_sum > 0)
        out = pred.where(~rot, pred * factor)
    else:
        v = pd.cut(pred, BINS, right=False).map(var).astype(float)
        out = pred - (team - total) * v / v.groupby(g).transform("sum")
    return np.clip(out.fillna(pred), 0, 48).to_numpy()


def report(name: str, f: pd.DataFrame, pred: np.ndarray, plain: np.ndarray, totals: pd.Series) -> None:
    s = f["SCORED"].to_numpy()
    y, night = f["MIN"].to_numpy()[s], f["GAME_DATE"].to_numpy()[s]
    rot = (f["PRED"].to_numpy() >= SIGNIFICANT)[s]
    team = pd.Series(pred).groupby([f[k].to_numpy() for k in KEY]).sum()
    gap = team.to_numpy() - totals.reindex(team.index).to_numpy()
    print(f"  {name:<10} {rmse(y, pred[s]):6.3f} {mae(y, pred[s]):6.3f}   {change(y, pred[s], plain[s], night)}"
          f"   rotation {change(y[rot], pred[s][rot], plain[s][rot], night[rot])}"
          f"   bench {change(y[~rot], pred[s][~rot], plain[s][~rot], night[~rot])}"
          f"   team sum {gap.mean():+6.1f} (|miss| {np.abs(gap).mean():4.1f})")


def main() -> None:
    d = dataset()
    ph = phantoms()
    *fit_seasons, val_season, test_season = sorted(d["SEASON"].unique())
    ok = d["BASE"].notna() & (d["CAREER_G"] >= MIN_CAREER)
    cols = SETS[FEATURES]
    totals = d.groupby(KEY)["MIN"].sum()
    total = float(totals[d[d["SEASON"].isin(fit_seasons)].set_index(KEY).index.unique()].mean())
    print(f"team minutes in a game, fit seasons: mean {total:.1f}")

    # Predictions across the fit seasons, to learn the constants without scoring them.
    across = []
    for hold in fit_seasons:
        tr, ho = d[d["SEASON"].isin(fit_seasons) & (d["SEASON"] != hold) & ok], d[d["SEASON"] == hold]
        across.append(played(ho, fit_predict(MODEL, tr, ho.assign(BASE=ho["BASE"].fillna(0.0)), cols)))
    across = pd.concat(across)
    learn = {"played": across, "live-like": pd.concat([across, ph[ph["SEASON"].isin(fit_seasons)]])}

    for label, fit, season in ((f"VALIDATION {val_season}", fit_seasons, val_season),
                               (f"TEST {test_season}", [*fit_seasons, val_season], test_season)):
        tr, ho = d[d["SEASON"].isin(fit) & ok], d[d["SEASON"] == season]
        base = played(ho, fit_predict(MODEL, tr, ho.assign(BASE=ho["BASE"].fillna(0.0)), cols))
        frames = {"played": base, "live-like": pd.concat([base, ph[ph["SEASON"] == season]], ignore_index=True)}
        for setting, f in frames.items():
            f = f.reset_index(drop=True)
            share, cells, var = constants(learn[setting])
            n = f.groupby(KEY).size()
            print(f"\n{label}, {setting}: {n.mean():.1f} players a team, {int(f['SCORED'].sum()):,} scored; "
                  f"bench plays {share:.2f} of its predicted minutes")
            print("             RMSE    MAE   against the plain model, 95% interval (all | rotation | bench), team sum - actual")
            plain = f["PRED"].to_numpy()
            report("plain", f, plain, plain, totals)
            for how in ("uniform", "rotation", "expected", "variance"):
                report(how, f, reconcile(f, how, total, share, cells, var), plain, totals)


if __name__ == "__main__":
    main()
