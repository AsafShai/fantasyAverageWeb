"""Research: a minutes model that knows which teammates are out tonight.

    uv run python -m model_stats_inference.research.minutes_model [--save]

Predicts the minutes of a player who plays tonight, from what is known before
the game, and compares it with the two defaults (last 5 alone, and 60% last 5 +
40% season). Box scores only (research/data/espn_cache).

There is no history of injury reports. In training, who is out is rebuilt from
the box scores: a teammate who is on the roster and has no line in the game.
Live, the same features are filled from tonight's injury report. Only teammates
whose own default minutes are at least SIGNIFICANT count: a bench player's
absence is mostly the coach's choice, which no report announces, and his
appearance mostly tells how lopsided the game was.

Seasons: the first two train, the third is the validation season on which the
feature set and the model type are chosen, and the last is the test, scored
with the chosen pair refitted on train + validation.

Feature sets:
  player      his own minutes: averages, spread, trend, rest, games missed
  report      player + the significant teammates who are out tonight, who is
              newly out, who is back, against what his last games looked like
              (a teammate coming back has no recent games, so he counts
              with his default minutes from before he left)
``report`` assumes a perfect injury report, so it is an upper bound; ``player``
is what can be had with no report at all.

Measured on validation and left out because they added nothing: his recent
plus-minus and per-minute production, size and position, how lopsided the game
looks, how long the injured have been out and where their minutes were heading,
the minutes trends of the teammates who do play, and more detail on the
teammates coming back (same position, long absences, the biggest). His own
minutes in earlier games with and without the biggest absentee gained 0.2%
with an interval touching zero: not worth its code. A threshold of 20 minutes
was worse than 15. research/data/feature_matrix.parquet must not be joined
here: it holds only games of MIN_MINUTES or more, so whether a row has its
columns gives away the answer.
"""

from __future__ import annotations

import glob
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

DATA = Path(__file__).parent / "data"
CACHE = DATA / "espn_cache"
SIGNIFICANT = 15.0     # default minutes from which a teammate counts
MIN_CAREER = 10        # games before a player is scored (as the stat models)
SEASON_WEIGHT = 0.4
POS = ("G", "F", "C")


# --- data ----------------------------------------------------------------------

def load() -> tuple[pd.DataFrame, pd.DataFrame]:
    def read(kind: str) -> pd.DataFrame:
        # The newest months are cached with plain dates, the older with timestamps.
        return pd.concat([pd.read_parquet(p).assign(GAME_DATE=lambda x: pd.to_datetime(x["GAME_DATE"]))
                          for p in sorted(glob.glob(str(CACHE / f"espn_*_{kind}.parquet")))])

    p = read("players").drop_duplicates(["PLAYER_ID", "GAME_ID"])
    p = p[p["MIN"].notna() & (p["MIN"] > 0)]
    p = p.sort_values(["PLAYER_ID", "GAME_DATE", "GAME_ID"], kind="stable").reset_index(drop=True)
    t = read("teams").drop_duplicates(["TEAM_ID", "GAME_ID"])
    t = t[["TEAM_ID", "GAME_ID", "SEASON", "GAME_DATE"]].sort_values(["TEAM_ID", "GAME_DATE"]).reset_index(drop=True)
    by = [t["TEAM_ID"], t["SEASON"]]
    t["TG_NO"] = t.groupby(by).cumcount()
    t["PREV_GAME_ID"] = t.groupby(by)["GAME_ID"].shift(1)
    return p, t


def _slope(v: np.ndarray) -> float:
    v = v[~np.isnan(v)]
    return np.polyfit(np.arange(len(v)), v, 1)[0] if len(v) >= 4 else np.nan


