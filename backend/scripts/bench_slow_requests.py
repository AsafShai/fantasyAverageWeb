"""How long a visitor waits, measured against a fake ESPN with realistic delays.

Runs the real app in this process with every outgoing HTTP request answered by
a fake ESPN (fixed delay and realistic payload size per kind of request, ETag /
304 where ESPN supports them) and a clock the script can move. Nothing leaves
the machine and no database is used. The same script runs on the code before
and after a change:

    SEASON_ID=2027 LEAGUE_ID=1 DB_ENABLED=false PYTHONPATH=. python scripts/bench_slow_requests.py --out before.json
    ... change the code ...
    SEASON_ID=2027 LEAGUE_ID=1 DB_ENABLED=false PYTHONPATH=. python scripts/bench_slow_requests.py --out after.json
    python scripts/bench_slow_requests.py --compare before.json after.json

Rounds (ROUNDS below): the first visit after a restart, then every page again
after a gap without visits, with and without games on. Each page is visited,
background work is drained, the clock moves by the gap, and the page is
visited again: that visit is measured. ms is the visitor's wait, cpu the process
CPU spent by the time the response was complete, espn the ESPN requests
answered in that time (the time the fake spends building payloads is left out). The fake delays do not model Render's 0.15 CPU: the CPU column
costs about seven times as much wall time there.
"""

from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import hashlib
import json
import os
import random
import resource
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
UTC = dt.timezone.utc
SEASON = 2027
FIRST_DAY = dt.date(2026, 10, 20)
SEASON_DAYS = 174
N_PLAYERS = 1069
N_TEAMS = 12

# ESPN answer times in ms, by kind of request.
DELAYS = {
    "standings": 350, "players": 700, "cards": 900, "stats": 700, "league": 300, "schedule": 500,
    "rosters": 300, "roster-day": 350, "transactions": 250, "scoreboard": 250, "calendar": 400,
    "summary": 350, "nba-standings": 300, "season-types": 250, "depth-chart": 200, "directory": 500,
}

PLAYER = 1000 + 7  # a rostered player with a full game log
PAGES = {
    "home (rankings + teams + summary)": ["/api/rankings?order=asc", "/api/teams/", "/api/league/summary"],
    "league/activity": ["/api/league/activity"],
    "league/activity/latest": ["/api/league/activity/latest?limit=8"],
    "nba-players/{id}/games": [f"/api/nba-players/{PLAYER}/games"],
    "players last_7": ["/api/players/?page=1&limit=1200&time_period=last_7"],
    "players last_30": ["/api/players/?page=1&limit=1200&time_period=last_30"],
    "league/summary": ["/api/league/summary"],
    "matchups/today": ["/api/matchups/today"],
    "matchups/upcoming-dates": ["/api/matchups/upcoming-dates"],
    "teams/{id}/roster-day": ["/api/teams/1/roster-day"],
    "nba/scoreboard/values (tonight)": ["/api/nba/scoreboard/values?date={today}"],
    "nba/scoreboard/values (last night)": ["/api/nba/scoreboard/values?date={yesterday}"],
    "injuries/badges": ["/api/injuries/badges"],
}


# --- the clock ---------------------------------------------------------------

_real_monotonic = time.monotonic
_real_datetime = dt.datetime
_offset = 0.0


def _shifted_monotonic() -> float:
    return _real_monotonic() + _offset


def now() -> dt.datetime:
    return _real_datetime.now(UTC) + dt.timedelta(seconds=_offset)


class _Meta(type):
    def __instancecheck__(cls, obj):
        return isinstance(obj, _real_datetime)


class ShiftedDatetime(_real_datetime, metaclass=_Meta):
    @classmethod
    def now(cls, tz=None):
        moment = now()
        return moment.astimezone(tz) if tz else moment.replace(tzinfo=None)


def move_to(moment: dt.datetime) -> None:
    global _offset
    _offset += (moment - now()).total_seconds()


def install_clock() -> None:
    time.monotonic = _shifted_monotonic
    for name, module in list(sys.modules.items()):
        if name.startswith(("app.", "model_stats_inference")) and getattr(module, "datetime", None) is _real_datetime:
            module.datetime = ShiftedDatetime


