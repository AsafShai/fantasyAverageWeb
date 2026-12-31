"""NBA box scores from ESPN's public site API.

The scoreboard lists one day's games. Each game's summary is the full box:
player lines, starters, players who did not play, quarter scores, team
totals, and the play-by-play. Unauthenticated, same host the nightly ingest
already uses.
"""

from __future__ import annotations

import logging
import re
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.utils import ttl_dict
from app.utils.single_flight import Saved, note_stale, serve_saved
from model_stats_inference.espn import site_host
from app.utils.ssl_context import shared_ssl_context
from model_stats_inference.espn.games import is_called_off, is_excluded_by_notes

logger = logging.getLogger(__name__)

EASTERN = ZoneInfo("America/New_York")
SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"
SUMMARY_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
_HEX_COLOR = re.compile(r"^[0-9A-Fa-f]{6}$")

# ESPN player-box column name -> the key the page renders.
_PLAYER_STATS = (
    ("MIN", "min"),
    ("PTS", "pts"),
    ("FG", "fg"),
    ("3PT", "fg3"),
    ("FT", "ft"),
    ("REB", "reb"),
    ("AST", "ast"),
    ("TO", "tov"),
    ("STL", "stl"),
    ("BLK", "blk"),
    ("OREB", "oreb"),
    ("DREB", "dreb"),
    ("PF", "pf"),
    ("+/-", "plus_minus"),
)

# key -> (when to drop it, (when ESPN answered, the parsed payload))
_cache: dict[str, tuple[float, tuple[float, dict]]] = {}
# A bad ESPN payload is remembered briefly so the next poll does not ask again.
_failures: dict[str, tuple[float, Exception]] = {}
_inflight: dict = {}
_NEGATIVE_TTL = 45.0
# A slate is ~10-15 boxes plus its scoreboard, ~0.4 MB each in memory: room for
# today, last night and a night someone browsed. Entries past their maximum age go first.
_MAX_ENTRIES = 48
_MAX_FAILURES = 64
# Live games change often, but ESPN starts returning unusable payloads when
# the same scoreboard and every box are fetched every few seconds.
# So a live payload is refreshed behind the visitor after 30 s, and never
# served once it is a minute old. A finished night's board hardly changes, but
# ESPN corrects the stats in a finished box, at times long after the game.
# Before the first tip only the betting lines on a board move, and slowly.
_LIVE = (30.0, 60.0)          # (fresh, maximum age) in seconds
_FINAL = (6 * 60 * 60.0, 24 * 60 * 60.0)
_FINAL_BOX = (5 * 60.0, 30 * 60.0)
_KEEP_S = 24 * 60 * 60.0      # when an entry is dropped, whatever its limits
_client: httpx.AsyncClient | None = None


class BoxScoreUnavailable(Exception):
    """ESPN did not return a usable scoreboard or box score."""


class BoxScoreNotFound(Exception):
    """ESPN has no game for this id."""


def clear_box_score_cache() -> None:
    _cache.clear()
    _failures.clear()
    _older_ignored.clear()


def _http() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            timeout=20.0,
            verify=shared_ssl_context(),
            headers={"Accept": "application/json"},
        )
    return _client


def _store(key: str, payload: dict) -> dict:
    now = time.monotonic()
    ttl_dict.store(_cache, key, now + _KEEP_S, (now, payload), _MAX_ENTRIES)
    return payload


def _recent_failure(key: str) -> Exception | None:
    hit = _failures.get(key)
    if hit is None:
        return None
    expires, exc = hit
    if time.monotonic() > expires:
        _failures.pop(key, None)
        return None
    return exc


def _remember_failure(key: str, exc: Exception) -> None:
    ttl_dict.store(_failures, key, time.monotonic() + _NEGATIVE_TTL, exc, _MAX_FAILURES)


