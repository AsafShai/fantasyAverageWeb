"""Backtest the standings estimator on the league's own seasons.

    uv run python -m model_stats_inference.research.accuracy.standings

The daily team totals the estimator reads from the database are rebuilt from the
league's daily lineups on ESPN's public API (fetch.py), including the per-slot
games limit; the rebuilt 2025-26 totals equal ESPN's final ones to the digit.
2025-26 is scored against how it ended. 2026-27 is still running, so there the
target is each team's total on the last cached day.
"""

from __future__ import annotations

import json
import logging
import os
import sys
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
import polars as pl

os.environ.setdefault("SEASON_ID", "2026")
os.environ.setdefault("LEAGUE_ID", "1")

from app.fantsy_estimator import FantasyEstimator  # noqa: E402
from app.fantsy_estimator.estimation import WindowEstimator  # noqa: E402
from app.fantsy_estimator.output_tables.column_names import OutputColumnNames  # noqa: E402
from app.services.slot_games_estimator import SlotGamesEstimator  # noqa: E402
from app.utils.roster_slots import SLOT_CAPS  # noqa: E402

from .common import CACHE  # noqa: E402

SUMS = ["fgm", "fga", "ftm", "fta", "three_pm", "reb", "ast", "stl", "blk", "pts"]
CATS = ["fg_pct", "ft_pct", "three_pm", "reb", "ast", "stl", "blk", "pts"]
SLOT_ID = {0: "PG", 1: "SG", 2: "SF", 3: "PF", 4: "C", 5: "G", 6: "F", 11: "UTIL"}
N_BOOT = 2000


def load_season(year: int) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """(cumulative team totals per day, cumulative games per slot per day, NBA schedule)."""
    d = pd.read_parquet(CACHE / f"league_{year}_days.parquet")
    used = d[d["slot"].isin(SLOT_ID) & (d["gp"] > 0)].copy()
    used["slot"] = used["slot"].map(SLOT_ID)
    # A slot stops counting on the day after it reaches its limit.
    day = used.groupby(["team", "slot", "period"]).size().rename("n").reset_index()
    day["before"] = day.groupby(["team", "slot"])["n"].cumsum() - day["n"]
    day["counts"] = day["before"] < day["slot"].map(SLOT_CAPS)
    used = used.merge(day[["team", "slot", "period", "counts"]], on=["team", "slot", "period"])
    used = used[used["counts"]]
    periods = range(1, int(d["period"].max()) + 1)
    index = pd.MultiIndex.from_product([sorted(d["team"].unique()), periods], names=["team", "period"])
    totals = used.groupby(["team", "period"])[["gp", *SUMS]].sum().reindex(index, fill_value=0.0)
    slots = used.groupby(["team", "period", "slot"]).size().unstack(fill_value=0).reindex(index, fill_value=0)
    return (totals.groupby("team").cumsum(), slots.groupby("team").cumsum(),
            pd.read_parquet(CACHE / f"schedule_{year}.parquet"))


def with_pct(df: pd.DataFrame) -> pd.DataFrame:
    return df.assign(fg_pct=100 * df["fgm"] / df["fga"], ft_pct=100 * df["ftm"] / df["fta"])


def roto(df: pd.DataFrame) -> pd.DataFrame:
    """Roto points per category (best = number of teams, ties share)."""
    return with_pct(df)[CATS].rank(method="average")


def snapshot(totals: pd.DataFrame, day: int) -> pl.DataFrame:
    """team_daily_snapshot as it stood after ``day``."""
    s = with_pct(totals.reset_index()).rename(columns={"team": "team_id", "period": "scoring_period_id"})
    s = s[(s["scoring_period_id"] <= day) & (s["gp"] > 0)].fillna(0.0)
    s = s.assign(id=range(len(s)), team_name=s["team_id"].map("T{}".format), created_at=datetime(2026, 1, 1),
                 date=[datetime(2025, 10, 20).date() + timedelta(days=int(p)) for p in s["scoring_period_id"]])
    return pl.from_pandas(s)