def own_history(p: pd.DataFrame) -> pd.DataFrame:
    """Features from the player's own earlier appearances (every game he played)."""
    m = p["MIN"].astype(float)
    pid, ps, pst = p["PLAYER_ID"], [p["PLAYER_ID"], p["SEASON"]], [p["PLAYER_ID"], p["SEASON"], p["TEAM_ID"]]
    prior = m.groupby(pid).shift(1)
    rolling = lambda k: prior.groupby(pid).rolling(k, min_periods=1)  # noqa: E731
    flat = lambda s: s.reset_index(level=0, drop=True)  # noqa: E731
    f = pd.DataFrame(index=p.index)
    f["L1"] = prior
    for k in (3, 5, 10):
        f[f"L{k}"] = flat(rolling(k).mean())
    f["SD10"], f["MAX5"], f["MIN5"] = flat(rolling(10).std()), flat(rolling(5).max()), flat(rolling(5).min())
    # After-the-game state: what a later game knows about him.
    post_l5 = flat(m.groupby(pid).rolling(5, min_periods=1).mean())
    post_season = m.groupby(ps).expanding().mean().reset_index(level=[0, 1], drop=True)
    p["BASE_POST"] = (1 - SEASON_WEIGHT) * post_l5 + SEASON_WEIGHT * post_season
    # The season average as production reads it: over the season of his latest game.
    f["SEASON_AVG"] = post_season.groupby(pid).shift(1)
    f["SEASON_G"] = p.groupby(ps).cumcount().groupby(pid).shift(1) + 1
    f["BASE"] = (1 - SEASON_WEIGHT) * f["L5"] + SEASON_WEIGHT * f["SEASON_AVG"]
    team_prior = m.groupby(pst).shift(1)
    f["TEAM_AVG"] = team_prior.groupby(pst).expanding().mean().reset_index(level=[0, 1, 2], drop=True)
    f["TEAM_G"] = p.groupby(pst).cumcount()
    f["CAREER_G"] = p.groupby(pid).cumcount()
    f["REST"] = p.groupby(pid)["GAME_DATE"].diff().dt.days.clip(upper=30)
    f["HOME"] = p["MATCHUP"].str.contains("vs").astype(float)
    # Trend: where his minutes are heading.
    f["TR_L1_L5"], f["TR_L3_L10"] = f["L1"] - f["L5"], f["L3"] - f["L10"]
    f["TR_L5_SEASON"], f["TR_L3_TEAM"] = f["L5"] - f["SEASON_AVG"], f["L3"] - f["TEAM_AVG"]
    f["SLOPE10"] = flat(prior.groupby(pid).rolling(10, min_periods=4).apply(_slope, raw=True))
    f["EWM3"] = prior.groupby(pid).transform(lambda x: x.ewm(halflife=3).mean())
    return f


