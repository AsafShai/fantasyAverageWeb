"""One slate's player lines for the box score's Z and Lines of the night, and
the fantasy team that owned each player that night.

The Z itself is computed in the browser by the Player Rankings page's own code
(frontend/src/utils/playerRankings.ts). A night's line is measured against the
season's pool (seasonReferencePool), so the box score, the game log and the
Daily Recap give a game the same Z; Player Rankings scores a window, "Last
night" included, against that window's own players. This sends what the
browser needs: every non-DNP line's numbers keyed by category code, the way the
players list carries a period's stats, and the league's categories and reverse
categories.
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import date, timedelta

from app.exceptions import DataSourceError
from app.services.box_score_service import (
    _FINAL_BOX, BoxScoreUnavailable, _due, _eastern_today, _minutes as _clock_minutes, _now, boxscore_for,
    scoreboard_for,
)
from app.services.data_provider import get_data_provider
from app.services.surprise_service import NOT_STARTED_SLOTS, fantasy_roster_for
from app.utils import background_tasks, ttl_dict
from app.utils.constants import RANKING_CATEGORIES
from app.utils.single_flight import Saved, note_stale, serve_saved

logger = logging.getLogger(__name__)

# Category code -> the line stat it is. A per-game category is the stat itself
# on a single night.
_COUNTING = {
    "PTS": "PTS", "REB": "REB", "AST": "AST", "STL": "STL", "BLK": "BLK", "3PM": "3PM",
    "TO": "TO", "OREB": "OREB", "DREB": "DREB", "PF": "PF",
    "FGM": "FGM", "FGA": "FGA", "FTM": "FTM", "FTA": "FTA", "3PA": "3PA",
    "PPG": "PTS", "RPG": "REB", "APG": "AST", "BPG": "BLK", "SPG": "STL", "TOPG": "TO", "3PG": "3PM",
}
# Percentage code -> (makes, attempts).
_PERCENTAGES = {"FG%": ("FGM", "FGA"), "FT%": ("FTM", "FTA"), "3P%": ("3PM", "3PA")}

MINUTE, HOUR, DAY = 60, 60 * 60, 24 * 60 * 60

# day -> (when to drop it, (when it was built, what it was built from)).
_cache: dict[str, tuple[float, tuple]] = {}
_roster_cache: dict[str, tuple[float, tuple]] = {}
_inflight: dict = {}
# Slate payloads hold every player row of a night: keep the few nights in use.
_MAX_SLATES = 8
# Rosters are small (~200 owners a night) and a player's game log asks for every
# night of his season at once, so this holds a whole season; the sweep of expired
# nights on each write is what keeps it from growing.
_MAX_ROSTER_NIGHTS = 200


def clear_box_score_value_cache() -> None:
    _cache.clear()
    _roster_cache.clear()
    _Warming.running, _Warming.ended_at = False, None
    _inflight.clear()


def _number(raw: str) -> float | None:
    try:
        return float(str(raw).lstrip("+"))
    except (TypeError, ValueError):
        return None


def _pair(raw: str) -> tuple[float, float] | None:
    made, _, attempted = str(raw).partition("-")
    m, a = _number(made), _number(attempted)
    return (m, a) if m is not None and a is not None else None


def _minutes(raw: str) -> float:
    return _number(str(raw).split(":")[0]) or 0.0


def _rounded_zero_seconds(box: dict, candidates: set[str]) -> dict[str, float]:
    """Confirm clock time for non-DNP players whose final MIN is rounded to 0."""
    seconds: dict[str, float] = {}
    for (period, pid), changes in _substitutions_for(box, candidates).items():
        # A first sub out means the player opened the period.
        entered = None if changes[0][0] else (720.0 if period <= 4 else 300.0)
        total = 0.0
        for is_entering, clock in changes:
            if is_entering:
                if entered is None:
                    entered = clock
            elif entered is not None:
                total += max(0.0, entered - clock)
                entered = None
        seconds[pid] = seconds.get(pid, 0.0) + total + (entered or 0.0)
    return {pid: round(total, 3) for pid, total in seconds.items()}


def _substitutions_for(box: dict, candidates: set[str]) -> dict[tuple[int, str], list[tuple[bool, float]]]:
    subs: dict[tuple[int, str], list[tuple[bool, float]]] = {}
    if not candidates:
        return subs
    for play in box.get("plays") or []:
        ids = play.get("athlete_ids") or []
        if play["kind"] != "sub" or len(ids) < 2 or not play["clock"]:
            continue
        clock = _clock_minutes(play["clock"]) * 60
        for pid, is_entering in zip(ids, (True, False)):
            if pid in candidates:
                subs.setdefault((play["period"], pid), []).append((is_entering, clock))
    return subs


def stat_line(player: dict) -> dict[str, float]:
    """The numbers of one box-score line. Every listed player who was not a DNP
    has one; a stat ESPN leaves blank counts as 0."""
    line = {"MIN": _minutes(player.get("min", ""))}
    for key, made, attempted in (("fg", "FGM", "FGA"), ("fg3", "3PM", "3PA"), ("ft", "FTM", "FTA")):
        line[made], line[attempted] = _pair(player.get(key, "")) or (0.0, 0.0)
    for key, stat in (("pts", "PTS"), ("reb", "REB"), ("ast", "AST"), ("stl", "STL"), ("blk", "BLK"),
                      ("tov", "TO"), ("oreb", "OREB"), ("dreb", "DREB"), ("pf", "PF")):
        line[stat] = _number(player.get(key, "")) or 0.0
    return line


def category_stats(line: dict[str, float]) -> dict[str, float]:
    """A line's value for every category code a box score can carry. A
    percentage with no attempts is 0, as in the players list."""
    out = {code: line[stat] for code, stat in _COUNTING.items()}
    for code, (made, attempted) in _PERCENTAGES.items():
        out[code] = line[made] / line[attempted] if line[attempted] else 0.0
    out["MIN"] = line["MIN"]
    return out


async def _league_categories() -> tuple[list[str], set[str]]:
    provider = get_data_provider()
    try:
        return await provider.get_ranking_categories(), await provider.get_reverse_categories()
    except Exception as exc:
        logger.warning(f"Slate values: league categories unavailable, using defaults: {type(exc).__name__}: {exc}")
        return list(RANKING_CATEGORIES), set()


async def _fantasy_teams() -> tuple[dict[int, str], dict[int, str]]:
    provider = get_data_provider()
    try:
        abbrevs = await provider.get_team_abbrevs()
        names = {int(t["team_id"]): t["team_name"] for t in await provider.get_team_names()}
        return abbrevs, names
    except (DataSourceError, KeyError, TypeError, ValueError) as exc:
        logger.warning(f"Slate values: fantasy team names unavailable: {type(exc).__name__}: {exc}")
        return {}, {}


def _roster_limits(day: date, roster: dict) -> tuple[float, float]:
    """(fresh, maximum age) in seconds."""
    today = _eastern_today()
    if day >= today or not roster:
        # Today's rosters change until lock; an empty one is a failed read.
        return 5 * MINUTE, (15 * MINUTE if roster else 5 * MINUTE)
    if day == today - timedelta(days=1):
        return 6 * HOUR, DAY
    return 7 * DAY, 14 * DAY


async def _roster_on(day: date) -> dict[int, dict]:
    """Who owned whom on that night. A past night's rosters never change, so
    they are kept for days: a player's game log needs one per game he played."""
    key = day.isoformat()
    saved = None
    hit = _roster_cache.get(key)
    # The drop time counts: a copy read while the day was open must not become
    # its record at midnight.
    if hit is not None and time.monotonic() < hit[0]:
        read_at, roster = hit[1]
        saved = Saved(roster, time.monotonic() - read_at, *_roster_limits(day, roster))

    async def read() -> dict[int, dict]:
        roster = await fantasy_roster_for(day)
        now = time.monotonic()
        if not roster and saved is not None and saved.value and saved.age_s < saved.max_age_s:
            return saved.value   # ESPN failed: the good copy stays, and the next view asks again
        ttl_dict.store(_roster_cache, key, now + _roster_limits(day, roster)[1], (now, roster), _MAX_ROSTER_NIGHTS)
        return roster

    return await serve_saved(_inflight, ("roster", key), saved, read, name=f"fantasy-rosters-{key}")