async def _saved_or_fetch(key: str, limits, load, max_age_s: float | None = None) -> dict:
    """The saved payload within its limits (``limits(payload)`` is its fresh
    time and maximum age by the clock now), else what ``load`` gets from ESPN.
    A finished game's box past its maximum age is still served when ESPN fails:
    at worst it misses a stat correction."""
    saved, finished_box = None, False
    hit = _cache.get(key)
    if hit is not None:
        stored_at, payload = hit[1]
        fresh_s, limit_s = limits(payload)
        finished_box = payload.get("status") == "final"   # a scoreboard has no status of its own
        saved = Saved(payload, time.monotonic() - stored_at, fresh_s, max(limit_s, max_age_s or 0.0))
    failed = _recent_failure(key)
    if failed is not None:
        # ESPN just failed on this one: no new request, only what is saved.
        if saved is not None and (finished_box or saved.age_s < saved.max_age_s):
            if saved.age_s >= saved.max_age_s:
                note_stale()
            return saved.value
        raise failed

    async def fetch() -> dict:
        try:
            payload = await load()
        except BoxScoreUnavailable as exc:
            _remember_failure(key, exc)
            raise
        _failures.pop(key, None)
        return _store(key, payload)

    try:
        return await serve_saved(_inflight, key, saved, fetch, name=f"box-score-refresh-{key}")
    except BoxScoreUnavailable:
        if not finished_box:
            raise
        note_stale()
        return saved.value


async def _get_json(url: str, params: dict[str, str]) -> dict:
    try:
        response = await site_host.get(_http(), url, params=params)
        if response.status_code == 404:
            raise BoxScoreNotFound(url)
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict):
            raise BoxScoreUnavailable(f"ESPN returned {type(data).__name__}")
        return data
    except BoxScoreNotFound:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        logger.warning(f"ESPN GET {url} failed: {type(exc).__name__}: {exc}")
        raise BoxScoreUnavailable(f"GET {url} failed: {exc}") from exc


def _eastern_today() -> date:
    return datetime.now(EASTERN).date()


def _scoreboard_limits(parsed: dict, day: date) -> tuple[float, float]:
    """(fresh, maximum age) in seconds, by the clock now: a board saved before
    a tip-off stops being good at that tip, not when its time runs out."""
    games = parsed["games"]
    today = _eastern_today()
    # A past night that is over, or had no games at all, does not change.
    if all(game["status"] == "final" for game in games) and day < today:
        return _FINAL
    if day > today:
        return 30 * 60.0, 24 * 60 * 60.0
    now = _now()
    if any(game["status"] == "live" or _due(game, now) for game in games):
        return _LIVE
    return 60.0, 60 * 60.0


def _due(game: dict, now: datetime) -> bool:
    """Still listed as scheduled, but its tip time has passed."""
    start = _start(game)
    return game["status"] == "scheduled" and start is not None and start <= now


def _box_limits(parsed: dict) -> tuple[float, float]:
    if parsed["status"] == "final":
        return _FINAL_BOX
    if parsed["status"] == "live" or _due(parsed, _now()):
        return _LIVE
    return 10 * 60.0, 60 * 60.0


_STAGES = ("scheduled", "live", "final")
_older_ignored: set[str] = set()


def _went_back(now: dict, before: dict) -> bool:
    """The same game at an earlier moment: not started again, or with fewer points."""
    def moment(game: dict) -> tuple[int, int]:
        return _STAGES.index(game["status"]), (game["away"]["score"] or 0) + (game["home"]["score"] or 0)
    return now["counts"] and moment(now) < moment(before)


def _newer_board(key: str, board: dict) -> dict:
    """``board``, or the saved one when ESPN answered with an older copy (its
    servers do not all update at once): a live score would go back for a minute.
    Once is ignored; the same twice in a row is a correction."""
    hit = _cache.get(key)
    saved = hit[1][1] if hit is not None else None
    before = {game["game_id"]: game for game in saved["games"]} if saved else {}
    older = any(game["game_id"] in before and _went_back(game, before[game["game_id"]]) for game in board["games"])
    if older and key not in _older_ignored:
        _older_ignored.add(key)
        logger.info(f"ESPN scoreboard {key}: ignored an answer older than the saved one")
        return saved
    _older_ignored.discard(key)
    return board


async def scoreboard_for(day: date, max_age_s: float | None = None) -> dict:
    """One day's games. ``max_age_s`` accepts an older saved board than usual."""
    async def load() -> dict:
        payload = await _get_json(SCOREBOARD_URL, {"dates": day.strftime("%Y%m%d"), "limit": "100"})
        return _newer_board(key, parse_scoreboard(payload, day))

    key = f"sb:{day.isoformat()}"
    return await _saved_or_fetch(
        key, lambda board: _scoreboard_limits(board, day), load, max_age_s)