def roster(p: pd.DataFrame, t: pd.DataFrame) -> pd.DataFrame:
    """One row per (team game, player of that team that season): is he on the
    roster that night, does he play, and his default minutes before the game."""
    pairs = p[["SEASON", "TEAM_ID", "PLAYER_ID"]].drop_duplicates()
    cand = t.merge(pairs, on=["SEASON", "TEAM_ID"]).sort_values("GAME_DATE", kind="stable")
    cols = ["PLAYER_ID", "GAME_DATE", "GAME_ID", "SEASON", "TEAM_ID", "BASE_POST", "POSITION"]
    app = p[cols].sort_values("GAME_DATE", kind="stable")
    prev = app.rename(columns={c: f"P_{c}" for c in cols if c != "PLAYER_ID"})
    nxt = app.rename(columns={c: f"N_{c}" for c in cols if c != "PLAYER_ID"})
    cand = pd.merge_asof(cand, prev, left_on="GAME_DATE", right_on="P_GAME_DATE", by="PLAYER_ID",
                         direction="backward", allow_exact_matches=False)
    cand = pd.merge_asof(cand, nxt[["PLAYER_ID", "N_GAME_DATE", "N_GAME_ID", "N_SEASON", "N_TEAM_ID"]],
                         left_on="GAME_DATE", right_on="N_GAME_DATE", by="PLAYER_ID", direction="forward")
    present = (cand["N_GAME_ID"] == cand["GAME_ID"]) & (cand["N_TEAM_ID"] == cand["TEAM_ID"])
    prev_here = (cand["P_SEASON"] == cand["SEASON"]) & (cand["P_TEAM_ID"] == cand["TEAM_ID"])
    prev_elsewhere = (cand["P_SEASON"] == cand["SEASON"]) & (cand["P_TEAM_ID"] != cand["TEAM_ID"])
    next_here = (cand["N_SEASON"] == cand["SEASON"]) & (cand["N_TEAM_ID"] == cand["TEAM_ID"])
    no_next = cand["N_SEASON"] != cand["SEASON"]
    # On the roster and not playing: between two games for this team (or before
    # his first of the season), or after his last one with no later team.
    cand["OUT"] = ~present & ((next_here & ~prev_elsewhere) | (no_next & prev_here))
    cand["PRESENT"] = present
    cand["DEF_MIN"] = cand["P_BASE_POST"]
    cand["SIG"] = cand["DEF_MIN"] >= SIGNIFICANT
    played_prev = cand["P_GAME_ID"] == cand["PREV_GAME_ID"]
    cand["NEW_OUT"] = cand["OUT"] & played_prev
    cand["RET"] = present & ~played_prev & cand["PREV_GAME_ID"].notna()
    cand["POS"] = cand["P_POSITION"].fillna("").str[-1:]
    # Games his team played since his last one for it (NaN: no earlier game for it this season).
    last_no = cand[["P_TEAM_ID", "P_GAME_ID"]].merge(
        t[["TEAM_ID", "GAME_ID", "TG_NO"]], left_on=["P_TEAM_ID", "P_GAME_ID"], right_on=["TEAM_ID", "GAME_ID"], how="left")["TG_NO"]
    cand["MISSED"] = np.where(prev_here, cand["TG_NO"].to_numpy() - last_no.to_numpy() - 1, np.nan)
    return cand


def team_out(cand: pd.DataFrame) -> pd.DataFrame:
    """Per team game: default minutes of the significant teammates who are out,
    newly out, back and available; in total and by position."""
    w = cand["DEF_MIN"].where(cand["SIG"], 0.0).fillna(0.0)
    c = cand.assign(OUT_SUM=w * cand["OUT"], NEW_OUT_SUM=w * cand["NEW_OUT"], RET_SUM=w * cand["RET"],
                    AVAIL_SUM=w * cand["PRESENT"])
    kinds = ("OUT", "AVAIL")
    for pos in POS:
        for k in kinds:
            c[f"{k}_{pos}"] = c[f"{k}_SUM"] * (c["POS"] == pos)
    sums = ["OUT_SUM", "NEW_OUT_SUM", "RET_SUM", "AVAIL_SUM", *[f"{k}_{pos}" for k in kinds for pos in POS]]
    return c.groupby(["TEAM_ID", "GAME_ID"], as_index=False)[sums].sum()


def dataset() -> pd.DataFrame:
    p, t = load()
    f = own_history(p)
    cand = roster(p, t)
    me = cand.loc[cand["PRESENT"], ["PLAYER_ID", "GAME_ID", "TG_NO", "DEF_MIN", "SIG", "RET", "POS", "MISSED"]]
    d = pd.concat([p[["PLAYER_ID", "GAME_ID", "SEASON", "GAME_DATE", "TEAM_ID", "PLAYER_NAME", "MIN"]], f], axis=1)
    d = d.merge(me, on=["PLAYER_ID", "GAME_ID"], how="left", validate="one_to_one")
    d = d.merge(team_out(cand), on=["TEAM_ID", "GAME_ID"], how="left", validate="many_to_one")
    # The team totals without his own share.
    ret = d["RET"].fillna(False).astype(bool)
    mine = d["DEF_MIN"].where(d["SIG"], 0.0).fillna(0.0)
    pick = lambda prefix: sum(d[f"{prefix}_{pos}"] * (d["POS"] == pos) for pos in POS)  # noqa: E731
    d["AVAIL_OTH"], d["AVAIL_POS_OTH"] = d["AVAIL_SUM"] - mine, pick("AVAIL") - mine
    d["RET_OTH"] = d["RET_SUM"] - mine * ret   # his own return is in MISSED
    d["OUT_POS"] = pick("OUT")
    # What his recent games looked like, so tonight reads as a change from them.
    d = d.sort_values(["PLAYER_ID", "GAME_DATE", "GAME_ID"], kind="stable").reset_index(drop=True)
    for c in ("OUT_SUM", "OUT_POS", "AVAIL_OTH", "AVAIL_POS_OTH"):
        d[f"{c}_L5"] = d.groupby("PLAYER_ID")[c].transform(lambda x: x.shift(1).rolling(5, min_periods=1).mean())
        d[f"D_{c}"] = d[c] - d[f"{c}_L5"]
    return d


