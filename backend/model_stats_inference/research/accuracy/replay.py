"""Replay a season night by night through the production feature store.

    uv run python -m model_stats_inference.research.accuracy.replay 2025-26

For every line played that night it saves the feature row production would have
assembled that morning (the store holds only earlier nights), plus the plain
averages used as baselines and the tags the report breaks results down by.
No model runs here, so one replay serves any set of models (see players.py).
"""

from __future__ import annotations

import sys
import time

import numpy as np
import pandas as pd
import polars as pl

from .. import config
from ...serving import featurize, nightly
from ...serving.errors import InsufficientHistoryError, UnknownPlayerError
from ...serving.feature_store import FeatureStore
from ...serving.inference import LiveInference, PredictionRequest
from ...training import absence
from .common import CACHE, TARGETS, load_games

STATS = [*TARGETS, "MIN"]


def _pl(df: pd.DataFrame) -> pl.DataFrame:
    return pl.from_pandas(df.reset_index(drop=True)).with_columns(pl.col("GAME_DATE").cast(pl.Date))


def baselines(players: pd.DataFrame) -> pd.DataFrame:
    """Averages over each player's earlier appearances (every game he played, so
    no 5-minute gate), shifted one game: this season, last 5 / 10 / 15, and
    his career in the data. A season average needs a game this season; until
    then it is the career one, which is what a person would fall back on."""
    df = players.sort_values(["PLAYER_ID", "GAME_DATE"], kind="stable")
    by, by_season = df["PLAYER_ID"], [df["PLAYER_ID"], df["SEASON"]]
    out = {"PLAYER_ID": df["PLAYER_ID"], "GAME_ID": df["GAME_ID"]}
    for s in STATS:
        prior = df[s].astype(float).groupby(by).shift(1)
        in_season = df[s].astype(float).groupby(by_season).shift(1)
        career = prior.groupby(by).transform(lambda x: x.expanding().mean())
        season = in_season.groupby(by_season).transform(lambda x: x.expanding().mean())
        out[f"AVG_CAREER_{s}"] = career
        out[f"AVG_SEASON_{s}"] = season.fillna(career)
        for k in (5, 10, 15):
            out[f"AVG_L{k}_{s}"] = prior.groupby(by).transform(lambda x: x.rolling(k, min_periods=1).mean())
    # The season average as the minutes default reads it: over the season of his
    # latest game, so on opening night it is last season's, not his career's.
    so_far = df["MIN"].astype(float).groupby(by_season).transform(lambda x: x.expanding().mean())
    out["AVG_NOW_MIN"] = so_far.groupby(by).shift(1)
    out["SEASON_GAMES"] = df.groupby(by_season).cumcount()
    return pd.DataFrame(out)


def tags(players: pd.DataFrame, teams: pd.DataFrame, status: pd.DataFrame) -> pd.DataFrame:
    """What was known before the game: team games missed since his last one,
    days of rest, and games since he changed teams within the season."""
    df = players.sort_values(["PLAYER_ID", "GAME_DATE"], kind="stable").copy()
    t = teams.sort_values(["TEAM_ID", "GAME_DATE"])
    t = t.assign(TEAM_NO=t.groupby(["TEAM_ID", "SEASON"]).cumcount())
    df = df.merge(t[["TEAM_ID", "GAME_ID", "TEAM_NO"]], on=["TEAM_ID", "GAME_ID"], how="left")
    g = df.groupby(["PLAYER_ID", "SEASON"])
    same_team = g["TEAM_ID"].shift(1) == df["TEAM_ID"]
    df["MISSED"] = np.where(same_team, df["TEAM_NO"] - g["TEAM_NO"].shift(1) - 1, np.nan)
    df["REST"] = df.groupby("PLAYER_ID")["GAME_DATE"].diff().dt.days
    first_team = g["TEAM_ID"].transform("first")
    moved = df["TEAM_ID"] != first_team
    df["GAMES_SINCE_TRADE"] = np.where(moved, moved.groupby([df["PLAYER_ID"], df["SEASON"]]).cumsum() - 1, np.nan)
    s = status.drop_duplicates(["PLAYER_ID", "GAME_ID"])[["PLAYER_ID", "GAME_ID", "STARTER"]]
    df = df.merge(s, on=["PLAYER_ID", "GAME_ID"], how="left")
    # Whether he started is only known shortly before tip-off, so the models and
    # rules here never use tonight's, only his last game's.
    df["STARTED_LAST"] = df.groupby("PLAYER_ID")["STARTER"].shift(1).astype(float)
    df["TEAM_GAME_NO"] = df["TEAM_NO"]
    return df[["PLAYER_ID", "GAME_ID", "MISSED", "REST", "GAMES_SINCE_TRADE", "STARTER", "STARTED_LAST", "TEAM_GAME_NO"]]


