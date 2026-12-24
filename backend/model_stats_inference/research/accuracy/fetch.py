"""Download what the accuracy backtest needs, once, into a cache outside the repo.

    uv run python -m model_stats_inference.research.accuracy.fetch games 2022-23 2023-24 ...
    LEAGUE_ID=... uv run python -m model_stats_inference.research.accuracy.fetch league 2026 2027

Public ESPN endpoints only, one request at a time with a pause between them.
``games`` takes about 5 minutes a season (one request a game) and resumes by
month. ``league`` reads the league's daily lineups (view=mRoster, one request a
day; no team or manager names are kept).
"""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import date

import httpx
import polars as pl

from ...espn import client, games
from .common import CACHE

FANTASY = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons"
STAT_IDS = {"40": "min", "42": "gp", "13": "fgm", "14": "fga", "15": "ftm", "16": "fta", "17": "three_pm",
            "6": "reb", "3": "ast", "2": "stl", "1": "blk", "0": "pts"}
LAST_PERIOD = 174


def fetch_games(season: str) -> None:
    """Box scores by month, plus who started. The running month is refetched."""
    this_month = date.today().strftime("%Y%m")
    status: list[dict] = []
    summary = client.game_summary

    def with_status(event_id: str) -> dict:
        s = summary(event_id)
        for block in s["boxscore"]["players"]:
            for a in block["statistics"][0]["athletes"]:
                if "id" in a.get("athlete", {}):
                    status.append({"GAME_ID": str(event_id), "TEAM_ID": int(block["team"]["id"]),
                                   "PLAYER_ID": int(a["athlete"]["id"]), "STARTER": bool(a.get("starter")),
                                   "DNP": bool(a.get("didNotPlay")), "REASON": str(a.get("reason") or "")})
        return s

    client.game_summary = with_status
    try:
        for month in games.season_months(season):
            path = CACHE / f"espn_{month}_players.parquet"
            if month > this_month or (path.exists() and month < this_month):
                continue
            status.clear()
            players, teams = games.fetch_month(month)
            if players.is_empty():
                continue
            pl.DataFrame(status).write_parquet(CACHE / f"espn_{month}_status.parquet")
            teams.write_parquet(CACHE / f"espn_{month}_teams.parquet")
            players.write_parquet(path)
            print(f"{month}: {teams.height // 2} games", flush=True)
    finally:
        client.game_summary = summary


def fetch_league(year: int) -> None:
    """The league's lineups on every finished day, its final standings and the NBA schedule."""
    league = f"{FANTASY}/{year}/segments/0/leagues/{int(os.environ['LEAGUE_ID'])}"
    http = httpx.Client(timeout=60, follow_redirects=True)

    def get(url: str, params: list[tuple[str, str]]) -> dict:
        for wait in (0, 3, 10, 30):
            time.sleep(wait)
            try:
                r = http.get(url, params=params)
                r.raise_for_status()
                return r.json()
            except (httpx.HTTPError, ValueError) as e:
                error = e
        raise SystemExit(f"{url} keeps failing: {type(error).__name__}")

    info = get(league, [("view", "mTeam"), ("view", "mStandings")])
    (CACHE / f"league_{year}_final.json").write_text(json.dumps(
        {t["id"]: {k: t.get(k) for k in ("valuesByStat", "rankCalculatedFinal", "points")} for t in info["teams"]}))
    pro = get(f"{FANTASY}/{year}", [("view", "proTeamSchedules_wl")])
    pl.DataFrame([{"team": t["id"], "period": int(p), "date": g["date"]}
                  for t in pro["settings"]["proTeams"]
                  for p, day in (t.get("proGamesByScoringPeriod") or {}).items() for g in day],
                 ).write_parquet(CACHE / f"schedule_{year}.parquet")
    rows = []
    last = min(LAST_PERIOD, int(info["status"]["latestScoringPeriod"]) - 1)
    for period in range(1, last + 1):
        for team in get(league, [("view", "mRoster"), ("scoringPeriodId", str(period))])["teams"]:
            for entry in team["roster"]["entries"]:
                line = next((s.get("stats") or {} for s in entry["playerPoolEntry"]["player"].get("stats") or []
                             if s.get("statSplitTypeId") == 5 and s.get("statSourceId") == 0
                             and s.get("scoringPeriodId") == period), {})
                rows.append({"period": period, "team": team["id"], "player": entry["playerId"],
                             "slot": entry["lineupSlotId"],
                             **{name: float(line.get(i) or 0) for i, name in STAT_IDS.items()}})
        time.sleep(0.3)
    pl.DataFrame(rows).write_parquet(CACHE / f"league_{year}_days.parquet")
    print(f"league {year}: {last} days, {len(rows):,} lineup rows")


def main() -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    kind, names = sys.argv[1], sys.argv[2:]
    for name in names:
        fetch_games(name) if kind == "games" else fetch_league(int(name))


if __name__ == "__main__":
    main()
