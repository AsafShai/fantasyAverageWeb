"""Train the default-minutes model (serving/minutes.py) from ESPN's box scores.

    uv run python -m model_stats_inference.training.train_minutes            # measure
    uv run python -m model_stats_inference.training.train_minutes --save     # and write the model

The features come from the serving code itself: the box scores are replayed in
date order through ``MinutesState`` and ``night`` is asked before every game,
exactly as the server asks it for tonight. The one thing training knows that
the server does not is who really sat: a teammate counts as out when his latest
game was for this team, he has no line tonight, and his next game (if any) is
for this team again. So the scores below assume a perfect injury
report; "no report" is the same model told that nobody is out, so those
teammates are taken as playing, the way the server would take them.

Seasons: the last is the test, the one before it validation, the rest train.
``--save`` refits on every season and writes models/minutes/MIN.joblib and its
compiled twin MIN.trees.npz, the only file the server loads.

How the feature set was chosen, and what was measured and left out:
research/minutes_model.py, and for the later groups serving/minutes.py.
"""

from __future__ import annotations

import sys

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from ..research import config as rconfig
from ..research import data
from ..serving.compiled_model import compile_models
from ..serving.minutes import ABSENCE_FEATURES, FEATURES, MAX_MINUTES, MIN_GAMES, MODEL_PATH, VACATED_STATS, MinutesState

PARAMS = dict(learning_rate=0.15, max_iter=100, max_leaf_nodes=15, min_samples_leaf=100, l2_regularization=1.0, random_state=0)


def load() -> pd.DataFrame:
    """Every box score line: the research cache's finished months, and the
    running month from ESPN (research.data, which fills the cache as it goes)."""
    p = data.fetch_game_logs(rconfig.SEASONS)[0]
    p = p.drop_duplicates(["PLAYER_ID", "GAME_ID"])
    p = p[p["MIN"].notna() & (p["MIN"] > 0)]
    p["GAME_DATE"] = pd.to_datetime(p["GAME_DATE"]).dt.date
    return p.sort_values(["GAME_DATE", "GAME_ID", "TEAM_ID"], kind="stable").reset_index(drop=True)


def dataset(p: pd.DataFrame, report: bool = True, absence: bool = False) -> pd.DataFrame:
    """A row per player per game he played, with the features known before it.
    ``report=False`` tells the features that nobody is out: the teammates who
    sat are taken as playing, as the server does without a report.
    ``absence=True`` returns the stat models' ABSENCE_FEATURES instead."""
    # His appearances in order, to read where he plays next.
    career = {pid: list(zip(g["TEAM_ID"], g["SEASON"])) for pid, g in p.groupby("PLAYER_ID", sort=False)}
    state = MinutesState()
    points = p.groupby(["GAME_ID", "TEAM_ID"], sort=False)["PTS"].sum()
    total, sides = points.groupby(level=0).sum(), points.groupby(level=0).size()
    meta, rows = [], []
    for (day, game_id), game in p.groupby(["GAME_DATE", "GAME_ID"], sort=False):
        teams = list(game.groupby("TEAM_ID", sort=False))
        for team_id, g in teams:
            season = g["SEASON"].iloc[0]
            playing = g["PLAYER_ID"].tolist()
            sat = [pid for pid in state.members(team_id) - set(playing)
                   if _still_here(career[pid], state.players[pid].games, team_id, season)]
            home = "vs" in g["MATCHUP"].iloc[0]
            night = state.night(team_id, playing if report else playing + sat, sat if report else [], day, home, season)
            minutes = dict(zip(g["PLAYER_ID"], g["MIN"]))
            for pid, x in zip(night.player_ids, night.absence if absence else night.features):
                if pid not in minutes:
                    continue        # he sat: counted as playing for the others, not scored himself
                meta.append((pid, game_id, season, day, team_id, minutes[pid], state.players[pid].games))
                rows.append(x)
        for team_id, g in teams:
            margin = 2 * points[(game_id, team_id)] - total[game_id] if sides[game_id] == 2 else None
            state.add_game(team_id, g["SEASON"].iloc[0], day,
                           list(zip(g["PLAYER_ID"], g["MIN"], g["POSITION"], g[VACATED_STATS].to_numpy(float))), margin)
    d = pd.DataFrame(meta, columns=["PLAYER_ID", "GAME_ID", "SEASON", "GAME_DATE", "TEAM_ID", "MIN", "GAMES"])
    return pd.concat([d, pd.DataFrame(np.array(rows), columns=ABSENCE_FEATURES if absence else FEATURES)], axis=1)