# A game once final stays final, so asking only "which games are over?" can use
# an older board: at worst a finished game is counted a poll later.
_FINALS_MAX_AGE_S = 3 * 60.0


async def scoreboard_for_finals(day: date) -> dict:
    """scoreboard_for, for callers that only read which games are final."""
    return await scoreboard_for(day, _FINALS_MAX_AGE_S)


async def boxscore_for(game_id: str) -> dict:
    async def load() -> dict:
        return parse_boxscore(await _get_json(SUMMARY_URL, {"event": game_id}), game_id)

    return await _saved_or_fetch(f"box:{game_id}", _box_limits, load)


# --- the current night ---------------------------------------------------------

# How far back to look for the last night that played, and ahead for the next
# first tip: past the All-Star break, about a week without games.
_LOOKBACK_DAYS = 10
_LOOKAHEAD_DAYS = 10


def _now() -> datetime:
    return datetime.now(EASTERN)


def _start(game: dict) -> datetime | None:
    try:
        return datetime.fromisoformat(game["start_time"])
    except (TypeError, ValueError):
        return None


def _tipped(game: dict, now: datetime) -> bool:
    """A counting game that is on or over, or whose tip time has passed: tips
    run a few minutes late, and the page asks once, at the tip time."""
    if not game["counts"]:
        return False
    if game["status"] != "scheduled":
        return True
    start = _start(game)
    return start is not None and start <= now


async def current_night(season_start: date | None = None, season_end: date | None = None) -> dict:
    """The night a page opens on with no date picked, and when that changes.

    The latest night on which a counting game has tipped off, going back over
    nights with no games, so a night stays current through midnight until the
    next night's first tip, which counts from its tip time even before ESPN
    marks the game live. `next_tip` is that first tip (ESPN start time), or
    None when no game is scheduled in the next ten days.
    """
    anchor = _eastern_today()
    if season_end is not None and anchor > season_end:
        anchor = season_end
    if season_start is not None and anchor < season_start:
        anchor = season_start

    now = _now()
    board = None
    day = anchor
    for _ in range(_LOOKBACK_DAYS + 1):
        if season_start is not None and day < season_start:
            break
        candidate = await scoreboard_for(day)
        if any(_tipped(game, now) for game in candidate["games"]):
            board = candidate
            break
        day -= timedelta(days=1)
    if board is None:
        # Nothing has tipped off yet this season (or in the window): the anchor night.
        board = await scoreboard_for(anchor)

    night = date.fromisoformat(board["date"])
    return {**board, "next_tip": await _next_tip(night + timedelta(days=1), now)}


async def _next_tip(start: date, now: datetime) -> str | None:
    for offset in range(_LOOKAHEAD_DAYS):
        try:
            board = await scoreboard_for(start + timedelta(days=offset))
        except BoxScoreUnavailable:
            return None
        tips = [
            game["start_time"]
            for game in board["games"]
            if game["counts"] and game["start_time"] and not _tipped(game, now)
        ]
        if tips:
            return min(tips)
    return None


# --- parsing -----------------------------------------------------------------


def parse_scoreboard(payload: dict, day: date) -> dict:
    games = []
    for event in payload.get("events") or []:
        game = _game_card(event)
        if game is not None:
            games.append(game)
    games.sort(key=lambda game: (game["start_time"], game["game_id"]))
    return {"date": day.isoformat(), "games": games}


def parse_boxscore(payload: dict, game_id: str) -> dict:
    try:
        competition = payload["header"]["competitions"][0]
    except (KeyError, IndexError, TypeError) as exc:
        raise BoxScoreUnavailable(f"Game {game_id} summary has no header") from exc

    status, detail = _status(competition.get("status") or {})
    away_comp, home_comp = _away_home(competition.get("competitors") or [])
    if away_comp is None or home_comp is None:
        raise BoxScoreUnavailable(f"Game {game_id} summary has no two teams")

    box = payload.get("boxscore") or {}
    player_blocks = {str((block.get("team") or {}).get("id")): block for block in box.get("players") or []}
    team_blocks = {str((block.get("team") or {}).get("id")): block for block in box.get("teams") or []}

    info = payload.get("gameInfo") or {}
    venue_obj = info.get("venue") or competition.get("venue") or {}
    city = str((venue_obj.get("address") or {}).get("city") or "")
    venue = str(venue_obj.get("fullName") or "")
    if venue and city:
        venue = f"{venue}, {city}"
    attendance = info.get("attendance")
    try:
        attendance = int(attendance) if attendance else None
    except (TypeError, ValueError):
        attendance = None

    away = _team_box(away_comp, status, player_blocks, team_blocks)
    home = _team_box(home_comp, status, player_blocks, team_blocks)
    period_count = max(len(away["linescores"]), len(home["linescores"]))
    return {
        "game_id": str(competition.get("id") or payload.get("header", {}).get("id") or game_id),
        "status": status,
        "status_detail": detail,
        "start_time": str(competition.get("date") or ""),
        "broadcast": _broadcast(competition),
        "venue": venue,
        "attendance": attendance,
        "periods": _period_labels(period_count),
        "away": away,
        "home": home,
        "plays": _plays(payload),
    }


