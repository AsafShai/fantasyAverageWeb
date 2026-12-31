import asyncio
import hashlib
import json
import logging
import re
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx
import pypdfium2 as pdfium

from app.config import settings
from app.models.injury_models import InjuryBadge, InjuryRecord, InjuryNotification
from app.services.db_service import get_db_service, seconds_since_db_use
from app.utils.pdf_words import extract_words
from app.utils.request_context import start_job_run
from app.utils.ssl_context import shared_ssl_context
from app.utils.memory import trim_memory

logger = logging.getLogger(__name__)

NY_TZ = ZoneInfo("America/New_York")

# In-memory state
injury_store: dict[str, InjuryRecord] = {}
sse_subscribers: list[asyncio.Queue] = []
notification_history: list[InjuryNotification] = []
MAX_NOTIFICATION_HISTORY = 150
last_report_time: str | None = None

# Report changes waiting to be written to player_injury_status, keyed
# "team|player"; the newest change per player wins. While the process runs
# injury_store is the source of truth and the table only carries statuses and
# last_update across restarts, so the writes are not made on every 15-minute
# report: a write to a sleeping database wakes the scale-to-zero compute for at
# least five minutes. They ride along instead: a poll flushes the queue when
# this process used the database in the last DB_AWAKE_WINDOW_S (still awake, so
# the write costs no wake of its own), and otherwise only once the oldest queued
# change has waited DB_FLUSH_INTERVAL_S; always on shutdown. The wait does not
# shift the stamps: each write carries its record's own last_update. A crash
# loses at most a day of last_update stamps; the statuses come back with the
# next report.
DB_FLUSH_INTERVAL_S = 24 * 3600.0
# Below Neon's five-minute suspend timeout, with a margin for the flush itself.
DB_AWAKE_WINDOW_S = 240.0
_pending_db_writes: dict[str, InjuryRecord | tuple[str, str]] = {}
# When the oldest queued change was first seen by a poll (monotonic); None while
# nothing is queued.
_oldest_change_at: float | None = None
# On a deploy the new process reads the table before the old one stops and
# writes its queue. These players' stamps were not in the table at startup, so
# they were given the startup time; recheck_startup_stamps looks once more when
# the old process is gone, while the database is still awake from the startup.
STAMP_RECHECK_DELAY_S = 90.0
_startup_stamped: set[str] = set()


class _StatusChange(InjuryRecord):
    """A queued record whose status this process saw change, so its last_update
    is exact and replaces the table's. Any other queued record (its team was not
    in memory: a restart, or the team's first report in a while) may only be new
    to this process, and must not restamp a row that already has its status."""


# What player_injury_status holds (pending writes included), keyed
# "team|player", for the pages that tag players by status. Not injury_store:
# that holds only the teams the latest report covers, while the table keeps
# every other team's last statuses. Loaded with initialize(), or on first use.
_table_rows: dict[str, dict] | None = None


def _queue_upsert(record: InjuryRecord, *, seen_changing: bool = False) -> None:
    key = f"{record.team}|{record.player}"
    _pending_db_writes[key] = _StatusChange(**record.model_dump()) if seen_changing else record
    if _table_rows is not None:
        _table_rows[key] = {"team": record.team, "player": record.player, "status": record.status}


def _queue_delete(team: str, player: str) -> None:
    key = f"{team}|{player}"
    _pending_db_writes[key] = (team, player)
    if _table_rows is not None:
        _table_rows.pop(key, None)


def _load_table_rows(rows: list[dict]) -> None:
    """Mirror the table's rows, with the changes still queued applied on top."""
    global _table_rows
    _table_rows = {
        f"{r['team']}|{r['player']}": {"team": r["team"], "player": r["player"], "status": r.get("status")}
        for r in rows
    }
    for key, change in _pending_db_writes.items():
        if isinstance(change, InjuryRecord):
            _table_rows[key] = {"team": change.team, "player": change.player, "status": change.status}
        else:
            _table_rows.pop(key, None)


def report_version() -> str:
    """Hash of the current report. last_report_time moves on every 15-minute
    fetch; this moves only when a record changes, so a client can skip the
    full report while it stays the same."""
    rows = sorted(record.model_dump_json() for record in injury_store.values())
    return hashlib.sha1("\n".join(rows).encode()).hexdigest()[:12]