def projected_games(slots: pd.DataFrame, schedule: pd.DataFrame, day: int, last: int) -> tuple[pl.DataFrame, float]:
    now = slots.xs(day, level="period")
    played = schedule[schedule["period"] <= day]
    pace = len(played) / 30
    df = now.reset_index().rename(columns={"team": "team_id"})
    df = df.assign(team_name=df["team_id"].map("T{}".format), nba_avg_pace=pace,
                   nba_game_days_elapsed=played["period"].nunique(),
                   nba_game_days_remaining=schedule[schedule["period"].between(day + 1, last)]["period"].nunique())
    return SlotGamesEstimator().estimate(pl.from_pandas(df)), pace


def rates(totals: pd.DataFrame, day: int) -> dict[str, pd.DataFrame]:
    """Per-game rates known after ``day``: the simple baselines."""
    now = totals.xs(day, level="period")

    def recent(k: int) -> pd.DataFrame:
        out = {}
        for team, g in totals.groupby("team"):
            g = g.droplevel("team").loc[:day]
            days = g.index[g["gp"].diff().fillna(g["gp"]) > 0]
            before = days[-k - 1] if len(days) > k else None
            delta = g.loc[day] - (g.loc[before] if before is not None else 0)
            out[team] = delta[SUMS] / delta["gp"]
        return pd.DataFrame(out).T
    season = now[SUMS].div(now["gp"], axis=0)
    l10, l15 = recent(10), recent(15)
    return {"season avg": season, "last 10 days": l10, "last 15 days": l15, "50/50 blend": 0.5 * season + 0.5 * l15}


def backtest(year: int, days: list[int], last: int) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """(roto points per method, z of the category totals, rank probabilities)."""
    totals, slots, schedule = load_season(year)
    end = totals.xs(last, level="period")
    truth = roto(end).sum(axis=1)
    truth_cat = with_pct(end)[CATS]
    whole = last >= 174
    points, zs, probs = [], [], []
    for day in days:
        now = totals.xs(day, level="period")
        proj, pace = projected_games(slots, schedule, day, last)
        est = FantasyEstimator()
        if not whole:     # no season end yet: judge the per-game projection on the games really played
            proj = pl.DataFrame({"team_id": list(end.index), "proj_total": end["gp"].to_list()})
        np.random.seed(0)
        pred, ranking, prob = (f.to_pandas().set_index("team_id") for f in est.estimate(snapshot(totals, day), pace, proj))
        prob["prob"] = prob["prob"].astype(float)
        gp = proj.to_pandas().set_index("team_id")["proj_total"]
        left = (gp - now["gp"]).clip(lower=0)
        table = {"estimator (simulated)": ranking["total_expected_pts"], "standings today": roto(now).sum(axis=1)}
        finals = pd.DataFrame({c: pred[OutputColumnNames.EstimatedFinal.for_stat(c)] for c in CATS})
        table["estimator (point)"] = finals.rank().sum(axis=1)
        for name, rate in rates(totals, day).items():
            table[name] = roto(now[SUMS] + rate.mul(left, axis=0)).sum(axis=1)
        for name, p in table.items():
            points += [{"day": day, "team": t, "method": name, "pred": p[t], "true": truth[t]} for t in truth.index]
        for c in CATS:
            sd = np.sqrt(pred[OutputColumnNames.Variance.for_stat(c)].astype(float))
            zs += [{"day": day, "team": t, "cat": c, "z": (truth_cat[c][t] - finals[c][t]) / sd[t],
                    "sd": sd[t], "mean": finals[c][t], "err": truth_cat[c][t] - finals[c][t],
                    "gp_err": end["gp"][t] - gp[t]} for t in truth.index if sd[t] > 0]
        place = truth.rank(ascending=False, method="min")
        prob = prob.reset_index()
        prob["day"], prob["place"] = day, prob["team_id"].map(place)
        probs.append(prob)
    return pd.DataFrame(points), pd.DataFrame(zs), pd.concat(probs)


def phase(day: pd.Series, last: int) -> pd.Series:
    return pd.cut(day / last, [0, .25, .5, .75, 1], labels=["1st quarter", "2nd", "3rd", "4th"])


def team_interval(err: pd.DataFrame) -> tuple[float, float]:
    """95% interval of a mean, resampling teams: one team's dates repeat the same story."""
    m = err.groupby("team")["d"].mean().to_numpy()
    draw = np.random.default_rng(0).integers(0, len(m), (N_BOOT, len(m)))
    return tuple(np.percentile(m[draw].mean(1), [2.5, 97.5]))