def _game_card(event: dict) -> dict | None:
    try:
        competition = event["competitions"][0]
    except (KeyError, IndexError, TypeError):
        return None
    away_comp, home_comp = _away_home(competition.get("competitors") or [])
    if away_comp is None or home_comp is None:
        return None
    status, detail = _status(event.get("status") or {})
    # A postponed game reads as over ("post") with a 0-0 score; it was not played.
    called_off = is_called_off({"status": event.get("status") or {}})
    away, home = _side(away_comp, status), _side(home_comp, status)
    if called_off:
        away["score"] = home["score"] = None
    return {
        "game_id": str(event.get("id") or ""),
        "status": status,
        "status_detail": detail,
        "start_time": str(event.get("date") or ""),
        "broadcast": _broadcast(competition),
        "venue": str((competition.get("venue") or {}).get("fullName") or ""),
        "away": away,
        "home": home,
        "odds": _odds(competition) if status == "scheduled" else None,
        # False for the NBA Cup final (and All-Star games): shown like any
        # game, but outside regular-season stats and ESPN fantasy scoring.
        # False for a postponed game too: its makeup is its own game.
        "counts": not called_off and not is_excluded_by_notes(competition),
    }


def _odds(competition: dict) -> dict | None:
    """The first sportsbook's current lines, or None when there are none yet."""
    book = next((book for book in competition.get("odds") or [] if book), {})
    spread, total = _line(book.get("spread")), _line(book.get("overUnder"))
    if spread is None and total is None:
        return None
    return {"home_spread": spread, "total": total}


def _line(raw) -> float | None:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _away_home(competitors: list) -> tuple[dict | None, dict | None]:
    if len(competitors) < 2:
        return None, None
    away = next((c for c in competitors if c.get("homeAway") == "away"), None)
    home = next((c for c in competitors if c.get("homeAway") == "home"), None)
    if away is None or home is None:
        away, home = competitors[0], competitors[1]
    return away, home


def _status(status: dict) -> tuple[str, str]:
    kind = status.get("type") or {}
    state = kind.get("state")
    if state == "in":
        label = "live"
    elif state == "post" or kind.get("completed"):
        label = "final"
    else:
        label = "scheduled"
    detail = str(kind.get("shortDetail") or kind.get("detail") or "")
    return label, detail


def _side(competitor: dict, status: str) -> dict:
    identity = _identity(competitor)
    winner = bool(competitor.get("winner")) if status == "final" else False
    return {**identity, "score": _score(competitor, status), "winner": winner}


def _identity(competitor: dict, extra_team: dict | None = None) -> dict:
    team = dict(extra_team or {})
    for key, value in (competitor.get("team") or {}).items():
        if value not in (None, "", [], {}):
            team[key] = value
    color = str(team.get("color") or "")
    records = competitor.get("records") or []
    record = ""
    if records and isinstance(records[0], dict):
        record = str(records[0].get("summary") or "")
    return {
        "team_id": str(team.get("id") or ""),
        "name": team.get("displayName") or team.get("name") or team.get("abbreviation") or "Team",
        "short_name": team.get("shortDisplayName") or team.get("name") or team.get("abbreviation") or "",
        "abbreviation": team.get("abbreviation") or "",
        "logo": _logo(team),
        "color": color if _HEX_COLOR.fullmatch(color) else "",
        "record": record,
    }