def cached_roster(day: date) -> dict[int, dict] | None:
    """The night's rosters if an unexpired copy is in memory. Never reads ESPN."""
    hit = _roster_cache.get(day.isoformat())
    if hit is None or time.monotonic() >= hit[0]:
        return None
    return hit[1][1]


# Pause between nights while the past ones are read after a restart: the
# server has a fraction of a CPU and visitors come first.
_WARM_PAUSE_S = 1.0
_WARM_GIVE_UP_AFTER = 3


# How long a visitor's request leaves ESPN alone after a round of reading ended
# with nights still missing.
_WARM_AGAIN_AFTER_S = 5 * MINUTE


class _Warming:
    running = False
    ended_at: float | None = None


async def warm_roster_nights(first_day: date) -> int:
    """Read every past night's rosters after a restart, newest first and one
    at a time, so the first game log does not wait for one ESPN call per game.
    Stops when ESPN keeps failing. One round at a time. Returns how many nights
    are held."""
    if _Warming.running:
        return 0
    _Warming.running = True
    held = empty = 0
    try:
        day = _eastern_today() - timedelta(days=1)
        while day >= first_day and held < _MAX_ROSTER_NIGHTS - 1 and empty < _WARM_GIVE_UP_AFTER:
            in_memory = bool(cached_roster(day))
            if await _roster_on(day):
                held, empty = held + 1, 0
            else:
                empty += 1
            day -= timedelta(days=1)
            if not in_memory:
                await asyncio.sleep(_WARM_PAUSE_S)
    finally:
        _Warming.running = False
        _Warming.ended_at = time.monotonic()
    logger.info(f"Fantasy rosters of {held} past nights read")
    return held