def report(year: int, days: list[int], last: int) -> None:
    points, zs, probs = backtest(year, days, last)
    points["err"] = (points["pred"] - points["true"]).abs()
    points["phase"] = phase(points["day"], last)
    print(f"\n== {year - 1}-{str(year)[2:]}: {len(days)} dates, {points['team'].nunique()} teams, target day {last}")
    print("Mean miss in final roto points:")
    t = points.pivot_table("err", "method", "phase", observed=True)
    t["all"] = points.groupby("method")["err"].mean()
    print(t.sort_values("all").round(2).to_string())
    points["sq"] = points["err"] ** 2
    print("Root-mean-square miss:", (points.groupby("method")["sq"].mean() ** .5).round(2).to_dict())
    wide = points.pivot_table("err", ["day", "team"], "method")
    for m in wide.columns:
        if m != "estimator (simulated)":
            d = (wide["estimator (simulated)"] - wide[m]).rename("d").reset_index()
            lo, hi = team_interval(d)
            print(f"  estimator minus {m:<22} {d['d'].mean():+.2f}  [{lo:+.2f}, {hi:+.2f}]")
    zs["phase"] = phase(zs["day"], last)
    gp = zs.drop_duplicates(["day", "team"])
    print("Games projection, actual minus projected, by phase:",
          gp.groupby("phase", observed=True)["gp_err"].agg(["mean", lambda g: g.abs().mean()]).round(1).to_numpy().tolist())
    print("Spread of the category totals (1.00 = right width; 80% range should hold 80%):")
    s = zs.groupby("phase", observed=True)["z"]
    print(pd.DataFrame({"RMS z": s.apply(lambda z: np.sqrt((z ** 2).mean())), "mean z": s.mean(),
                        "in 50%": s.apply(lambda z: (z.abs() < .6745).mean()),
                        "in 80%": s.apply(lambda z: (z.abs() < 1.2816).mean())}).round(2).to_string())
    print(zs.groupby("cat")["z"].agg([("RMS z", lambda z: np.sqrt((z ** 2).mean())), ("mean z", "mean")]).round(2).T.to_string())
    n = points["team"].nunique()
    probs["phase"] = phase(probs["day"], last)
    probs = probs.sort_values(["day", "team_id", "rank"])
    probs["cum"] = probs.groupby(["day", "team_id"])["prob"].cumsum()
    probs["hit"] = (probs["place"] <= probs["rank"]).astype(float)
    rps = probs.groupby("phase", observed=True).apply(
        lambda g: pd.Series({"model": ((g["cum"] - g["hit"]) ** 2).mean() * n,
                             "no-skill": ((g["rank"] / n - g["hit"]) ** 2).mean() * n}), include_groups=False)
    print("Finishing-place probabilities, ranked probability score (lower is better):")
    print(rps.round(3).to_string())
    top = probs[probs["rank"].isin([1, 3, 6])]
    print("Stated chance of finishing in the top 1 / 3 / 6 against how often it happened:")
    bins = pd.cut(top["cum"], [-.001, .05, .2, .4, .6, .8, .95, 1.001])
    print(top.groupby(bins, observed=True).agg(n=("hit", "size"), said=("cum", "mean"), happened=("hit", "mean")).round(2).to_string())


def main() -> None:
    logging.disable(logging.INFO)
    final = json.loads((CACHE / "league_2026_final.json").read_text())
    totals, _, _ = load_season(2026)
    end = totals.xs(174, level="period")
    off = max(abs(end.loc[int(t), s] - v["valuesByStat"][i]) for t, v in final.items()
              for s, i in (("gp", "42"), ("pts", "0"), ("reb", "6"), ("fga", "14")))
    print(f"rebuilt 2025-26 totals against ESPN's final ones: largest difference {off:g}")
    years = sys.argv[1:] or ["2026", "2027"]
    if "2026" in years:
        report(2026, list(range(16, 172, 8)), 174)
    if "2027" in years:
        report(2027, list(range(14, 60, 5)), 65)


if __name__ == "__main__":
    main()