def get_utc_now_str() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _floored_report_time_utc() -> str:
    """The time of the report for the current 15-minute mark, as UTC ISO."""
    now_ny = datetime.now(NY_TZ)
    floored_minute = (now_ny.minute // 15) * 15
    report_dt = now_ny.replace(minute=floored_minute, second=0, microsecond=0)
    return report_dt.astimezone(timezone.utc).isoformat(timespec="minutes")


def get_current_pdf_url() -> str:
    """Build the URL for the most recent 15-minute interval in NY time."""
    now_ny = datetime.now(NY_TZ)
    floored_minute = (now_ny.minute // 15) * 15
    rounded = now_ny.replace(minute=floored_minute, second=0, microsecond=0)
    date_str = rounded.strftime("%Y-%m-%d")
    time_str = rounded.strftime("%I_%M%p")  # e.g. "03_30AM"
    return f"https://ak-static.cms.nba.com/referee/injury/Injury-Report_{date_str}_{time_str}.pdf"


def compute_next_trigger() -> datetime:
    """Return the next :00:00, :15:00, :30:00, or :45:00 moment in NY time."""
    now_ny = datetime.now(NY_TZ)
    for mark in [0, 15, 30, 45]:
        candidate = now_ny.replace(minute=mark, second=0, microsecond=0)
        if candidate > now_ny:
            return candidate
    return (now_ny + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)


# Why the latest fetch_pdf_bytes returned None; the scheduler reports it only
# once every retry for a mark has failed (the CDN 403s briefly at most marks).
last_fetch_error: str | None = None


async def fetch_pdf_bytes(url: str) -> bytes | None:
    """Fetch PDF bytes. Returns None if unavailable."""
    global last_fetch_error
    try:
        async with httpx.AsyncClient(timeout=30.0, verify=shared_ssl_context()) as client:
            response = await client.get(url, follow_redirects=True)
            if response.status_code == 200:
                last_fetch_error = None
                return response.content
            last_fetch_error = f"HTTP {response.status_code}"
    except httpx.HTTPError as e:
        last_fetch_error = f"{type(e).__name__}: {e}"
    logger.debug(f"Injury PDF fetch failed ({last_fetch_error}): {url}")
    return None


_GAME_TIME_RE = re.compile(r'^(\d{1,2}:\d{2})\s*(?:\(ET\))?\s*', re.IGNORECASE)
_PDF_DATE_RE = re.compile(r'^(\d{2}/\d{2}/\d{4})$')


def parse_game_time_utc(game: str, game_date: date) -> str | None:
    """Parse ET time (12h PM, no AM/PM marker) from game string and return as UTC ISO string."""
    if not game:
        return None
    m = _GAME_TIME_RE.match(game)
    if not m:
        return None
    try:
        t = datetime.strptime(m.group(1), "%H:%M")
        hour = t.hour if t.hour >= 12 else t.hour + 12
        et_dt = datetime(game_date.year, game_date.month, game_date.day,
                         hour, t.minute, tzinfo=NY_TZ)
        utc_dt = et_dt.astimezone(timezone.utc)
        return utc_dt.isoformat(timespec="minutes")
    except Exception:
        return None


# NBA tricodes as they appear in the report's Matchup column (e.g. "MIL@ORL"),
# mapped to the team names the parser produces from the Team column.
NBA_TRICODE_TEAM_NAMES: dict[str, str] = {
    "ATL": "Atlanta Hawks", "BOS": "Boston Celtics", "BKN": "Brooklyn Nets",
    "CHA": "Charlotte Hornets", "CHI": "Chicago Bulls", "CLE": "Cleveland Cavaliers",
    "DAL": "Dallas Mavericks", "DEN": "Denver Nuggets", "DET": "Detroit Pistons",
    "GSW": "Golden State Warriors", "HOU": "Houston Rockets", "IND": "Indiana Pacers",
    "LAC": "LA Clippers", "LAL": "Los Angeles Lakers", "MEM": "Memphis Grizzlies",
    "MIA": "Miami Heat", "MIL": "Milwaukee Bucks", "MIN": "Minnesota Timberwolves",
    "NOP": "New Orleans Pelicans", "NYK": "New York Knicks", "OKC": "Oklahoma City Thunder",
    "ORL": "Orlando Magic", "PHI": "Philadelphia 76ers", "PHX": "Phoenix Suns",
    "POR": "Portland Trail Blazers", "SAC": "Sacramento Kings", "SAS": "San Antonio Spurs",
    "TOR": "Toronto Raptors", "UTA": "Utah Jazz", "WAS": "Washington Wizards",
}

_MATCHUP_RE = re.compile(r"([A-Z]{2,3})@([A-Z]{2,3})")


@dataclass
class InjuryReport:
    records: list[InjuryRecord]
    # Teams whose injury list this report is authoritative for: every team with
    # a game in the report that has submitted, including teams with nobody
    # listed (the NBA omits them from the Team column entirely). A player of
    # one of these teams who is missing from the report is no longer injured.
    reported_teams: set[str] = field(default_factory=set)
    # Per game date: every team with a game in the report, and the subset that
    # has submitted its list for that game (a team can be submitted for today
    # and NOT YET SUBMITTED for tomorrow).
    teams_playing_by_date: dict[date, set[str]] = field(default_factory=dict)
    submitted_by_date: dict[date, set[str]] = field(default_factory=dict)


def parse_injury_pdf(pdf_bytes: bytes) -> list[InjuryRecord]:
    """Extract injury records from NBA injury report PDF using word positions."""
    return parse_injury_report(pdf_bytes).records


def parse_injury_report(pdf_bytes: bytes) -> InjuryReport:
    """Parse the NBA injury report PDF into records plus the teams it covers."""
    COL_GAME_DATE = (10, 110)
    COL_GAME_TIME = (110, 190)
    COL_MATCHUP   = (190, 255)
    COL_TEAM      = (255, 415)
    COL_PLAYER    = (415, 575)
    COL_STATUS    = (575, 650)
    COL_REASON    = (650, 9999)

    report_date = datetime.now(NY_TZ).date()
    DATE_PARSE_FMTS = ["%m/%d/%Y", "%Y-%m-%d"]

    HEADER_WORDS = {"gamedate", "gametime", "matchup", "team", "playername", "currentstatus", "reason"}
    TITLE_WORDS = {"injury", "report:"}

    PAGE_FOOTER_RE = re.compile(r"^page\d+of\d+$", re.IGNORECASE)
    VALID_STATUSES = {"Out", "Questionable", "Doubtful", "Probable", "Available"}
    CAMEL_SPLIT_RE = re.compile(r"(?<=[a-z])(?=[A-Z])(?<!Mc)(?<!Mac)|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-z])(?=\d)")

    def split_camel(s: str) -> str:
        return CAMEL_SPLIT_RE.sub(" ", s)

    SUFFIX_RE = re.compile(r"(Jr\.|Sr\.|II|III|IV|V)$")
    INJURY_ILLNESS_RE = re.compile(r"^(?:Injury/Illness|Illness)-(.+)$")

    WORD_BOUNDARY_RE = re.compile(r"(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-zA-Z])(?=\d)|(?<=\d)(?=[A-Z][a-z])")

    PREP_RE = re.compile(r"(?<=[a-z]{3})(to|of|at|for|the|and|or|with|from|by)(?=[A-Z])")
    LOWERCASE_WORD_RE = re.compile(r"([a-z])(recovery|reconditioning|management|surgery|sprain|strain|contusion|soreness|irritation|impingement|thrombosis)(\b)", re.IGNORECASE)

    def fmt(s: str) -> str:
        s = s.replace(";", " ").replace("/", " ").strip()
        s = PREP_RE.sub(r" \1 ", s)
        s = LOWERCASE_WORD_RE.sub(r"\1 \2\3", s)
        return WORD_BOUNDARY_RE.sub(" ", s).strip()

    def format_injury(raw: str) -> str:
        if not raw:
            return ""
        raw = raw.strip()
        m = INJURY_ILLNESS_RE.search(raw)
        if m:
            body = m.group(1).rstrip(";.-")
            if ";" in body:
                location, detail = body.split(";", 1)
                location = fmt(location.strip())
                detail = fmt(detail.strip()).rstrip(".")
                if detail and detail not in ("-", "."):
                    return f"{location} - {detail}"
                return location
            return fmt(body.strip())
        raw = raw.rstrip(";.-")
        if not raw or raw in (".", "-", ";"):
            return ""
        return fmt(raw)

    def format_player(raw: str) -> str:
        if "," not in raw:
            return raw
        last, first = raw.split(",", 1)
        last = SUFFIX_RE.sub(r" \1", last.strip()).strip()
        return f"{first.strip()} {last}"

    def col_of(x: float) -> str | None:
        for name, (lo, hi) in [
            ("date", COL_GAME_DATE), ("time", COL_GAME_TIME),
            ("matchup", COL_MATCHUP), ("team", COL_TEAM),
            ("player", COL_PLAYER), ("status", COL_STATUS), ("reason", COL_REASON),
        ]:
            if lo <= x < hi:
                return name
        return None

    all_words: list[dict] = []
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        for page_idx in range(len(pdf)):
            page_offset = page_idx * 10000
            page = pdf[page_idx]
            try:
                for word in extract_words(page):
                    word["top"] = word["top"] + page_offset
                    all_words.append(word)
            finally:
                page.close()
    finally:
        pdf.close()

    rows: dict[float, dict[str, list[str]]] = {}
    not_submitted_ys: set[float] = set()
    for word in all_words:
        text_lower = word["text"].lower().replace(" ", "")
        if text_lower in HEADER_WORDS or text_lower in TITLE_WORDS:
            continue
        if PAGE_FOOTER_RE.match(text_lower):
            continue
        if text_lower == "notyetsubmitted":
            y = round(word["top"])
            not_submitted_ys.add(y)
            rows.setdefault(y, {})
            continue
        col = col_of(word["x0"])
        if col is None:
            continue
        y = round(word["top"])
        rows.setdefault(y, {}).setdefault(col, []).append(word["text"])

    sorted_ys = sorted(rows)
    current_game = ""
    current_team = ""
    current_date = report_date

    def _parse_pdf_date(raw: str) -> date | None:
        for fmt in DATE_PARSE_FMTS:
            try:
                return datetime.strptime(raw, fmt).date()
            except ValueError:
                continue
        return None

    def _game_key(game: str, game_date: date) -> tuple[date, str] | None:
        m = _MATCHUP_RE.search(game)
        return (game_date, m.group(0)) if m else None

    games: set[tuple[date, str]] = set()
    not_submitted: set[tuple[str, tuple[date, str]]] = set()

    row_data: list[dict] = []
    for y in sorted_ys:
        cells = {k: " ".join(v) for k, v in rows[y].items()}
        date_str = cells.get("date", "").strip()
        time_   = cells.get("time", "").strip()
        matchup = cells.get("matchup", "").strip()
        team    = cells.get("team", "").strip()
        player  = cells.get("player", "").strip()
        status  = cells.get("status", "").strip()
        reason  = cells.get("reason", "").strip()

        if date_str:
            parsed = _parse_pdf_date(date_str)
            if parsed:
                current_date = parsed
                current_game = ""

        if time_ or matchup:
            if matchup and not time_:
                time_match = re.match(r'^(.*?)\s+\S+@\S+$', current_game)
                prev_time = time_match.group(1).strip() if time_match else ""
                current_game = " ".join(p for p in [prev_time, matchup] if p)
            else:
                current_game = " ".join(p for p in [time_, matchup] if p)
        if team:
            current_team = split_camel(team)

        game_key = _game_key(current_game, current_date)
        if game_key:
            games.add(game_key)
            if y in not_submitted_ys and current_team:
                not_submitted.add((current_team, game_key))

        row_data.append({
            "y": y, "player": player, "status": status, "reason": reason,
            "game": current_game, "team": current_team, "game_date": current_date,
        })

    player_ys = [row["y"] for row in row_data if row["player"] and row["status"] in VALID_STATUSES]

    reason_chunks: dict[float, list[str]] = {}
    for row in row_data:
        if not row["reason"] or row["player"]:
            continue
        ry = row["y"]
        prev_ys = [py for py in player_ys if py <= ry]
        next_ys = [py for py in player_ys if py > ry]
        prev_y = prev_ys[-1] if prev_ys else None
        next_y = next_ys[0] if next_ys else None
        if prev_y is None:
            nearest_y = next_y
        elif next_y is None:
            nearest_y = prev_y
        else:
            nearest_y = prev_y if (ry - prev_y) <= (next_y - ry) else next_y
        reason_chunks.setdefault(nearest_y, []).append(row["reason"])

    claimed_reasons: set[float] = set()
    page_break_merges: dict[float, str] = {}

    sorted_player_rows = [r for r in row_data if r["player"] and r["status"] in VALID_STATUSES]
    for i, row in enumerate(sorted_player_rows):
        raw_inline = row["reason"]
        if not raw_inline.endswith(";"):
            continue
        next_player_y = sorted_player_rows[i + 1]["y"] if i + 1 < len(sorted_player_rows) else float("inf")
        orphans = [
            r for r in row_data
            if not r["player"] and r["reason"]
            and r["y"] > row["y"]
            and r["y"] < next_player_y
        ]
        if orphans:
            cont = orphans[0]
            continuation = fmt(cont["reason"])
            page_break_merges[row["y"]] = raw_inline.rstrip(";") + ";" + continuation
            claimed_reasons.add(cont["y"])

    raw_records: list[tuple[float, str, InjuryRecord]] = []
    for row in row_data:
        if not row["player"] or row["status"] not in VALID_STATUSES or not row["team"]:
            continue
        filtered_extra = []
        for r_text in reason_chunks.get(row["y"], []):
            y_of_r = next((rd["y"] for rd in row_data if not rd["player"] and rd["reason"] == r_text and rd["y"] in claimed_reasons), None)
            if y_of_r is None:
                filtered_extra.append(r_text)
        all_reasons = filtered_extra + ([row["reason"]] if row["reason"] else [])
        if row["y"] in page_break_merges:
            all_reasons = filtered_extra + [page_break_merges[row["y"]]]
        raw_reason = " ".join(all_reasons)
        raw_records.append((row["y"], raw_reason, InjuryRecord(
            game=row["game"],
            team=row["team"],
            player=format_player(row["player"]),
            status=row["status"],
            injury=format_injury(raw_reason),
            last_update="",
            game_time_utc=parse_game_time_utc(row["game"], row["game_date"]),
            game_date=row["game_date"].isoformat(),
        )))

    records = [rec for _, _, rec in raw_records]

    reported_teams = {rec.team for rec in records}
    teams_playing_by_date: dict[date, set[str]] = {}
    submitted_by_date: dict[date, set[str]] = {}
    for _, _, rec in raw_records:
        if rec.game_date:
            submitted_by_date.setdefault(date.fromisoformat(rec.game_date), set()).add(rec.team)
    for game_key in games:
        game_date = game_key[0]
        m = _MATCHUP_RE.fullmatch(game_key[1])
        for code in m.groups():
            name = NBA_TRICODE_TEAM_NAMES.get(code)
            if not name:
                continue
            teams_playing_by_date.setdefault(game_date, set()).add(name)
            if (name, game_key) not in not_submitted:
                reported_teams.add(name)
                submitted_by_date.setdefault(game_date, set()).add(name)
    for game_date, teams in submitted_by_date.items():
        teams_playing_by_date.setdefault(game_date, set()).update(teams)

    return InjuryReport(
        records=records,
        reported_teams=reported_teams,
        teams_playing_by_date=teams_playing_by_date,
        submitted_by_date=submitted_by_date,
    )


def _parse_and_trim(pdf_bytes: bytes) -> InjuryReport:
    """parse_injury_report, then hand the parse's freed memory back to the OS.

    This runs every 15 minutes all day, and glibc keeps freed arenas mapped
    until trimmed. With pdfplumber (pdfminer's page objects sat in reference
    cycles until a full collection) an untrimmed parse left ~18 MB resident;
    the pdfium parse peaks at ~3 MB and leaves ~2 MB, but the trim stays cheap
    insurance.
    """
    report = parse_injury_report(pdf_bytes)
    trim_memory()
    return report


def compute_diff(
    old_store: dict[str, InjuryRecord],
    new_records: list[InjuryRecord],
    now_il: str,
    reported_teams: set[str] | None = None,
) -> list[InjuryNotification]:
    """Detect status changes, additions, and removals between old store and new records.

    reported_teams: teams the report covers even with nobody listed (see
    InjuryReport); their stored players missing from the report are removed.
    """
    notifications: list[InjuryNotification] = []

    new_by_key: dict[str, InjuryRecord] = {}
    teams_in_new: set[str] = set(reported_teams or ())
    for record in new_records:
        key = f"{record.team}|{record.player}"
        new_by_key[key] = record
        teams_in_new.add(record.team)

    # Added or status-changed players
    for key, new_rec in new_by_key.items():
        if key not in old_store:
            notifications.append(InjuryNotification(
                type="added",
                player=new_rec.player,
                team=new_rec.team,
                new_status=new_rec.status,
                timestamp=now_il,
            ))
        elif old_store[key].status != new_rec.status:
            notifications.append(InjuryNotification(
                type="status_change",
                player=new_rec.player,
                team=new_rec.team,
                old_status=old_store[key].status,
                new_status=new_rec.status,
                timestamp=now_il,
            ))

    # Removed players — only if their team is covered by the new report
    for key, old_rec in old_store.items():
        if key not in new_by_key and old_rec.team in teams_in_new:
            notifications.append(InjuryNotification(
                type="removed",
                player=old_rec.player,
                team=old_rec.team,
                old_status=old_rec.status,
                timestamp=now_il,
            ))

    return notifications


def build_updated_store(
    old_store: dict[str, InjuryRecord],
    new_records: list[InjuryRecord],
    notifications: list[InjuryNotification],
    now_il: str,
) -> dict[str, InjuryRecord]:
    """Build new store: preserve last_update for unchanged records, set now_il for changed ones."""
    changed_keys = {f"{n.team}|{n.player}" for n in notifications}
    new_store: dict[str, InjuryRecord] = {}
    for record in new_records:
        key = f"{record.team}|{record.player}"
        if key in changed_keys or key not in old_store:
            new_store[key] = record.model_copy(update={"last_update": now_il})
        else:
            new_store[key] = record.model_copy(update={"last_update": old_store[key].last_update})
    return new_store


TTL_HOURS = 48


def _parse_timestamp(ts: str) -> datetime | None:
    try:
        return datetime.fromisoformat(ts)
    except ValueError:
        return None


def _prune_notification_history() -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=TTL_HOURS)
    to_remove = [n for n in notification_history if (t := _parse_timestamp(n.timestamp)) and t < cutoff]
    for notif in to_remove:
        notification_history.remove(notif)


async def broadcast_notifications(notifications: list[InjuryNotification]) -> None:
    for notif in notifications:
        notification_history.insert(0, notif)
    del notification_history[MAX_NOTIFICATION_HISTORY:]
    _prune_notification_history()
    for queue in list(sse_subscribers):
        for notif in notifications:
            await queue.put(notif)


async def broadcast_fetch_update(report_time: str) -> None:
    global last_report_time
    last_report_time = report_time
    payload = json.dumps({"report_time": report_time})
    for queue in list(sse_subscribers):
        await queue.put({"_event": "fetch_update", "data": payload})


def _patch_cached_matchups(
    notifications: list[InjuryNotification], new_store: dict[str, InjuryRecord]
) -> None:
    """Push this report's changes into the cached matchup slates, mirroring what the
    injury table now holds (Available and removed players have no row)."""
    from app.routes.matchups import apply_injury_changes
    from app.utils.name_matching import normalize_player_name

    changes: dict[str, str | None] = {}
    for notif in notifications:
        status = None
        if notif.type in ("added", "status_change"):
            record = new_store.get(f"{notif.team}|{notif.player}")
            if record is not None and record.status != "Available":
                status = record.status
        changes[normalize_player_name(notif.player)] = status
    apply_injury_changes(changes)


# The latest report's view of each game date it covers, keyed by ISO date. A
# report lists today's games (and often tomorrow's); a date is replaced only by
# a report that covers it, so a late report that already moved on to tomorrow
# does not drop today's statuses. Dates before today are pruned.
@dataclass
class DateReport:
    report_time: str | None
    # Full team names with a game that date, and those that have submitted.
    teams_playing: set[str]
    submitted: set[str]
    # normalized player name -> record, Available included (listed = healthy).
    records: dict[str, InjuryRecord]


_reports_by_date: dict[str, DateReport] = {}


def today_et() -> date:
    return datetime.now(NY_TZ).date()


# The last games of a night end after midnight ET. The pages keep showing that
# night until 09:00 ET, and until then its report still answers for it.
_NIGHT_ENDS = timedelta(hours=9)


def night_et() -> date:
    """The NBA night that is on or just over: yesterday until 09:00 ET."""
    return (datetime.now(NY_TZ) - _NIGHT_ENDS).date()


def _store_report_dates(report: InjuryReport, report_time: str | None) -> None:
    from app.utils.name_matching import normalize_player_name

    dates = set(report.teams_playing_by_date) | set(report.submitted_by_date)
    for game_date in dates:
        records = {
            normalize_player_name(rec.player): rec
            for rec in report.records
            if rec.game_date == game_date.isoformat()
        }
        _reports_by_date[game_date.isoformat()] = DateReport(
            report_time=report_time,
            teams_playing=set(report.teams_playing_by_date.get(game_date, ())),
            submitted=set(report.submitted_by_date.get(game_date, ())),
            records=records,
        )
    cutoff = (today_et() - timedelta(days=1)).isoformat()  # last night's late games may still be on
    for key in [k for k in _reports_by_date if k < cutoff]:
        del _reports_by_date[key]


def date_report(day: date) -> DateReport | None:
    return _reports_by_date.get(day.isoformat())


# ESPN fantasy basketball injuryStatus -> the label shown. ESPN's NBA statuses
# are OUT, DAY_TO_DAY and SUSPENSION (Questionable/Doubtful/Probable are its
# football ones); anything else is title-cased rather than hidden. ACTIVE (and
# anything empty) shows no badge.
_ESPN_STATUS_LABELS = {
    "OUT": "Out",
    "DAY_TO_DAY": "Day-To-Day",
    # IR is a fantasy roster slot, not an NBA status; should ESPN ever send it, he is out.
    "INJURY_RESERVE": "Out",
    "SUSPENSION": "Suspended",
}
_ESPN_HEALTHY = {"", "ACTIVE", "NORMAL", "AVAILABLE"}


# Statuses the default minutes take as "does not play tonight": he gets 0 and
# his teammates' minutes move. Questionable, Probable and Day-To-Day are not
# believed either way, so he is assumed to play.
OUT_STATUSES = frozenset({"Out", "Doubtful", "Suspended"})


def espn_status_label(raw: str | None) -> str | None:
    if not isinstance(raw, str):
        return None
    key = raw.strip().upper()
    if key in _ESPN_HEALTHY:
        return None
    return _ESPN_STATUS_LABELS.get(key) or key.replace("_", " ").title()


def _matchup_of(game: str) -> str | None:
    m = _MATCHUP_RE.search(game or "")
    return m.group(0) if m else None


def build_injury_badges(
    day: date,
    today: date,
    report: DateReport | None,
    players: list[tuple[str, str | None, str | None]],
    upcoming: list[DateReport] | None = None,
    *,
    include_available: bool = False,
) -> list[InjuryBadge]:
    """One badge per player for `day`, by this rule:

    1. His team has submitted its NBA report for that day's game: the report
       decides. His listed status, or no badge if he is not listed. Explicit
       Available entries are hidden unless requested. ESPN is not consulted.
    2. His team has no game that day but has already submitted the report for
       its next game (`upcoming`: the reports of later dates, earliest first):
       that report decides, the same way. A game late in the ET evening is
       "tomorrow" in ET for hours after its report is out.
    3. Otherwise (report not submitted yet, or no report for that day or the
       next game): ESPN's injuryStatus, marked source="espn".
    4. A day before today: no badges; neither source says what his status was.
       (Last night, while its late games are on, still has its report: see
       injury_badges_from_frame.)

    players: (name, ESPN pro-team abbreviation, ESPN injuryStatus) for every
    player ESPN knows.
    """
    from app.utils.constants import NBA_TEAM_NAMES
    from app.utils.name_matching import normalize_player_name

    if day < today:
        return []
    submitted = report.submitted if report else set()
    playing = report.teams_playing if report else set()
    # (report, records) pairs that decide, and the teams each one covers.
    deciding: list[tuple[DateReport, dict[str, InjuryRecord]]] = []
    covered: set[str] = set(submitted)
    if report:
        deciding.append((report, report.records))
    decided_teams = set(playing)  # teams whose next game is `day`
    for later in upcoming or ():
        new_teams = later.teams_playing - decided_teams
        decided_teams |= new_teams
        later_covered = new_teams & later.submitted
        if not later_covered:
            continue
        covered |= later_covered
        deciding.append((later, {k: r for k, r in later.records.items() if r.team in later_covered}))

    badges: list[InjuryBadge] = []
    listed: set[str] = set()
    for src, records in deciding:
        for key, rec in records.items():
            if key in listed:
                continue
            listed.add(key)
            if rec.status == "Available" and not include_available:
                continue
            badges.append(InjuryBadge(
                player=rec.player, team=rec.team, team_name=rec.team, status=rec.status, source="report",
                injury=rec.injury, matchup=_matchup_of(rec.game),
                game_time_utc=rec.game_time_utc,
                report_time=src.report_time,
            ))
    seen: set[str] = set()
    for name, abbr, espn_status in players:
        key = normalize_player_name(name)
        if key in listed or key in seen:
            continue
        seen.add(key)
        team_name = NBA_TEAM_NAMES.get(abbr or "")
        if team_name is not None and team_name in covered:
            continue  # his team's report is in and he is not on it: healthy
        label = espn_status_label(espn_status)
        if label is None:
            continue
        if team_name is None:
            reason = None  # free agent
        elif report is None:
            reason = "no_report"
        elif team_name in playing:
            reason = "not_submitted"
        else:
            reason = "no_game"
        badges.append(InjuryBadge(
            player=name, team=abbr or "", team_name=team_name, status=label, source="espn", reason=reason,
        ))
    return badges


def espn_players(players_df) -> list[tuple[str, str | None, str | None]]:
    """(name, pro-team abbreviation, ESPN injuryStatus) from the ESPN players frame."""
    if players_df is None or "injury_status" not in getattr(players_df, "columns", []):
        return []
    return list(players_df.select(["Name", "Pro Team", "injury_status"]).iter_rows())


async def injury_badges(
    day: date | None = None, players_df=None, *, include_available: bool = False,
) -> list[InjuryBadge]:
    """THE injury status of every player for an ET day (today when omitted).
    Every reader (badges endpoint, depth chart, box score, matchups, B2B rest,
    Today hub) goes through this, so the rule in build_injury_badges is applied
    the same way everywhere. Pass players_df when the caller already has the
    ESPN players frame; otherwise it is read here (cached by DataProvider). If
    ESPN is unavailable the report's statuses still apply."""
    day = day or today_et()
    over = day < today_et()
    if over and day < night_et():
        return []
    if players_df is None and not over:
        try:
            from app.services.data_provider import DataProvider

            players_df = await DataProvider().get_players_df(stat_split_type_id=0)
        except Exception as e:
            logger.warning(f"ESPN players unavailable for injury statuses: {type(e).__name__}: {e}")
            players_df = None
    badges = injury_badges_from_frame(day, players_df, include_available=include_available)
    return with_return_dates(badges, await espn_return_dates() or {})


def with_return_dates(badges: list[InjuryBadge], returns: dict[str, date]) -> list[InjuryBadge]:
    """ESPN's statuses with the day ESPN expects each player back."""
    from app.utils.name_matching import normalize_player_name

    for badge in badges:
        if badge.source == "espn" and (back := returns.get(normalize_player_name(badge.player))) is not None:
            badge.return_date = back.isoformat()
    return badges


def injury_badges_from_frame(
    day: date, players_df, *, espn_fallback: bool = True, include_available: bool = False,
) -> list[InjuryBadge]:
    """injury_badges for a caller that already holds the ESPN players frame and
    cannot await (it reads only memory). espn_fallback=False keeps the NBA
    report's statuses only: a team without a report for the day has none."""
    today = today_et()
    if day < today:
        if day < night_et():
            return []
        # Past midnight, and the late games are on: the night's own report, and
        # nothing else. ESPN's statuses are already about the next day.
        return build_injury_badges(day, day, date_report(day), [], include_available=include_available)
    players = espn_players(players_df) if espn_fallback else []
    upcoming = [_reports_by_date[k] for k in sorted(_reports_by_date) if k > day.isoformat()]
    return build_injury_badges(
        day, today, date_report(day), players, upcoming, include_available=include_available,
    )


_ESPN_INJURIES_URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries"
_RETURN_DATES_TTL = 30 * 60
_RETURN_DATES_RETRY = 2 * 60
_return_dates: tuple[float, dict[str, date]] | None = None
_return_dates_failed_at: float | None = None


async def espn_return_dates() -> dict[str, date] | None:
    """Normalized player name -> the day ESPN expects him back, for everyone on
    its injury list (one request, kept for half an hour). None when ESPN could
    not be read and there is no earlier answer: the caller must not take that
    as "nobody is out". A failure is remembered for two minutes, so a slate
    build does not wait on ESPN again right away."""
    global _return_dates, _return_dates_failed_at
    now = time.monotonic()
    if _return_dates is not None and now - _return_dates[0] < _RETURN_DATES_TTL:
        return _return_dates[1]
    last = _return_dates[1] if _return_dates is not None else None
    if _return_dates_failed_at is not None and now - _return_dates_failed_at < _RETURN_DATES_RETRY:
        return last
    from model_stats_inference.espn import site_host

    try:
        async with httpx.AsyncClient(timeout=15.0, verify=shared_ssl_context()) as client:
            response = await site_host.get(client, _ESPN_INJURIES_URL)
            response.raise_for_status()
        dates = parse_return_dates(response.json())
    except (httpx.HTTPError, ValueError) as e:
        logger.warning(f"ESPN return dates unavailable: {type(e).__name__}: {e}")
        _return_dates_failed_at = now
        return last
    _return_dates, _return_dates_failed_at = (now, dates), None
    return dates


def parse_return_dates(payload: dict) -> dict[str, date]:
    from app.utils.name_matching import normalize_player_name

    dates: dict[str, date] = {}
    for team in payload.get("injuries") or []:
        for injury in team.get("injuries") or []:
            name = (injury.get("athlete") or {}).get("displayName")
            day = (injury.get("details") or {}).get("returnDate")
            try:
                if name and day:
                    dates.setdefault(normalize_player_name(name), date.fromisoformat(day[:10]))
            except ValueError:
                continue
    return dates


def counted_out(day: date, badges: dict[str, InjuryBadge], returns: dict[str, date] | None = None) -> frozenset[str]:
    """Who the default minutes take as not playing a game on ``day``, from that
    day's badges (badges_by_player), as normalized names.

    The NBA report for the game always decides. ESPN's status is today's, so it
    decides a game today; for a later day a player it lists as out counts only
    until the day ESPN expects him back (``returns``: espn_return_dates). Without
    a date he is taken as playing."""
    out_statuses = {name for name, badge in badges.items() if badge.status in OUT_STATUSES}
    if day <= today_et():
        return frozenset(out_statuses)
    returns = returns or {}
    return frozenset(
        name for name in out_statuses
        if badges[name].source == "report" or (name in returns and returns[name] > day)
    )


async def counted_out_on(day: date, badges: dict[str, InjuryBadge]) -> frozenset[str] | None:
    """counted_out, with ESPN's return dates for a game on a later day. None
    when that day's dates could not be read: who is out is then unknown, and
    the default minutes must be the plain ones rather than the model's."""
    if day <= today_et():
        return counted_out(day, badges)
    returns = await espn_return_dates()
    return None if returns is None else counted_out(day, badges, returns)


def badges_by_player(badges: list[InjuryBadge]) -> dict[str, InjuryBadge]:
    """Normalized player name -> badge (the first one wins, as in the endpoint)."""
    from app.utils.name_matching import normalize_player_name

    out: dict[str, InjuryBadge] = {}
    for badge in badges:
        out.setdefault(normalize_player_name(badge.player), badge)
    return out


async def injury_badge_lookup(day: date | None = None, players_df=None) -> dict[str, InjuryBadge]:
    """injury_badges keyed by normalized player name."""
    return badges_by_player(await injury_badges(day, players_df))


def _report_name(url: str) -> str:
    return url.rsplit("Injury-Report_", 1)[-1].removesuffix(".pdf")


async def _try_update_injury_data(attempt_note: str = "") -> bool:
    """Like update_injury_data but returns True on success, False if PDF unavailable."""
    url = get_current_pdf_url()
    pdf_bytes = await fetch_pdf_bytes(url)
    if pdf_bytes is None:
        return False

    now_il = get_utc_now_str()
    report = await asyncio.to_thread(_parse_and_trim, pdf_bytes)
    new_records = report.records
    notifications = compute_diff(injury_store, new_records, now_il, report.reported_teams)
    new_store = build_updated_store(injury_store, new_records, notifications, now_il)

    old_store = dict(injury_store)
    injury_store.clear()
    injury_store.update(new_store)
    report_time_utc = _floored_report_time_utc()
    _store_report_dates(report, report_time_utc)
    if notifications:
        # The Dashboard hub counts injuries from this store — recount its cached panel.
        from app.services.today_service import refresh_roster_health
        refresh_roster_health()

    db_service = get_db_service()
    teams_in_memory = {rec.team for rec in old_store.values()}
    for notif in notifications:
        key = f"{notif.team}|{notif.player}"
        if notif.type in ("added", "status_change"):
            record = new_store.get(key)
            if record:
                if record.status == "Available":
                    _queue_delete(record.team, record.player)
                else:
                    _queue_upsert(record, seen_changing=record.team in teams_in_memory)
        elif notif.type == "removed":
            _queue_delete(notif.team, notif.player)

    teams_in_new = {r.team for r in new_records} | report.reported_teams
    teams_only_in_pdf = teams_in_new - teams_in_memory

    if teams_only_in_pdf:
        new_keys = {f"{rec.team}|{rec.player}" for rec in new_records}
        if _table_rows is not None:
            # The in-memory mirror is the table with the queued writes applied,
            # so the stale rows come from it without waking the database; their
            # deletes join the deferred flush.
            db_records = [dict(r) for r in _table_rows.values() if r["team"] in teams_only_in_pdf]
            from_mirror = True
        else:
            # No mirror yet: read the table, which must not see rows that
            # queued deletes have already dropped from memory.
            await flush_pending_db_writes()
            db_records = await db_service.get_injury_statuses_for_teams(list(teams_only_in_pdf))
            from_mirror = False
        for row in db_records:
            key = f"{row['team']}|{row['player']}"
            if key not in new_keys:
                if from_mirror:
                    _queue_delete(row['team'], row['player'])
                else:
                    if not settings.db_read_only and not await db_service.delete_injury_status(row['team'], row['player']):
                        _pending_db_writes[key] = (row['team'], row['player'])
                    if _table_rows is not None:
                        _table_rows.pop(key, None)
                notifications.append(InjuryNotification(
                    type="removed",
                    player=row['player'],
                    team=row['team'],
                    old_status=row['status'],
                    timestamp=now_il,
                ))

    logger.info(
        f"Injury report {_report_name(url)} applied: {len(new_records)} entries, "
        f"{len(notifications)} change(s){attempt_note}"
    )
    if notifications:
        _patch_cached_matchups(notifications, new_store)
        await broadcast_notifications(notifications)

    await broadcast_fetch_update(report_time_utc)
    return True


async def update_injury_data() -> None:
    await _try_update_injury_data()


async def flush_pending_db_writes() -> int:
    """Write the queued report changes to player_injury_status. A write that
    fails is queued again unless a newer change for that player arrived in the
    meantime, and keeps its age, except after an overdue flush: then it waits a
    full interval again, so a write that keeps failing does not wake the
    database on every poll. Returns the number of writes attempted.

    With DB_READ_ONLY the changes stay in memory only (injury_store and the
    _table_rows mirror already hold them) and the queue is dropped."""
    global _oldest_change_at
    if not _pending_db_writes:
        return 0
    if settings.db_read_only:
        logger.info(f"Injury DB flush skipped (DB_READ_ONLY): {len(_pending_db_writes)} change(s) kept in memory only")
        _pending_db_writes.clear()
        _oldest_change_at = None
        return 0
    batch = dict(_pending_db_writes)
    _pending_db_writes.clear()
    db_service = get_db_service()
    failed = 0
    waiting = dict(batch)
    for key, change in batch.items():
        try:
            if isinstance(change, InjuryRecord):
                ok = await db_service.upsert_injury_status(change, restamp=isinstance(change, _StatusChange))
            else:
                ok = await db_service.delete_injury_status(*change)
        except asyncio.CancelledError:
            # A shutdown stopped the poll mid-flush: the shutdown's own flush
            # writes the rest (this one again, which changes nothing).
            for k, unwritten in waiting.items():
                _pending_db_writes.setdefault(k, unwritten)
            raise
        except Exception as e:
            ok = False
            logger.warning(f"Injury DB write failed for {key}: {type(e).__name__}: {e}")
        del waiting[key]
        if ok is False:
            failed += 1
            _pending_db_writes.setdefault(key, change)
    now = time.monotonic()
    if not _pending_db_writes:
        _oldest_change_at = None
    elif _oldest_change_at is not None and now - _oldest_change_at >= DB_FLUSH_INTERVAL_S:
        _oldest_change_at = now
    logger.info(f"Injury DB flush: {len(batch) - failed} write(s), {failed} failed")
    return len(batch)


def _db_awake() -> bool:
    idle = seconds_since_db_use()
    return idle is not None and idle < DB_AWAKE_WINDOW_S


async def flush_pending_db_writes_if_due() -> None:
    """Flush now if the database is awake anyway (see DB_FLUSH_INTERVAL_S);
    otherwise only once the oldest queued change has waited the interval.
    Nothing queued: nothing to do, no database use."""
    global _oldest_change_at
    if not _pending_db_writes:
        return
    now = time.monotonic()
    if _oldest_change_at is None:
        _oldest_change_at = now
    if _db_awake() or now - _oldest_change_at >= DB_FLUSH_INTERVAL_S:
        await flush_pending_db_writes()


def injury_status_rows() -> list[dict] | None:
    """player_injury_status's rows (Available players have no row), from the
    in-memory mirror; None until it has been loaded."""
    if _table_rows is None:
        return None
    return list(_table_rows.values())


# Team names the parser used to produce, mapped to what it produces now. Stored
# rows are moved over on startup so their last_update survives the rename.
LEGACY_TEAM_NAMES = {"Philadelphia76ers": "Philadelphia 76ers"}


def _reconcile_table_with_report(
    db_rows: list[dict], records: list[InjuryRecord], reported_teams: set[str]
) -> int:
    """Queue the writes that bring the table in line with the report for the
    teams it covers. Later reports only queue what changes between two reports,
    so without this a change lost with a crash before the deferred flush (or made
    while the process was down) would stay wrong in the table, and in the tags
    read from it, until the player's status changed again. Returns the number
    of writes queued."""
    covered = {r.team for r in records} | set(reported_teams or ())
    stored = {f"{r['team']}|{r['player']}": r for r in db_rows if r.get("team") in covered}
    queued = 0
    listed: set[str] = set()
    for record in records:
        key = f"{record.team}|{record.player}"
        listed.add(key)
        row = stored.get(key)
        if record.status == "Available":
            if row is not None:
                _queue_delete(record.team, record.player)
                queued += 1
        # Status only, like compute_diff: the upsert stamps last_updated on a
        # reason-only change too, and last_updated means "status last changed".
        elif row is None or row.get("status") != record.status:
            _queue_upsert(record)
            queued += 1
    for key, row in stored.items():
        if key not in listed:
            _queue_delete(row["team"], row["player"])
            queued += 1
    return queued


def _stored_stamps(db_rows: list[dict]) -> dict[tuple[str, str | None], str]:
    """("team|player", status) -> when the table says that status began."""
    stamps: dict[tuple[str, str | None], str] = {}
    for row in db_rows:
        ts = row.get("last_updated")
        if ts is not None:
            if isinstance(ts, datetime):
                ts = ts.astimezone(timezone.utc).isoformat(timespec="seconds")
            stamps[f"{row['team']}|{row['player']}", row.get("status")] = str(ts)
    return stamps


async def recheck_startup_stamps() -> None:
    """Take over the stamps the previous process wrote while it shut down (see
    _startup_stamped). A status this process has since seen change keeps its own."""
    await asyncio.sleep(STAMP_RECHECK_DELAY_S)
    if not _startup_stamped:
        return
    stamps = _stored_stamps(await get_db_service().load_all_injury_statuses())
    taken = 0
    for key in _startup_stamped:
        record = injury_store.get(key)
        stamp = stamps.get((key, record.status)) if record else None
        queued = _pending_db_writes.get(key)
        if stamp is None or stamp >= record.last_update or isinstance(queued, _StatusChange):
            continue
        injury_store[key] = record.model_copy(update={"last_update": stamp})
        if isinstance(queued, InjuryRecord):
            _pending_db_writes[key] = queued.model_copy(update={"last_update": stamp})
        taken += 1
    _startup_stamped.clear()
    if taken:
        logger.info(f"Injury stamps: {taken} taken over from the previous process")


async def initialize() -> None:
    """Fetch and store the latest injury report on startup (no notifications).

    last_update is taken from the DB when it holds the player's current status,
    so each player shows the timestamp of when they were actually last changed,
    not the current time.
    """
    logger.info("Initializing injury service")
    db_service = get_db_service()
    if not settings.db_read_only:
        for old_team, new_team in LEGACY_TEAM_NAMES.items():
            await db_service.rename_injury_team(old_team, new_team)

    url = get_current_pdf_url()
    logger.info(f"Fetching injury PDF: {url}")
    pdf_bytes = await fetch_pdf_bytes(url)
    if pdf_bytes is None:
        logger.warning(f"Starting with empty injury store - initial PDF unavailable ({last_fetch_error}): {url}")
        return

    db_rows = await db_service.load_all_injury_statuses()
    if db_rows:
        _load_table_rows(db_rows)
    db_timestamps = _stored_stamps(db_rows)

    now_il = get_utc_now_str()
    report = await asyncio.to_thread(_parse_and_trim, pdf_bytes)
    records = report.records
    _startup_stamped.clear()
    for record in records:
        key = f"{record.team}|{record.player}"
        if (key, record.status) not in db_timestamps:
            _startup_stamped.add(key)
        last_update = db_timestamps.get((key, record.status), now_il)
        injury_store[key] = record.model_copy(update={"last_update": last_update})

    queued = _reconcile_table_with_report(db_rows, list(injury_store.values()), report.reported_teams)
    logger.info(
        f"Injury store initialized with {len(injury_store)} player(s)"
        + (f"; {queued} table row(s) queued to match the report" if queued else "")
    )

    global last_report_time
    last_report_time = _floored_report_time_utc()
    _store_report_dates(report, last_report_time)


# Seconds after each mark; each retry sleeps the gap to the next offset.
_RETRY_OFFSETS = [0, 5, 15, 30, 45, 60]


async def start_scheduler() -> None:
    """On each :00, :15, :30, :45 mark, retry at +0s, +5s, +15s, +30s, +45s, +60s until PDF is fetched."""
    logger.info("Injury report scheduler started (every :00/:15/:30/:45 ET)")
    while True:
        next_trigger = compute_next_trigger()
        sleep_secs = (next_trigger - datetime.now(NY_TZ)).total_seconds()
        if sleep_secs > 0:
            logger.debug(f"Next injury update at {next_trigger} (in {sleep_secs:.1f}s)")
            await asyncio.sleep(sleep_secs)

        start_job_run("injury-poll")
        prev_offset = 0
        success = False
        for attempt, offset in enumerate(_RETRY_OFFSETS, start=1):
            await asyncio.sleep(offset - prev_offset)
            prev_offset = offset
            note = f" (attempt {attempt}, +{offset}s)" if attempt > 1 else ""
            try:
                success = await _try_update_injury_data(note)
            except Exception as e:
                logger.error(f"Injury update cycle error at +{offset}s: {type(e).__name__}: {e}", exc_info=True)
                success = False
            if success:
                break
        try:
            await flush_pending_db_writes_if_due()
        except Exception as e:
            logger.error(f"Injury DB flush error: {type(e).__name__}: {e}", exc_info=True)
        if not success:
            logger.warning(
                f"Injury report {_report_name(get_current_pdf_url())} unavailable after "
                f"{len(_RETRY_OFFSETS)} attempts (last: {last_fetch_error}); "
                f"keeping report from {last_report_time}"
            )