# --- feature sets ----------------------------------------------------------------

PLAYER = ["BASE", "L1", "L3", "L5", "L10", "SD10", "MAX5", "MIN5", "SEASON_AVG", "SEASON_G", "TEAM_AVG", "TEAM_G",
          "CAREER_G", "REST", "HOME", "MISSED", "TG_NO",
          "TR_L1_L5", "TR_L3_L10", "TR_L5_SEASON", "TR_L3_TEAM", "SLOPE10", "EWM3"]
REPORT = ["OUT_SUM", "OUT_POS", "NEW_OUT_SUM", "RET_OTH", "AVAIL_OTH", "AVAIL_POS_OTH",
          "OUT_SUM_L5", "OUT_POS_L5", "AVAIL_OTH_L5", "AVAIL_POS_OTH_L5",
          "D_OUT_SUM", "D_OUT_POS", "D_AVAIL_OTH", "D_AVAIL_POS_OTH"]
SETS = {"player": PLAYER, "report": [*PLAYER, *REPORT]}


# --- models ----------------------------------------------------------------------

MODELS = {
    "ridge": lambda: make_pipeline(SimpleImputer(strategy="median", add_indicator=True), StandardScaler(), Ridge(alpha=10.0)),
    "hgb": lambda: HistGradientBoostingRegressor(learning_rate=0.05, max_iter=400, max_leaf_nodes=15, min_samples_leaf=100,
                                                 l2_regularization=1.0, random_state=0),
    "lightgbm": lambda: LGBMRegressor(n_estimators=600, learning_rate=0.03, num_leaves=15, min_child_samples=100,
                                      subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0,
                                      random_state=0, verbose=-1),
}
BLEND = ("hgb", "lightgbm")


def fit_predict(name: str, train: pd.DataFrame, test: pd.DataFrame, cols: list[str]) -> np.ndarray:
    """Every model learns the correction to the 60/40 default."""
    if name == "blend":
        return np.mean([fit_predict(k, train, test, cols) for k in BLEND], axis=0)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        model = MODELS[name]().fit(train[cols], train["MIN"] - train["BASE"])
        return np.clip(test["BASE"] + model.predict(test[cols]), 0, 48)


# --- scoring ---------------------------------------------------------------------

def rmse(y, p) -> float:
    return float(np.sqrt(np.mean((np.asarray(y, float) - np.asarray(p, float)) ** 2)))


def mae(y, p) -> float:
    return float(np.mean(np.abs(np.asarray(y, float) - np.asarray(p, float))))


def change(y, new, old, nights, n: int = 1000) -> str:
    """% change of the RMSE going old -> new, 95% interval over resampled nights."""
    y, new, old = (np.asarray(v, float) for v in (y, new, old))
    idx = np.unique(nights, return_inverse=True)[1]
    a, b = np.bincount(idx, weights=(y - new) ** 2), np.bincount(idx, weights=(y - old) ** 2)
    draw = np.random.default_rng(0).integers(0, len(a), (n, len(a)))
    lo, hi = np.percentile(100 * (np.sqrt(a[draw].sum(1) / b[draw].sum(1)) - 1), [2.5, 97.5])
    return f"{100 * (np.sqrt(a.sum() / b.sum()) - 1):+5.1f}% [{lo:+5.1f}, {hi:+5.1f}]"