def read_missing_nights(first_day: date) -> bool:
    """A page needs past nights that are not in memory (the startup round is
    not done, or is off): read them in the background. True while they are being
    read, so the page knows to ask again."""
    if _Warming.running:
        return True
    if _Warming.ended_at is not None and time.monotonic() - _Warming.ended_at < _WARM_AGAIN_AFTER_S:
        return False
    background_tasks.spawn(warm_roster_nights(first_day), name="fantasy-roster-nights")
    return True


def _started(slot: str | None) -> bool | None:
    if not slot:
        return None
    return slot not in NOT_STARTED_SLOTS


def _fantasy_player_context(
    team_id: int | None,
    slot: str | None,
    abbrevs: dict[int, str],
    names: dict[int, str],
) -> dict:
    if team_id is None:
        return {
            "fantasy_team": None,
            "fantasy_team_name": None,
            "lineup_slot": None,
            "started": None,
        }
    abbrev = abbrevs.get(team_id, str(team_id))
    return {
        "fantasy_team": abbrev,
        "fantasy_team_name": names.get(team_id) or abbrev,
        "lineup_slot": slot,
        "started": _started(slot),
    }


def _slate_limits(games: list[dict], day: date, missing: bool) -> tuple[float, float]:
    """(fresh, maximum age) in seconds, by the clock now. ``games``: the slate's
    games as they were when it was built."""
    # A box or the rosters that could not be read may be there in a moment.
    if missing:
        return MINUTE, 2 * MINUTE
    # Built from the finished boxes, so it follows their stat corrections.
    if games and all(game["status"] == "final" for game in games) and day < _eastern_today():
        return _FINAL_BOX
    now = _now()
    if any(game["status"] == "live" or _due(game, now) for game in games):
        return MINUTE, 2 * MINUTE
    return 2 * MINUTE, HOUR


async def slate_values(day: date) -> dict:
    key = day.isoformat()
    saved, keep_saved = None, False
    hit = _cache.get(key)
    if hit is not None:
        built_at, games, missing, payload = hit[1]
        limits = _slate_limits(games, day, missing)
        saved = Saved(payload, time.monotonic() - built_at, *limits)
        keep_saved = limits == _FINAL_BOX
    try:
        return await serve_saved(_inflight, ("slate", key), saved,
                                 lambda: _build_slate(day, hit and hit[1][1], keep_saved),
                                 name=f"slate-values-{key}")
    except BoxScoreUnavailable:
        if not keep_saved:
            raise
        note_stale()
        return saved.value


async def _prefetch_box(game_id: str) -> None:
    try:
        await boxscore_for(game_id)
    except Exception:
        pass   # the build asks again and reports it