def _still_here(appearances: list[tuple[int, str]], played: int, team_id: int, season: str) -> bool:
    """A teammate without a line tonight is out (not gone) when his next game
    is for this team, or he has none and his last was this season."""
    if played < len(appearances):
        return appearances[played][0] == team_id
    return appearances[played - 1][1] == season


def fit(train: pd.DataFrame) -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(**PARAMS).fit(train[FEATURES], train["MIN"] - train["BASE"])


def predict(model, d: pd.DataFrame) -> np.ndarray:
    return np.clip(d["BASE"] + model.predict(d[FEATURES]), 0, MAX_MINUTES)


def rmse(y, p) -> float:
    return float(np.sqrt(np.mean((np.asarray(y, float) - np.asarray(p, float)) ** 2)))


def mae(y, p) -> float:
    return float(np.mean(np.abs(np.asarray(y, float) - np.asarray(p, float))))


def change(y, p, base, night, n_boot: int = 1000) -> str:
    """RMSE change against the 60/40 default, with a 95% interval over nights."""
    y, p, base = (np.asarray(v, float) for v in (y, p, base))
    codes, _ = pd.factorize(night)
    k = codes.max() + 1
    a = np.bincount(codes, (y - p) ** 2, k)
    b = np.bincount(codes, (y - base) ** 2, k)
    rng = np.random.default_rng(0)
    pick = rng.integers(0, k, (n_boot, k))
    ratio = np.sqrt(a[pick].sum(1) / b[pick].sum(1)) - 1
    lo, hi = np.percentile(ratio, [2.5, 97.5]) * 100
    return f"{(np.sqrt(a.sum() / b.sum()) - 1) * 100:+5.1f}% [{lo:+5.1f}, {hi:+5.1f}]"


def line(name: str, d: pd.DataFrame, p, mask=None) -> None:
    if mask is not None:
        d, p = d[mask], np.asarray(p)[mask]
    print(f"  {name:<46} n={len(d):>6,}  RMSE {rmse(d['MIN'], p):6.3f}  mean miss {mae(d['MIN'], p):6.3f}"
          f"   {change(d['MIN'], p, d['BASE'], d['GAME_DATE'])}")


def main() -> None:
    p = load()
    d = dataset(p)
    blind = dataset(p, report=False)        # same rows, nobody said to be out
    keep = (d["GAMES"] >= MIN_GAMES).to_numpy()
    d, blind = d[keep].reset_index(drop=True), blind[keep].reset_index(drop=True)
    *fit_seasons, val_season, test_season = sorted(d["SEASON"].unique())
    is_train, is_val, is_test = d["SEASON"].isin(fit_seasons), d["SEASON"] == val_season, d["SEASON"] == test_season
    print(f"train {fit_seasons}: {is_train.sum():,} rows | validation {val_season}: {is_val.sum():,} | "
          f"test {test_season}: {is_test.sum():,} | {len(FEATURES)} features")

    for label, fit_on, score_on in ((f"VALIDATION {val_season}", is_train, is_val),
                                    (f"TEST {test_season} (fitted on train + validation)", is_train | is_val, is_test)):
        model = fit(d[fit_on])
        s, sb = d[score_on], blind[score_on]
        pred, pred_blind = predict(model, s), predict(model, sb)
        print(f"\n{label}")
        line("last 5 alone", s, s["L5"])
        line("60/40 default", s, s["BASE"])
        line("model, no report (nobody out)", sb, pred_blind)
        line("model, perfect report", s, pred)
        shift = s["D_OUT_SUM"]
        for name, mask in (("teammates newly out (30+ min more than usual)", shift >= 30),
                           ("about the same (-15..15)", shift.between(-15, 15, inclusive="neither")),
                           ("teammates back (15+ min less out)", shift <= -15),
                           ("he is back after missing 3+ team games", s["MISSED"] >= 3)):
            line(f"  {name}", s, pred, mask.to_numpy())

    if "--save" in sys.argv:
        model = fit(d)
        out = MODEL_PATH.parent
        out.mkdir(parents=True, exist_ok=True)
        joblib.dump({"target": "MIN", "features": FEATURES, "model": model, "model_name": "hgb_minutes",
                     "clip_at_zero": False, "metrics": {"rows": int(len(d)), "seasons": sorted(d["SEASON"].unique())}},
                    out / "MIN.joblib")
        (compiled,) = compile_models(out)
        print(f"\nsaved {compiled} ({compiled.stat().st_size / 1024:.0f} KB), fitted on {len(d):,} rows")


if __name__ == "__main__":
    main()
