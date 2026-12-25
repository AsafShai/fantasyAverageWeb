"""Accuracy of the player projections: each stat and minutes, against simple averages.

    uv run python -m model_stats_inference.research.accuracy.players leaks
    uv run python -m model_stats_inference.research.accuracy.players train 2025-26
    uv run python -m model_stats_inference.research.accuracy.players report 2025-26
    uv run python -m model_stats_inference.research.accuracy.players report 2026-27
    uv run python -m model_stats_inference.research.accuracy.players minutes

2026-27 is scored with the shipped models, which were trained before it began.
Earlier seasons are scored with models of the same recipe trained only on the
seasons before them (``train``).
"""

from __future__ import annotations

import sys
from types import SimpleNamespace

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import KFold, cross_val_predict

from .. import config, data, features
from ...serving.compiled_model import COMPILED_SUFFIX, compile_models, load_compiled_payload
from ...serving.reconcile import Reconciler
from ...training import absence
from ...training import config as tconfig
from ...training import reconcile
from .common import CACHE, SEASONS, TARGETS, load_games, mae, mae_change, mse_change, rmse

SHIPPED_SEASON = "2026-27"
BASELINES = {"season average": "AVG_SEASON", "last 10": "AVG_L10", "last 15": "AVG_L15"}


def feature_set(target: str) -> list[str]:
    import json
    return json.loads((tconfig.FEATURE_SETS_DIR / f"{target}.json").read_text())["features"]


# --- training on earlier seasons only ----------------------------------------

def matrix_for(seasons: list[str]) -> pd.DataFrame:
    """The training matrix, built from these seasons alone."""
    path = CACHE / f"matrix_{seasons[0]}_{seasons[-1]}.parquet"
    if path.exists():
        return absence.attach(pd.read_parquet(path))
    players, teams, _ = load_games()
    players = data.filter_players(players[players["SEASON"].isin(seasons)])
    teams = teams[teams["SEASON"].isin(seasons)]
    out = features.build_feature_matrix(players, data.build_team_allowed(teams), data.build_team_own(teams), data.load_bio())
    out.to_parquet(path)
    return absence.attach(out)


def models_dir(season: str):
    return tconfig.MODELS_DIR if season == SHIPPED_SEASON else CACHE / f"models_before_{season}"


def _fit(m: pd.DataFrame, t: str, out) -> SimpleNamespace:
    X, y = m[feature_set(t)], m[f"y_{t}"].astype(float)
    folds = KFold(n_splits=3, shuffle=True, random_state=0)
    p = np.clip(cross_val_predict(tconfig.make_model(), X, y, cv=folds), 0, None)
    joblib.dump({"target": t, "features": list(X.columns), "model": tconfig.make_model().fit(X, y),
                 "clip_at_zero": True, "metrics": {"rmse_mean": rmse(y, p)}}, out / f"{t}.joblib")
    return SimpleNamespace(oof_true=y.to_numpy(), oof_pred=p, oof_index=y.index.to_numpy())


def train(season: str) -> None:
    """The shipped recipe, fitted on the seasons before ``season``."""
    seasons = SEASONS[: SEASONS.index(season)]
    m = matrix_for(seasons)
    m = m[m["HISTORY_GAMES"] >= tconfig.MIN_HISTORY_GAMES]
    out = models_dir(season)
    out.mkdir(exist_ok=True)
    fitted = joblib.Parallel(n_jobs=-1)(joblib.delayed(_fit)(m, t, out) for t in TARGETS)
    oof = dict(zip(TARGETS, fitted))
    for t, r in oof.items():
        print(f"{season} {t}: trained on {len(r.oof_true):,} rows, shuffled 3-fold RMSE {rmse(r.oof_true, r.oof_pred):.3f}")
    joblib.dump(reconcile.build_reconciler(oof), out / "reconciler.joblib")
    compile_models(out)


# --- scoring -------------------------------------------------------------------

def predict(rows: pd.DataFrame, minutes: np.ndarray, directory) -> pd.DataFrame:
    """What LiveInference would serve for these rows at these minutes."""
    minutes = np.asarray(minutes, dtype=np.float64)
    out = {}
    for path in sorted(directory.glob(f"*{COMPILED_SUFFIX}")):
        payload = load_compiled_payload(path)
        cols = []
        for f in payload["features"]:
            if f == "T_MIN":
                cols.append(minutes)
            elif f.startswith("T_x_"):
                cols.append(minutes * rows[f[4:]].to_numpy(np.float64))
            else:
                cols.append(rows[f].to_numpy(np.float64))
        out[payload["target"]] = np.clip(payload["model"].predict(np.ascontiguousarray(np.column_stack(cols))), 0, None)
    rec = Reconciler.load(directory / "reconciler.joblib")
    fixed = rec.apply(np.column_stack([out[t] for t in rec.targets]))
    out.update({t: fixed[:, i] for i, t in enumerate(rec.targets)})
    return pd.DataFrame(out, index=rows.index)


def load_replay(season: str) -> pd.DataFrame:
    return pd.read_parquet(CACHE / f"replay_{season}.parquet")