def replay(season: str, players: pd.DataFrame, teams: pd.DataFrame) -> pd.DataFrame:
    now = players[players["SEASON"] == season]
    start = now["GAME_DATE"].min()
    hist = players[(players["GAME_DATE"] < start) & (players["MIN"] >= config.MIN_MINUTES)]
    hist = nightly.drop_stale_players(_pl(hist), start.date())
    old_teams = _pl(teams[teams["GAME_DATE"] < start])
    store = FeatureStore.build(hist, featurize.build_team_allowed(old_teams), featurize.build_team_own(old_teams))
    assemble = LiveInference(store)._assemble_row
    rows, t0 = [], time.time()
    nights = sorted(now["GAME_DATE"].unique())
    for i, night in enumerate(nights):
        lines = nightly.attach_positions(store, _pl(now[now["GAME_DATE"] == night]))
        night_teams = _pl(teams[teams["GAME_DATE"] == night])
        allowed = featurize.build_team_allowed(night_teams)
        opp = dict(zip(zip(allowed["GAME_ID"], allowed["TEAM_ID"]), allowed["OPP_TEAM_ID"]))
        for r in lines.iter_rows(named=True):
            o = opp[(r["GAME_ID"], r["TEAM_ID"])]
            try:
                state = store.get_player_state(int(r["PLAYER_ID"]))
            except (InsufficientHistoryError, UnknownPlayerError):
                continue
            if store.players["GAME_DATE"].max() >= pd.Timestamp(night).date():
                raise AssertionError("leak: the store already holds this night")
            req = PredictionRequest(int(r["PLAYER_ID"]), o, "vs" in r["MATCHUP"], pd.Timestamp(night), float(r["MIN"]),
                                    absence.by_game().get((int(r["PLAYER_ID"]), str(r["GAME_ID"]))))
            rows.append({"PLAYER_ID": r["PLAYER_ID"], "GAME_ID": r["GAME_ID"], "OPP": o,
                         **assemble(state, store.get_team_state(state.team_id), store.get_team_state(o), req)})
        store.update_with_nightly_results(lines.filter(pl.col("MIN") >= config.MIN_MINUTES), night_teams)
        if (i + 1) % 40 == 0:
            print(f"{season}: {i + 1}/{len(nights)} nights, {time.time() - t0:.0f}s", flush=True)
    feats = pd.DataFrame(rows).rename(columns={"MIN": "F_MIN"})
    keep = ["PLAYER_ID", "GAME_ID", "SEASON", "GAME_DATE", "PLAYER_NAME", "TEAM_ID", *STATS]
    return now[keep].merge(feats, on=["PLAYER_ID", "GAME_ID"], how="inner")


def main() -> None:
    players, teams, status = load_games()
    base, tag = baselines(players), tags(players, teams, status)
    for season in sys.argv[1:]:
        out = replay(season, players, teams)
        for extra in (base, tag):
            out = out.merge(extra, on=["PLAYER_ID", "GAME_ID"], how="left", validate="one_to_one")
        out.to_parquet(CACHE / f"replay_{season}.parquet", index=False)
        print(f"{season}: {len(out):,} lines of {(players['SEASON'] == season).sum():,} played", flush=True)


if __name__ == "__main__":
    main()