def _logo(team: dict) -> str:
    if team.get("logo"):
        return str(team["logo"])
    for logo in team.get("logos") or []:
        rel = logo.get("rel") or []
        if "default" in rel and logo.get("href"):
            return str(logo["href"])
    logos = team.get("logos") or []
    if logos and logos[0].get("href"):
        return str(logos[0]["href"])
    return ""


def _score(competitor: dict, status: str) -> int | None:
    if status == "scheduled":
        return None
    raw = competitor.get("score")
    if raw in (None, ""):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def _broadcast(competition: dict) -> str:
    for key in ("broadcasts", "geoBroadcasts"):
        for item in competition.get(key) or []:
            names = item.get("names") or []
            if names:
                return str(names[0])
            short = (item.get("media") or {}).get("shortName")
            if short:
                return str(short)
    return ""


def _linescores(competitor: dict) -> list[str]:
    lines = []
    for entry in competitor.get("linescores") or []:
        value = entry.get("displayValue")
        lines.append("" if value in (None, "") else str(value))
    return lines


def _period_labels(count: int) -> list[str]:
    labels = []
    for index in range(count):
        if index < 4:
            labels.append(str(index + 1))
        elif index == 4:
            labels.append("OT")
        else:
            labels.append(f"{index - 3}OT")
    return labels


def _team_box(competitor: dict, status: str, player_blocks: dict, team_blocks: dict) -> dict:
    identity = _identity(competitor)
    block = player_blocks.get(identity["team_id"]) or {}
    # The summary header team omits the logo and the short name; the box block has both.
    identity = _identity(competitor, block.get("team") or {})
    starters, bench, dnp = _players(block, live=status == "live")
    totals = _totals(team_blocks.get(identity["team_id"]) or {}, starters + bench, _score(competitor, status))
    _attach_usage(starters, bench, totals, started=status != "scheduled")
    return {
        **identity,
        "score": _score(competitor, status),
        "winner": bool(competitor.get("winner")) if status == "final" else False,
        "linescores": _linescores(competitor),
        "starters": starters,
        "bench": bench,
        "did_not_play": dnp,
        "totals": totals,
        "shooting": _shooting(team_blocks.get(identity["team_id"]) or {}),
    }


def _clock(raw: str) -> str:
    """ESPN writes the last minute as seconds ("34.6") and zero as "0.0"."""
    text = raw.strip()
    if not text or ":" in text:
        return text
    try:
        seconds = float(text)
    except ValueError:
        return text
    if seconds <= 0:
        return "0:00"
    whole = int(seconds)
    tenths = int(round((seconds - whole) * 10))
    if tenths == 10:
        whole += 1
        tenths = 0
    if whole >= 60:
        return "1:00"
    if tenths == 0:
        return f"0:{whole:02d}"
    return f"0:{whole:02d}.{tenths}"


def _play_kind(raw: dict) -> str:
    if raw.get("scoringPlay"):
        return "score"
    label = str((raw.get("type") or {}).get("text") or "")
    if label == "Substitution":
        return "sub"
    if label in ("End Period", "End Game"):
        return "period"
    if "Timeout" in label:
        return "timeout"
    return "play"


def _plays(payload: dict) -> list[dict]:
    plays = []
    for index, raw in enumerate(payload.get("plays") or []):
        if not isinstance(raw, dict):
            continue
        text = str(raw.get("text") or "").replace("\n", " ").strip()
        if not text:
            continue
        period = raw.get("period") or {}
        try:
            period_number = int(period.get("number") or 0)
        except (TypeError, ValueError):
            period_number = 0
        team_id = str((raw.get("team") or {}).get("id") or "")
        try:
            points = int(raw.get("scoreValue") or 0)
        except (TypeError, ValueError):
            points = 0
        try:
            away_score = int(raw.get("awayScore") or 0)
            home_score = int(raw.get("homeScore") or 0)
        except (TypeError, ValueError):
            away_score = home_score = 0
        scoring = bool(raw.get("scoringPlay"))
        athlete_ids = []
        for participant in raw.get("participants") or []:
            athlete_id = str(((participant or {}).get("athlete") or {}).get("id") or "") if isinstance(participant, dict) else ""
            if athlete_id and athlete_id not in athlete_ids:
                athlete_ids.append(athlete_id)
        plays.append({
            "id": str(raw.get("id") or index),
            "period": period_number,
            "clock": _clock(str((raw.get("clock") or {}).get("displayValue") or "")),
            "wallclock": str(raw.get("wallclock") or ""),
            "text": text,
            "team_id": team_id,
            "scoring": scoring,
            "points": points if scoring else 0,
            "away_score": away_score,
            "home_score": home_score,
            "kind": _play_kind(raw),
            "athlete_ids": athlete_ids,
        })
    return plays