def last5_minutes(rows: pd.DataFrame) -> np.ndarray:
    """The default minutes until December 2026: the average of his last 5 appearances."""
    return rows["AVG_L5_MIN"].round(1).to_numpy()


def mixed_minutes(rows: pd.DataFrame, season_weight: float = 0.4) -> np.ndarray:
    """Last 5 appearances mixed with his season average."""
    return ((1 - season_weight) * rows["AVG_L5_MIN"] + season_weight * rows["AVG_NOW_MIN"]).round(1).to_numpy()


def blend(rows: pd.DataFrame, stat: str) -> pd.Series:
    return 0.5 * rows[f"AVG_SEASON_{stat}"] + 0.5 * rows[f"AVG_L15_{stat}"]


def groups(rows: pd.DataFrame) -> dict[str, np.ndarray]:
    m = rows["AVG_L10_MIN"]
    return {
        "all": np.ones(len(rows), bool),
        "bench, under 15 min": m < 15, "rotation, 15-25": m.between(15, 25, inclusive="left"),
        "starters, 25-32": m.between(25, 32, inclusive="left"), "stars, 32+": m >= 32,
        "back-to-back": rows["REST"] == 1, "normal rest": rows["REST"].between(2, 4),
        "back after missing 1-4 team games": rows["MISSED"].between(1, 4),
        "back after missing 5+": rows["MISSED"] >= 5,
        "first 10 team games": rows["TEAM_GAME_NO"] < 10, "later": rows["TEAM_GAME_NO"] >= 10,
        "first 10 games after a trade": rows["GAMES_SINCE_TRADE"] < 10,
    }


def fmt(change: tuple[float, float, float]) -> str:
    return f"{change[0]:+5.1f}% [{change[1]:+5.1f}, {change[2]:+5.1f}]"


def report(season: str) -> None:
    rows = load_replay(season)
    night = rows["GAME_DATE"].to_numpy()
    served, known = predict(rows, last5_minutes(rows), models_dir(season)), predict(rows, rows["MIN"], models_dir(season))
    print(f"\n== {season}: {len(rows):,} player games, {len(np.unique(night))} nights, "
          f"{'shipped models' if season == SHIPPED_SEASON else 'same recipe, trained on earlier seasons'}")

    print("\nMINUTES: root-mean-square / mean miss")
    for name, p in {"served (last 5)": last5_minutes(rows), **{n: rows[f"{c}_MIN"] for n, c in BASELINES.items()},
                    "50/50 season + last 15": blend(rows, "MIN")}.items():
        print(f"  {name:<24} {rmse(rows['MIN'], p):.2f} / {mae(rows['MIN'], p):.2f}   served against it: "
              f"{fmt(mse_change(rows['MIN'], last5_minutes(rows), p, night))}")

    print("\nBEFORE THE GAME (minutes guessed): root-mean-square miss, and the model against each baseline")
    print(f"  {'stat':<5} {'model':>6} {'mean miss':>9} {'season':>7} {'last10':>7} {'last15':>7} {'blend':>7}   model vs blend, % RMSE   | % mean miss")
    for t in TARGETS:
        b = blend(rows, t)
        print(f"  {t:<5} {rmse(rows[t], served[t]):6.2f} {mae(rows[t], served[t]):9.2f} "
              + " ".join(f"{rmse(rows[t], rows[f'{c}_{t}']):7.2f}" for c in BASELINES.values())
              + f" {rmse(rows[t], b):7.2f}   {fmt(mse_change(rows[t], served[t], b, night))} | {fmt(mae_change(rows[t], served[t], b, night))}")

    print("\nREAL MINUTES KNOWN (how the model card and Boom or Bust use it), against per-minute averages x real minutes")
    for t in TARGETS:
        rate = {n: rows[f"{c}_{t}"] / rows[f"{c}_MIN"] * rows["MIN"] for n, c in BASELINES.items()}
        rate["blend"] = blend(rows, t) / blend(rows, "MIN") * rows["MIN"]
        best = min(rate, key=lambda n: rmse(rows[t], rate[n]))
        print(f"  {t:<5} {rmse(rows[t], known[t]):6.2f}  best baseline {best:<15} {rmse(rows[t], rate[best]):6.2f}   "
              f"{fmt(mse_change(rows[t], known[t], rate[best], night))}   bias {np.mean(known[t] - rows[t]):+.3f}")

    print("\nBY GROUP, before the game: model against the 50/50 blend, % RMSE; bias = projected minus real")
    for name, mask in groups(rows).items():
        r, s = rows[mask], served[mask]
        if len(r) < 100:
            print(f"  {name:<34} only {len(r)} games")
            continue
        n = r["GAME_DATE"].to_numpy()
        every = np.mean([100 * (rmse(r[t], s[t]) / rmse(r[t], blend(r, t)) - 1) for t in TARGETS])
        print(f"  {name:<34} n={len(r):>6,}  PTS {rmse(r['PTS'], s['PTS']):.2f}, {fmt(mse_change(r['PTS'], s['PTS'], blend(r, 'PTS'), n))}"
              f"  bias {np.mean(s['PTS'] - r['PTS']):+.2f}   all ten stats {every:+.1f}%   "
              f"minutes miss {rmse(r['MIN'], last5_minutes(r)):.2f} (blend {rmse(r['MIN'], blend(r, 'MIN')):.2f}), "
              f"bias {np.mean(last5_minutes(r) - r['MIN']):+.1f}")