# --- the fake ESPN -------------------------------------------------------------

rng = random.Random(7)
STAT_IDS = ("0", "1", "2", "3", "4", "5", "6", "11", "13", "14", "15", "16", "17", "18", "40", "42")


def _statline(games: int) -> dict:
    line = {sid: round(rng.random() * 10 * games, 2) for sid in STAT_IDS}
    line.update({str(i): round(rng.random(), 6) for i in range(43, 60)})
    line.update({"19": 0.47, "20": 0.8, "42": games, "40": 30.0 * games})
    return line


def _pid(i: int) -> int:
    return 1000 + i


def _name(i: int) -> str:
    return f"First{i} Last{i}"


def _pro_team(i: int) -> int:
    return i % 30 + 1


def _owner(i: int) -> int:
    return i % N_TEAMS + 1 if i < N_TEAMS * 14 else 0


def _slot(i: int) -> int:
    return (0, 1, 2, 3, 4, 5, 6, 11, 11, 11, 12, 12, 12, 13)[i // N_TEAMS] if i < N_TEAMS * 14 else 12


def _day(period: int) -> dt.date:
    return FIRST_DAY + dt.timedelta(days=period - 1)


def _games(day: dt.date) -> list[dict]:
    """Seven games a night, 7 to 10 pm ET, fourteen different teams by rotation."""
    index = (day - FIRST_DAY).days
    if not 0 <= index < SEASON_DAYS:
        return []
    out = []
    for g in range(7):
        home, away = (index * 14 + g * 2) % 30 + 1, (index * 14 + g * 2 + 1) % 30 + 1
        tip = _real_datetime.combine(day, dt.time(19 + g // 2, 30 * (g % 2)), ET)
        out.append({"id": 401900000 + index * 10 + g, "home": home, "away": away, "tip": tip, "period": index + 1})
    return out


def _state(game: dict) -> str:
    if now() < game["tip"]:
        return "pre"
    return "in" if now() < game["tip"] + dt.timedelta(minutes=150) else "post"


def _current_period() -> int:
    # ESPN rolls the period in its overnight run, about 3 am ET.
    return ((now().astimezone(ET) - dt.timedelta(hours=3)).date() - FIRST_DAY).days + 1


SETTINGS = {
    "scoringSettings": {"scoringItems": [{"statId": s, "isReverseItem": False} for s in (19, 20, 17, 3, 6, 2, 1, 0)]},
    "rosterSettings": {"rosterLocktimeType": "FIRSTGAME_SCORINGPERIOD"},
    "tradeSettings": {"deadlineDate": int(_real_datetime(2027, 2, 10, tzinfo=UTC).timestamp() * 1000)},
}


def _status() -> dict:
    period = _current_period()
    run = _real_datetime.combine(_day(period), dt.time(3, 5), ET)
    return {"firstScoringPeriod": 1, "latestScoringPeriod": period, "finalScoringPeriod": SEASON_DAYS,
            "standingsUpdateDate": int(run.timestamp() * 1000)}


def _teams() -> list[dict]:
    return [{"id": t, "name": f"Team {t}", "abbrev": f"T{t}"} for t in range(1, N_TEAMS + 1)]


def _standings() -> dict:
    period = _current_period()
    games = {t: g for g in _games(_day(period)) for t in (g["home"], g["away"])}
    teams = []
    for t in range(1, N_TEAMS + 1):
        entries = []
        for i in range(t - 1, N_TEAMS * 14, N_TEAMS):
            game = games.get(_pro_team(i))
            stats = []
            if game and _state(game) != "pre":
                minute = int((now() - game["tip"]).total_seconds() // 60)
                stats = [{"statSplitTypeId": 5, "statSourceId": 0, "scoringPeriodId": period,
                          "externalId": str(game["id"]),
                          "stats": {"0": min(minute, 150) // 8, "42": 1, "40": 20, "13": 4, "14": 9, "15": 1, "16": 2}}]
            entries.append({"lineupSlotId": _slot(i), "playerId": _pid(i), "playerPoolEntry": {"player": {
                "id": _pid(i), "fullName": _name(i), "proTeamId": _pro_team(i), "stats": stats}}})
        teams.append({
            "teamId": t, "rosterForCurrentScoringPeriod": {"entries": entries},
            "cumulativeScore": {"statBySlot": {str(s): {"statId": 42, "value": 10 + t, "limitExceeded": False,
                                                        "exceededOnScoringPeriod": 0} for s in (0, 1, 2, 3, 4, 5, 6, 11)}},
        })
    return {
        "seasonId": SEASON, "scoringPeriodId": period, "settings": SETTINGS, "status": _status(),
        "schedule": [{"teams": teams}],
        "teams": [{**t, "valuesByStat": {sid: period * 10 + t["id"] * int(sid) % 97 for sid in STAT_IDS}
                   | {"19": 0.45 + t["id"] / 1000, "20": 0.78 + t["id"] / 1000, "42": period * 6}} for t in _teams()],
    }


def _players(split: int) -> dict:
    return {"players": [{
        "id": _pid(i), "onTeamId": _owner(i), "status": "ONTEAM" if _owner(i) else "FREEAGENT",
        "ratings": {str(r): {"totalRating": rng.random() * 100, "positionalRanking": i} for r in range(4)},
        "player": {
            "id": _pid(i), "fullName": _name(i), "proTeamId": _pro_team(i), "injured": i % 9 == 0,
            "injuryStatus": "OUT" if i % 9 == 0 else "ACTIVE", "eligibleSlots": [i % 5, 5, 6, 11, 12, 13],
            "ownership": {"percentOwned": rng.random() * 100, "percentStarted": rng.random() * 100,
                          "date": int(now().timestamp() // 600)},
            "stats": [{"scoringPeriodId": 0, "statSplitTypeId": split, "statSourceId": 0, "seasonId": SEASON,
                       "stats": _statline(20)}],
        }} for i in range(N_PLAYERS)]}


def _cards() -> dict:
    at = int(_real_datetime(2026, 10, 15, tzinfo=UTC).timestamp() * 1000)
    players = []
    for i in range(N_PLAYERS):
        card = {"id": _pid(i), "player": {"id": _pid(i), "fullName": _name(i)}}
        if _owner(i):
            card["transactions"] = [{"id": f"draft-{i}", "type": "DRAFT", "status": "EXECUTED", "scoringPeriodId": 1,
                                     "processDate": at, "items": [{"type": "DRAFT", "playerId": _pid(i),
                                                                   "fromTeamId": 0, "toTeamId": _owner(i)}]}]
        elif i < 450:
            when = at + i * 6_000_000
            card["transactions"] = [
                {"id": f"add-{i}", "type": "FREEAGENT", "status": "EXECUTED", "processDate": when,
                 "items": [{"type": "ADD", "playerId": _pid(i), "fromTeamId": 0, "toTeamId": i % N_TEAMS + 1}]},
                {"id": f"drop-{i}", "type": "FREEAGENT", "status": "EXECUTED", "processDate": when + 500_000_000,
                 "items": [{"type": "DROP", "playerId": _pid(i), "fromTeamId": i % N_TEAMS + 1, "toTeamId": 0}]},
            ]
        players.append(card)
    return {"players": players}


def _stat_cards(ids: list[int]) -> dict:
    last = _current_period()
    return {"players": [{"id": pid, "player": {"stats": [
        {"seasonId": SEASON, "scoringPeriodId": p, "statSourceId": 0, "statSplitTypeId": 5,
         "externalId": str(401900000 + p * 10), "stats": _statline(1)}
        for p in range(1 + pid % 2, last, 2)]}} for pid in ids]}


def _pro_schedule() -> dict:
    by_team: dict[int, dict] = {t: {} for t in range(1, 31)}
    for period in range(1, SEASON_DAYS + 1):
        for g in _games(_day(period)):
            row = {"id": g["id"], "date": int(g["tip"].timestamp() * 1000), "homeProTeamId": g["home"],
                   "awayProTeamId": g["away"], "scoringPeriodId": period, "startTimeTBD": False}
            for t in (g["home"], g["away"]):
                by_team[t].setdefault(str(period), []).append(row)
    return {"settings": {"proTeams": [{"id": t, "abbrev": str(t), "proGamesByScoringPeriod": g}
                                      for t, g in by_team.items()]}}


def _rosters(period: int, full: bool, only: int | None = None) -> dict:
    def entry(i: int) -> dict:
        out = {"playerId": _pid(i), "lineupSlotId": _slot(i), "acquisitionDate": 1, "status": "NORMAL"}
        if full:
            out["playerPoolEntry"] = {"player": {
                "id": _pid(i), "fullName": _name(i), "proTeamId": _pro_team(i), "eligibleSlots": [i % 5, 5, 11],
                "stats": [{"statSplitTypeId": 5, "statSourceId": 0, "scoringPeriodId": period, "stats": _statline(1)}]}}
        return out
    return {"seasonId": SEASON, "scoringPeriodId": period, "pad": "x" * (0 if full else 200_000), "teams": [
        {"id": t, "roster": {"entries": [entry(i) for i in range(t - 1, N_TEAMS * 14, N_TEAMS)]}}
        for t in range(1, N_TEAMS + 1) if only in (None, t)]}


def _abbr(team_id: int) -> str:
    from model_stats_inference.espn.teams import TEAM_ID_TO_ABBR
    return TEAM_ID_TO_ABBR[team_id]


def _side(team_id: int, where: str, score: int, final: bool) -> dict:
    return {"homeAway": where, "score": str(score), "winner": final and where == "home",
            "team": {"id": str(team_id), "abbreviation": _abbr(team_id), "displayName": f"Pro {team_id}"}}


def _competition(g: dict) -> dict:
    state = _state(g)
    minute = 0 if state == "pre" else min(150, int((now() - g["tip"]).total_seconds() // 60))
    status = {"type": {"state": state, "completed": state == "post", "name": "STATUS", "shortDetail": f"{state} {minute}"}}
    return {"id": str(g["id"]), "date": g["tip"].astimezone(UTC).strftime("%Y-%m-%dT%H:%MZ"), "status": status,
            "competitors": [_side(g["home"], "home", minute, state == "post"),
                            _side(g["away"], "away", max(0, minute - 3), state == "post")]}


def _scoreboard(day: dt.date) -> dict:
    return {"events": [{"id": str(g["id"]), "season": {"year": SEASON, "type": 2}, "pad": "x" * 15_000,
                        "date": (c := _competition(g))["date"], "status": c["status"], "competitions": [c]}
                       for g in _games(day)]}


def _summary(game_id: int) -> dict:
    index, g = divmod(game_id - 401900000, 10)
    game = _games(FIRST_DAY + dt.timedelta(days=index))[g]
    names = ["MIN", "PTS", "FG", "3PT", "FT", "REB", "AST", "TO", "STL", "BLK", "OREB", "DREB", "PF", "+/-"]
    line = ["30", "15", "6-12", "2-5", "1-2", "5", "4", "2", "1", "1", "1", "4", "2", "+3"]
    teams = [game["home"], game["away"]]
    return {
        "header": {"id": str(game_id), "competitions": [_competition(game)]},
        "boxscore": {"teams": [{"team": {"id": str(t)}, "statistics": []} for t in teams], "players": [
            {"team": {"id": str(t)}, "statistics": [{"names": names, "athletes": [
                {"starter": n < 5, "stats": line, "athlete": {"id": str(_pid(t - 1 + 30 * n)), "displayName": _name(t - 1 + 30 * n)}}
                for n in range(12)]}]} for t in teams]},
        "plays": [{"id": str(n), "text": "makes a shot", "period": {"number": n // 120 + 1}, "clock": {"displayValue": "5:00"},
                   "type": {"text": "Jump Shot"}, "awayScore": n, "homeScore": n} for n in range(460)],
    }


def answer(request) -> tuple[str, object, bool]:
    """(kind, payload builder with a cache key, supports ETag) for one request."""
    url, q = request.url, request.url.params
    views = q.get_list("view")
    fantasy_filter = request.headers.get("x-fantasy-filter") or ""
    if "sports.core.api" in url.host:
        return "season-types", ("types",), lambda: {"types": {"items": [
            {"type": 2, "startDate": f"{FIRST_DAY}T07:00Z"}, {"type": 3, "startDate": "2027-04-18T07:00Z"}]}}
    if "fantasy.espn.com" in url.host:
        if url.path.endswith("/players"):
            return "directory", ("directory",), lambda: [{"id": _pid(i), "fullName": _name(i)} for i in range(N_PLAYERS)]
        if "proTeamSchedules_wl" in views:
            return "schedule", ("schedule",), _pro_schedule
        if "kona_player_info" in views:
            split = json.loads(fantasy_filter)["players"]["filterStatsForSplitTypeIds"]["value"][0]
            return "players", ("players", split, int(now().timestamp() // 600)), lambda: _players(split)
        if "kona_playercard" in views:
            ids = json.loads(fantasy_filter)["players"].get("filterIds", {}).get("value")
            if ids:
                return "stats", ("stats", tuple(ids), _current_period()), lambda: _stat_cards(ids)
            return "cards", ("cards",), _cards
        if "mLiveScoring" in views:
            live = any(_state(g) == "in" for g in _games(_day(_current_period())))
            stamp = int(now().timestamp() // 60) if live else [_state(g) for g in _games(_day(_current_period()))]
            return "standings", ("standings", _current_period(), str(stamp)), _standings
        period = int(q.get("scoringPeriodId") or _current_period())
        if "mMatchup" in views:
            return "rosters", ("rosters", period), lambda: _rosters(period, full=False)
        if "mRoster" in views:
            only = int(q["rosterForTeamId"])
            return "roster-day", ("roster-day", period, only), lambda: _rosters(period, True, only)
        if "mTransactions2" in views:
            return "transactions", ("transactions", period), lambda: {"transactions": [], "pad": "x" * 50_000}
        return "league", ("league", _current_period()), lambda: {
            "teams": _teams(), "settings": SETTINGS, "status": _status(), "scoringPeriodId": _current_period()}
    if url.path.endswith("/standings"):
        return "nba-standings", ("nba-standings",), lambda: {"children": [{"standings": {"entries": [
            {"stats": [{"name": "wins", "value": 15}, {"name": "losses", "value": 14}]}] * 30}}]}
    if url.path.endswith("/depthcharts"):
        team = int(url.path.split("/")[-2])
        return "depth-chart", ("depth", team), lambda: {"depthchart": [{"positions": {"pg": {"athletes": [
            {"displayName": _name(i)} for i in range(team - 1, 400, 30)]}}}]}
    if url.path.endswith("/summary"):
        game = int(q["event"])
        index, g = divmod(game - 401900000, 10)
        state = _state(_games(FIRST_DAY + dt.timedelta(days=index))[g])
        return "summary", ("summary", game, state, int(now().timestamp() // 60) if state == "in" else 0), lambda: _summary(game)
    if url.path.endswith("/scoreboard"):
        if "calendartype" in q:
            return "calendar", ("calendar",), lambda: {"leagues": [{"calendar": [
                f"{_day(p)}T08:00Z" for p in range(1, SEASON_DAYS + 1)]}]}
        day = _real_datetime.strptime(q["dates"], "%Y%m%d").date()
        stamp = [(_state(g), int(now().timestamp() // 60) if _state(g) == "in" else 0) for g in _games(day)]
        return "scoreboard", ("scoreboard", day, str(stamp)), lambda: _scoreboard(day)
    raise LookupError(str(url))


CALLS: list[str] = []
_bodies: dict[tuple, bytes] = {}
ANSWERED: list[str] = []
_fake_cpu = _fake_wall = 0.0


async def fake_espn(self, request):
    import httpx
    global _fake_cpu, _fake_wall
    wall = time.perf_counter()
    started = time.process_time()
    try:
        kind, key, build = answer(request)
    except LookupError as e:
        _fake_cpu += time.process_time() - started
        raise httpx.ConnectError(f"not a fake ESPN URL: {e}", request=request)
    if key not in _bodies:
        _bodies[key] = json.dumps(build()).encode()
    body = _bodies[key]
    etag = f'"{hashlib.sha1(repr(key).encode()).hexdigest()}"'
    _fake_cpu += time.process_time() - started
    _fake_wall += time.perf_counter() - wall
    CALLS.append(kind)
    fantasy = "fantasy.espn.com" in request.url.host
    unchanged = fantasy and request.headers.get("if-none-match") == etag
    await asyncio.sleep(DELAYS[kind] / 1000 * (0.6 if unchanged else 1))
    ANSWERED.append(kind)
    if unchanged:
        return httpx.Response(304, headers={"ETag": etag}, request=request)
    headers = {"Content-Type": "application/json", **({"ETag": etag} if fantasy else {})}
    return httpx.Response(200, headers=headers, content=body, request=request)


# --- the app without a database ------------------------------------------------

def install_fakes() -> None:
    import httpx
    import polars as pl

    from app.config import settings
    from app.models.nba_player_models import NbaPlayerBio
    from app.services import nba_player_service, player_box_store
    from app.services.db_service import DBService

    assert not settings.active_database_url, "refusing to run with a database configured (DB_ENABLED=false)"
    httpx.AsyncHTTPTransport.handle_async_request = fake_espn
    settings.season_start = FIRST_DAY
    settings.season_end = _day(SEASON_DAYS)

    def last_night() -> dt.date:
        return now().astimezone(ET).date() - dt.timedelta(days=1)

    async def latest(self, season):
        return last_night()

    async def aggregate(self, start, end, season):
        cols = ("pts", "reb", "ast", "stl", "blk", "fgm", "fga", "ftm", "fta", "three_pm", "min", "tov", "fg3a",
                "oreb", "dreb", "pf", "fg_pct", "ft_pct")
        rows = [{"player_name": _name(i), "player_id": _pid(i), "gp": 5, **{c: float(i % 17) for c in cols}}
                for i in range(480)]
        return pl.DataFrame(rows), start, end

    async def logs(player_id, season, db):
        days = [last_night() - dt.timedelta(days=2 * n) for n in range(20)]
        return [{"game_id": str(n), "season": season, "game_date": d, "matchup": "BOS vs. NYK", "min": 30, "pts": 20}
                for n, d in enumerate(days)]

    DBService.get_latest_game_date = latest
    DBService.aggregate_player_games = aggregate
    player_box_store.player_box_logs = logs
    nba_player_service.get_player_bio = lambda player_id: NbaPlayerBio(
        id=str(player_id), display_name=_name(7), team="Boston Celtics", team_abbr="BOS", conference="East",
        division="Atlantic", position="G")


# --- measuring -----------------------------------------------------------------

async def call(app, path: str) -> tuple[int, int]:
    """One GET straight through the ASGI app, as uvicorn would make it."""
    route, _, query = path.partition("?")
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "scheme": "http",
             "path": route, "raw_path": route.encode(), "query_string": query.encode(), "root_path": "",
             "headers": [(b"host", b"bench"), (b"accept-encoding", b"gzip")],
             "client": ("127.0.0.1", 1), "server": ("bench", 80)}
    status, size, sent = 0, 0, False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": b"", "more_body": False}
        await asyncio.sleep(3600)

    async def send(message):
        nonlocal status, size
        if message["type"] == "http.response.start":
            status = message["status"]
        else:
            size += len(message.get("body", b""))

    await app(scope, receive, send)
    return status, size


async def drain() -> None:
    from app.utils import background_tasks
    while background_tasks._tasks:
        await asyncio.gather(*list(background_tasks._tasks), return_exceptions=True)
        await asyncio.sleep(0)


async def visit(app, paths: list[str]) -> dict:
    today = now().astimezone(ET).date()
    paths = [p.format(today=today, yesterday=today - dt.timedelta(days=1)) for p in paths]
    CALLS.clear()
    ANSWERED.clear()
    fake, fake_wall = _fake_cpu, _fake_wall
    cpu, wall = time.process_time(), time.perf_counter()
    results = await asyncio.gather(*(call(app, p) for p in paths))
    out = {
        "ms": round((time.perf_counter() - wall - (_fake_wall - fake_wall)) * 1000), "espn": len(ANSWERED),
        "cpu": round((time.process_time() - cpu - (_fake_cpu - fake)) * 1000),
        "status": max(s for s, _ in results), "bytes": sum(n for _, n in results),
    }
    await drain()
    out["espn_total"] = len(CALLS)
    return out


def _at(day: int, hour: int, minute: int = 0) -> dt.datetime:
    return _real_datetime(2026, 12, day, hour, minute, tzinfo=ET)


# name -> (when the round starts, minutes without a visit, pages or None for all)
ROUNDS = {
    "first visit after a restart": (_at(24, 5), 0, None),
    "3 h without a visit, no game on": (_at(24, 5), 180, [
        "home (rankings + teams + summary)", "league/activity/latest", "players last_7", "matchups/today"]),
    "45 min without a visit, no game on": (_at(24, 5), 45, None),
    "12 min without a visit, no game on": (_at(24, 10), 12, None),
    "5 s after the last visit, no game on": (_at(24, 10), 1 / 12, None),
    "2 min without a visit, no game on": (_at(24, 10), 2, None),
    "3 min without a visit, games on": (_at(24, 20, 45), 3, None),
    "1 min polling, games on": (_at(24, 20, 45), 1, None),
}


async def measure(name: str) -> dict:
    """One round, in a process of its own."""
    from app.main import app
    start, gap_minutes, only = ROUNDS[name]
    pages = {page: paths for page, paths in PAGES.items() if only is None or page in only}
    move_to(start)
    rows = {}
    if gap_minutes:
        for paths in pages.values():
            await visit(app, paths)
    for page, paths in pages.items():
        if gap_minutes:
            await visit(app, paths)   # the page's own last visit, exactly one gap ago
            move_to(now() + dt.timedelta(minutes=gap_minutes))
        rows[page] = await visit(app, paths)
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    return {"rows": rows, "peak_rss_mb": peak}


def show(before: dict, after: dict | None = None) -> None:
    for name, rows in before["rounds"].items():
        print(f"\n### {name}\n")
        if after is None:
            print("| page | ms | cpu ms | ESPN calls waited for | status |\n|---|---:|---:|---:|---:|")
            for page, r in rows.items():
                print(f"| {page} | {r['ms']} | {r['cpu']} | {r['espn']} | {r['status']} |")
            continue
        print("| page | before ms | after ms | cpu ms | ESPN calls waited for |\n|---|---:|---:|---:|---:|")
        for page, r in rows.items():
            a = after["rounds"][name][page]
            print(f"| {page} | {r['ms']} | {a['ms']} | {r['cpu']} -> {a['cpu']} | {r['espn']} -> {a['espn']} |")
    line = f"\npeak RSS (includes the fake ESPN): {before['peak_rss_mb']} MB"
    print(line + (f" -> {after['peak_rss_mb']} MB" if after else ""))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    ap.add_argument("--compare", nargs=2)
    ap.add_argument("--round", help="run one round only (used internally)")
    args = ap.parse_args()
    if args.compare:
        show(*(json.loads(Path(p).read_text()) for p in args.compare))
        return
    if not args.round:
        # Rounds share nothing, so they run side by side, one process each.
        with ThreadPoolExecutor(max_workers=3) as pool:
            done = pool.map(lambda name: json.loads(subprocess.run(
                [sys.executable, __file__, "--round", name], check=True, stdout=subprocess.PIPE).stdout), ROUNDS)
            results = dict(zip(ROUNDS, done))
        result = {"rounds": {name: r["rows"] for name, r in results.items()},
                  "peak_rss_mb": max(r["peak_rss_mb"] for r in results.values())}
        if args.out:
            Path(args.out).write_text(json.dumps(result, indent=1))
        show(result)
        return
    os.environ.update({"LOG_LEVEL": "ERROR", "JOBS_ENABLED": "false", "LIVE_STANDINGS_ENABLED": "true"})
    import app.main  # noqa: F401
    install_fakes()
    install_clock()
    print(json.dumps(asyncio.run(measure(args.round))))


if __name__ == "__main__":
    main()