def line(name: str, y, p, default, night, extra: str = "") -> None:
    print(f"  {name:<22} {rmse(y, p):6.3f} {mae(y, p):6.3f}   {change(y, p, default, night)}   {extra}")


def situations(test: pd.DataFrame) -> dict[str, np.ndarray]:
    shift = test["D_OUT_SUM"]
    masks = {"teammates newly out (30+ min more than his last 5)": shift >= 30,
             "15-30 more out": shift.between(15, 30, inclusive="left"),
             "about the same (-15..15)": shift.between(-15, 15, inclusive="neither"),
             "teammates back (15+ less out)": shift <= -15,
             "a 25+ min teammate is back tonight": test["RET_OTH"] >= 25,
             "he is back after missing 3+ team games": test["MISSED"] >= 3,
             "first 10 team games": test["TG_NO"] < 10}
    return {k: v.to_numpy() for k, v in masks.items()}


def main() -> None:
    d = dataset()
    d = d[(d["CAREER_G"] >= MIN_CAREER) & d["BASE"].notna()]
    *fit_seasons, val_season, test_season = sorted(d["SEASON"].unique())
    train, val, test = d[d["SEASON"].isin(fit_seasons)], d[d["SEASON"] == val_season], d[d["SEASON"] == test_season]
    print(f"train {fit_seasons}: {len(train):,} rows | validation {val_season}: {len(val):,} | test {test_season}: {len(test):,}")
    print("features: " + ", ".join(f"{k} {len(v)}" for k, v in SETS.items()))
    y, night = val["MIN"], val["GAME_DATE"].to_numpy()

    print(f"\n1. FEATURE SETS on validation ({val_season}), lightgbm: RMSE, mean miss, against the 60/40 default")
    line("last 5 alone", y, val["L5"], val["BASE"], night)
    line("60/40 default", y, val["BASE"], val["BASE"], night)
    by_set = {fset: fit_predict("lightgbm", train, val, cols) for fset, cols in SETS.items()}
    for fset, pr in by_set.items():
        line(fset, y, pr, val["BASE"], night)

    chosen = {}
    for label, fset in (("no report", "player"), ("perfect report", "report")):
        print(f"\n2. MODELS on validation, feature set '{fset}' ({label})")
        preds = {name: fit_predict(name, train, val, SETS[fset]) for name in [*MODELS, "blend"]}
        for name, pr in sorted(preds.items(), key=lambda kv: rmse(y, kv[1])):
            line(name, y, pr, val["BASE"], night)
        chosen[label] = (fset, min(preds, key=lambda k: rmse(y, preds[k])))

    print(f"\n3. TEST ({test_season}): the chosen pairs refitted on train + validation")
    both = pd.concat([train, val])
    y, night = test["MIN"], test["GAME_DATE"].to_numpy()
    line("last 5 alone", y, test["L5"], test["BASE"], night)
    line("60/40 default", y, test["BASE"], test["BASE"], night)
    final = {label: fit_predict(model, both, test, SETS[fset]) for label, (fset, model) in chosen.items()}
    for label, (fset, model) in chosen.items():
        line(label, y, final[label], test["BASE"], night, f"{model} on '{fset}'")
    print("  by situation: RMSE of 60/40 | no report | perfect report, and each against 60/40")
    for name, m in situations(test).items():
        print(f"    {name:<52} n={m.sum():>6,}  {rmse(y[m], test['BASE'][m]):.2f} | "
              + " | ".join(f"{rmse(y[m], final[k][m]):.2f}" for k in final)
              + "   " + "   ".join(change(y[m], final[k][m], test["BASE"][m], night[m]) for k in final))
    if "--save" in sys.argv:
        d.to_parquet(DATA / "minutes_dataset.parquet", index=False)


if __name__ == "__main__":
    main()