def minutes() -> None:
    """The better default minutes: the weight is chosen on 2024-25 and 2025-26,
    then the choice is scored once on 2026-27, on minutes and on every stat."""
    for season in ("2024-25", "2025-26"):
        rows = load_replay(season)
        print(season, "minutes miss by weight on the season average:",
              {w: round(rmse(rows["MIN"], mixed_minutes(rows, w)), 3) for w in (0, .2, .3, .4, .5, .6, 1)})
    for season in ("2025-26", SHIPPED_SEASON):
        rows = load_replay(season)
        night, directory = rows["GAME_DATE"].to_numpy(), models_dir(season)
        old_min, new_min = last5_minutes(rows), mixed_minutes(rows)
        old, new = predict(rows, old_min, directory), predict(rows, new_min, directory)
        print(f"\n{season}: 60% last 5 + 40% season against last 5 alone (% change of the miss, negative is better)")
        print(f"  {'':<5} {'before':>6} {'after':>6}   root-mean-square           mean miss                  after, against the 50/50 averages")
        for t in ["MIN", *TARGETS]:
            y = rows[t]
            o, w = (old_min, new_min) if t == "MIN" else (old[t], new[t])
            print(f"  {t:<5} {rmse(y, o):6.3f} {rmse(y, w):6.3f}   {fmt(mse_change(y, w, o, night))}   "
                  f"{fmt(mae_change(y, w, o, night))}   {fmt(mse_change(y, w, blend(rows, t), night))}")
        for name, mask in groups(rows).items():
            r = rows[mask]
            if len(r) > 100:
                print(f"  {name:<34} n={len(r):>6,}  minutes {fmt(mse_change(r['MIN'], new_min[mask], old_min[mask], night[mask]))}"
                      f"   PTS {fmt(mse_change(r['PTS'], new['PTS'][mask], old['PTS'][mask], night[mask]))}")


# --- leak checks ---------------------------------------------------------------

def leaks() -> None:
    """Rewrite everything that happened on and after one night; whatever is known
    before that night's games must not move."""
    players, teams, _ = load_games()
    keep = SEASONS[:4]
    players = data.filter_players(players[players["SEASON"].isin(keep)]).reset_index(drop=True)
    teams = teams[teams["SEASON"].isin(keep)].reset_index(drop=True)
    cut = pd.Timestamp("2026-01-15")
    bio = data.load_bio()
    build = lambda p, t: features.build_feature_matrix(p, data.build_team_allowed(t), data.build_team_own(t), bio)  # noqa: E731
    a = build(players, teams)
    p2, t2 = players.copy(), teams.copy()
    late_p, late_t = p2["GAME_DATE"] >= cut, t2["GAME_DATE"] >= cut
    p2.loc[late_p, [*config.TARGETS, "OREB", "DREB", "FG3A", "TOV", "PF", "PLUS_MINUS"]] += 50
    t2.loc[late_t, ["PTS", "REB", "AST", "STL", "BLK", "FG3M", "FG_PCT", "FGA", "FTA", "TOV"]] += 50
    b = build(p2, t2)
    known = a["GAME_DATE"] <= cut
    cols = features.feature_columns(a)
    same = [np.array_equal(a.loc[known, c], b.loc[known, c], equal_nan=True) for c in cols]
    print(f"{int(known.sum()):,} rows up to and including {cut.date()}, {len(cols)} features: "
          f"{sum(same)} unchanged, moved: {[c for c, s in zip(cols, same) if not s]}")
    after = a["GAME_DATE"] > cut
    moved = sum(not np.array_equal(a.loc[after, c], b.loc[after, c], equal_nan=True) for c in cols)
    print(f"control, rows after that night: {moved} features moved")

    # The replay's rows against the training matrix's: does serving see what training saw?
    r = load_replay("2025-26")
    j = r.merge(a, on=["PLAYER_ID", "GAME_ID"], suffixes=("", "_train"))
    diff = {}
    for c in {f for t in TARGETS for f in feature_set(t)}:
        x, y = j[c].to_numpy(float), j[f"{c}_train"].to_numpy(float)
        diff[c] = np.mean(~(np.isclose(x, y, rtol=1e-6, atol=1e-6) | (np.isnan(x) & np.isnan(y))))
    print("served rows differing from training rows, worst features:",
          pd.Series(diff).sort_values(ascending=False).head(12).round(4).to_dict())


def main() -> None:
    what, seasons = sys.argv[1], sys.argv[2:]
    if what == "leaks":
        leaks()
    elif what == "minutes":
        minutes()
    for season in seasons:
        {"train": train, "report": report}[what](season)


if __name__ == "__main__":
    main()