def _players(block: dict, *, live: bool) -> tuple[list[dict], list[dict], list[dict]]:
    statistics = (block.get("statistics") or [{}])[0]
    names = statistics.get("names") or []
    index = {name: i for i, name in enumerate(names)}
    starters, bench, dnp = [], [], []
    for athlete in statistics.get("athletes") or []:
        person = athlete.get("athlete") or {}
        name = person.get("displayName") or person.get("shortName") or ""
        if not name:
            continue
        if athlete.get("didNotPlay"):
            dnp.append({
                "player_id": str(person.get("id") or ""),
                "name": name,
                "jersey": _jersey(person),
                "position": (person.get("position") or {}).get("abbreviation") or "",
                "reason": str(athlete.get("reason") or ""),
            })
            continue
        # ESPN leaves `active` on the five who closed a finished game. The page
        # only wants who is on the floor while the game is in progress.
        line = _player_line(athlete, index, on_court=live and bool(athlete.get("active")))
        if athlete.get("starter"):
            starters.append(line)
        else:
            bench.append(line)
    return starters, bench, dnp


def _jersey(person: dict) -> str:
    raw = person.get("jersey")
    if raw in (None, ""):
        return ""
    return str(raw).strip()


def _player_line(athlete: dict, index: dict[str, int], *, on_court: bool) -> dict:
    person = athlete.get("athlete") or {}
    values = athlete.get("stats") or []
    line = {
        "player_id": str(person.get("id") or ""),
        "name": person.get("displayName") or person.get("shortName") or "Unknown",
        "jersey": _jersey(person),
        "position": (person.get("position") or {}).get("abbreviation") or "",
        "ejected": bool(athlete.get("ejected")),
        "on_court": on_court,
    }
    for espn_name, key in _PLAYER_STATS:
        slot = index.get(espn_name)
        raw = values[slot] if slot is not None and slot < len(values) else ""
        line[key] = "" if raw in (None, "--") else str(raw)
    return line


def _stat_display(block: dict) -> dict[str, str]:
    out = {}
    for item in block.get("statistics") or []:
        name = item.get("name")
        if name:
            out[name] = str(item.get("displayValue") or "")
    return out


def _first(stats: dict[str, str], *names: str) -> str:
    for name in names:
        if stats.get(name):
            return stats[name]
    return ""


def _totals(block: dict, players: list[dict], score: int | None) -> dict[str, str]:
    stats = _stat_display(block)
    points = str(score) if score is not None else _sum_numbers(players, "pts")
    # A game that has not tipped off carries season averages in this block
    # (fieldGoalPct, avgPoints), not a box score. Leave those off the page.
    if "fieldGoalsMade-fieldGoalsAttempted" not in stats and not players:
        blank = {key: "" for _, key in _PLAYER_STATS}
        blank["pts"] = points
        return blank
    return {
        "min": _sum_minutes(players),
        "pts": points,
        "fg": _first(stats, "fieldGoalsMade-fieldGoalsAttempted"),
        "fg3": _first(stats, "threePointFieldGoalsMade-threePointFieldGoalsAttempted"),
        "ft": _first(stats, "freeThrowsMade-freeThrowsAttempted"),
        "reb": _first(stats, "totalRebounds") or _sum_numbers(players, "reb"),
        "ast": _first(stats, "assists") or _sum_numbers(players, "ast"),
        "tov": _first(stats, "totalTurnovers", "turnovers") or _sum_numbers(players, "tov"),
        "stl": _first(stats, "steals") or _sum_numbers(players, "stl"),
        "blk": _first(stats, "blocks") or _sum_numbers(players, "blk"),
        "oreb": _first(stats, "offensiveRebounds") or _sum_numbers(players, "oreb"),
        "dreb": _first(stats, "defensiveRebounds") or _sum_numbers(players, "dreb"),
        "pf": _first(stats, "fouls") or _sum_numbers(players, "pf"),
        "plus_minus": "",
    }