async def _build_slate(day: date, last_games: list[dict] | None = None, keep_saved: bool = False) -> dict:
    """``keep_saved``: a complete finished night is saved, so a build that
    could not read everything fails instead of replacing it."""
    key = day.isoformat()
    built_at = time.monotonic()
    # The boxes known to be on are asked for along with the board, not after it.
    now = _now()
    on = [game["game_id"] for game in last_games or [] if game["status"] == "live" or _due(game, now)]
    board, *_ = await asyncio.gather(scoreboard_for(day), *(_prefetch_box(game_id) for game_id in on))
    games = board["games"]
    # The NBA Cup final is on the scoreboard but not in fantasy scoring: its
    # lines are no fantasy team's night and stay out of the slate's values.
    games = [game for game in games if game.get("counts", True)]
    started = [game for game in games if game["status"] != "scheduled"]
    boxes = await asyncio.gather(*(boxscore_for(game["game_id"]) for game in started), return_exceptions=True)

    rows: list[dict] = []
    for game, box in zip(started, boxes):
        if isinstance(box, Exception):
            logger.warning(f"Slate values {day}: box {game['game_id']} unavailable: {type(box).__name__}: {box}")
            continue
        rounded_zero = _rounded_zero_seconds(box, {
            player["player_id"]
            for side in ("away", "home")
            for player in box[side]["starters"] + box[side]["bench"]
            if box["status"] == "final" and player["min"].strip() == "0"
        })
        for side, other in (("away", "home"), ("home", "away")):
            team = box[side]
            for player in team["starters"] + team["bench"]:
                rows.append({
                    "player_id": player["player_id"],
                    "name": player["name"],
                    "position": player["position"],
                    "team_abbr": team["abbreviation"],
                    "team_logo": team["logo"],
                    "opponent_abbr": box[other]["abbreviation"],
                    "is_home": side == "home",
                    "game_id": box["game_id"],
                    "game_status": box["status"],
                    "on_court": bool(player.get("on_court")) and box["status"] == "live",
                    "min": player["min"],
                    **({"played_seconds": rounded_zero[player["player_id"]]} if player["player_id"] in rounded_zero else {}),
                    "pts": player["pts"],
                    "reb": player["reb"],
                    "ast": player["ast"],
                    "stl": player["stl"],
                    "blk": player["blk"],
                    "tov": player["tov"],
                    "fg": player["fg"],
                    "fg3": player["fg3"],
                    "ft": player["ft"],
                    "usg": player.get("usg", ""),
                    "oreb": player.get("oreb", ""),
                    "dreb": player.get("dreb", ""),
                    "pf": player.get("pf", ""),
                    "plus_minus": player.get("plus_minus", ""),
                    "stats": category_stats(stat_line(player)),
                })

    (categories, reverse), roster, (abbrevs, names) = await asyncio.gather(
        _league_categories(), _roster_on(day), _fantasy_teams(),
    )
    fantasy_players: dict[str, dict] = {}
    for player_id, owner in roster.items():
        fantasy_players[str(player_id)] = _fantasy_player_context(
            owner.get("team_id"), owner.get("slot"), abbrevs, names,
        )

    for row in rows:
        owner = roster.get(int(row["player_id"])) if row["player_id"].isdigit() else None
        team_id = owner["team_id"] if owner else None
        slot = owner.get("slot") if owner else None
        row["fantasy_team"] = abbrevs.get(team_id, str(team_id)) if team_id is not None else None
        row["fantasy_team_name"] = (names.get(team_id) or row["fantasy_team"]) if team_id is not None else None
        row["lineup_slot"] = slot
        row["started"] = _started(slot)

    complete = bool(games) and all(game["status"] == "final" for game in games)
    payload = {
        "date": key,
        "complete": complete,
        "games_counted": sum(1 for box in boxes if not isinstance(box, Exception)),
        "categories": categories,
        "reverse_categories": [c for c in categories if c in reverse],
        "players": rows,
        "fantasy_players": fantasy_players,
    }
    missing = not roster or any(isinstance(box, Exception) for box in boxes)
    if missing and keep_saved:
        raise BoxScoreUnavailable(f"Slate values {day}: a box or the rosters could not be read")
    timing = [{"game_id": game["game_id"], "status": game["status"], "start_time": game.get("start_time")} for game in games]
    ttl_dict.store(_cache, key, built_at + (2 * MINUTE if missing else DAY), (built_at, timing, missing, payload), _MAX_SLATES)
    return payload


async def fantasy_nights_for(player_id: int, days: list[date]) -> dict[date, dict | None]:
    """The box score's fantasy context for one player on each night.

    A missing night (None) means that roster could not be read. A context with
    fantasy_team None means he was a free agent that night.
    """
    unique = list(dict.fromkeys(days))
    if not unique:
        return {}
    abbrevs, names = await _fantasy_teams()
    sem = asyncio.Semaphore(10)

    async def one(day: date) -> tuple[date, dict | None]:
        async with sem:
            try:
                roster = await _roster_on(day)
            except Exception as exc:
                logger.warning(f"Game log fantasy roster for {day}: {type(exc).__name__}: {exc}")
                return day, None
        if not roster:
            return day, None
        owner = roster.get(player_id)
        return day, _fantasy_player_context(
            owner.get("team_id") if owner else None,
            owner.get("slot") if owner else None,
            abbrevs,
            names,
        )

    return dict(await asyncio.gather(*(one(day) for day in unique)))