def _shooting(block: dict) -> dict[str, str]:
    stats = _stat_display(block)
    if "fieldGoalsMade-fieldGoalsAttempted" not in stats:
        return {
            "fg_pct": "",
            "fg3_pct": "",
            "ft_pct": "",
            "points_in_paint": "",
            "fast_break_points": "",
            "turnover_points": "",
            "largest_lead": "",
        }
    return {
        "fg_pct": _first(stats, "fieldGoalPct"),
        "fg3_pct": _first(stats, "threePointFieldGoalPct"),
        "ft_pct": _first(stats, "freeThrowPct"),
        "points_in_paint": _first(stats, "pointsInPaint"),
        "fast_break_points": _first(stats, "fastBreakPoints"),
        "turnover_points": _first(stats, "turnoverPoints"),
        "largest_lead": _first(stats, "largestLead"),
    }


def _attach_usage(starters: list[dict], bench: list[dict], totals: dict, *, started: bool) -> None:
    """USG% for each player who played, same per-game rate as Trends and With / Without.

    A live box and a final box both run through here on every parse, so the
    number refreshes with the ESPN poll and is present on past games too.
    A game that has not tipped off is left blank: ESPN fills those rows with
    season averages, not a box.
    """
    players = [*starters, *bench]
    totals["usg"] = ""
    if not started:
        for player in players:
            player["usg"] = ""
        return
    # The team block is the official possessions. Without its field-goal line
    # (a partial or missing box), sum the players who have a line.
    if "-" in str(totals.get("fg") or ""):
        t_fga = _attempts(totals.get("fg"))
        t_fta = _attempts(totals.get("ft"))
        t_tov = _number(totals.get("tov"))
    else:
        t_fga = sum(_attempts(player.get("fg")) for player in players)
        t_fta = sum(_attempts(player.get("ft")) for player in players)
        t_tov = sum(_number(player.get("tov")) for player in players)
    minutes = [_minutes(player.get("min")) for player in players]
    team_min = sum(minutes)
    possessions = t_fga + 0.44 * t_fta + t_tov
    for player, played in zip(players, minutes):
        if played <= 0 or possessions == 0:
            player["usg"] = ""
            continue
        rate = _usage_pct(
            _attempts(player.get("fg")),
            _attempts(player.get("ft")),
            _number(player.get("tov")),
            played,
            t_fga,
            t_fta,
            t_tov,
            team_min,
        )
        player["usg"] = f"{rate:.1f}%"


def _usage_pct(p_fga: float, p_fta: float, p_tov: float, p_min: float, t_fga: float, t_fta: float, t_tov: float, t_min: float) -> float:
    """Dean Oliver: 100 * (FGA + 0.44*FTA + TOV) * (team minutes / 5) / (minutes * team possessions)."""
    denom = p_min * (t_fga + 0.44 * t_fta + t_tov)
    if denom == 0:
        return 0.0
    return 100 * (p_fga + 0.44 * p_fta + p_tov) * (t_min / 5) / denom


def _attempts(made_attempted) -> float:
    text = str(made_attempted or "")
    if "-" not in text:
        return 0.0
    try:
        return float(text.split("-", 1)[1].strip())
    except ValueError:
        return 0.0


def _number(raw) -> float:
    text = str(raw or "").strip().lstrip("+")
    if not text:
        return 0.0
    try:
        return float(text)
    except ValueError:
        return 0.0


def _minutes(raw) -> float:
    """Whole minutes, or minutes:seconds while a game is live."""
    text = str(raw or "").strip()
    if not text:
        return 0.0
    if ":" in text:
        head, _, tail = text.partition(":")
        try:
            return float(head) + float(tail) / 60.0
        except ValueError:
            return 0.0
    try:
        return float(text)
    except ValueError:
        return 0.0


def _sum_numbers(players: list[dict], key: str) -> str:
    total = 0
    seen = False
    for player in players:
        raw = str(player.get(key) or "").lstrip("+")
        try:
            total += int(float(raw))
            seen = True
        except ValueError:
            continue
    return str(total) if seen else ""


def _sum_minutes(players: list[dict]) -> str:
    total = 0
    seen = False
    for player in players:
        raw = str(player.get("min") or "")
        if not raw:
            continue
        head = raw.split(":")[0]
        try:
            total += int(float(head))
            seen = True
        except ValueError:
            return ""
    return str(total) if seen else ""
