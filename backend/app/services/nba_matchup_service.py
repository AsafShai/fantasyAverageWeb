"""Matchup context for the UI: today's schedule (ESPN scoreboard) and each
team's defensive profile (ranks / allowed values / pace).

Defensive aggregates are computed from our own fs_team_games store (season-to-
date self-join in Postgres) instead of NBA's precomputed Opponent/Advanced
tables — one ingestion path, no stats.nba.com dependency. All team keys are
canonical abbreviations (NYK/GSW/PHL…), the dialect the fantasy side and the
UI already speak.
"""

import asyncio
import logging
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from app.config import settings
from app.services import freshness
from app.services.db_service import DBService
from app.utils import data_generation
from app.utils.single_flight import serve_saved
from app.utils.ssl_context import shared_ssl_context
from app.utils.team_abbr_map import TEAM_ID_TO_ABBR, canonical_abbr
from model_stats_inference.espn import client as espn_client
from model_stats_inference.espn.games import event_game_date, expected_events, is_final

# How far forward the default view searches for the next slate. Covers the
# All-Star break (~6 days); anything longer (offseason) is genuinely "no games".
_UPCOMING_LOOKAHEAD_DAYS = 7

# Team defense aggregates that came back empty: tried again after this.
_EMPTY_DEF_TTL = timedelta(minutes=5)
# Backstop only: keys are dates the UI offers (upcoming + stored), a few dozen.
_EXPLICIT_DATE_MAX_ENTRIES = 128


def _season_str(season_id: int) -> str:
    return f'{season_id - 1}-{str(season_id)[2:]}'


@dataclass
class GameInfo:
    opponent: str  # canonical abbreviation
    is_home: bool
    finished: bool = False  # already final, on a slate with other games still to end


# stat key served to the UI -> aggregate column from get_team_defense_aggregates
_STAT_COLS: dict[str, str] = {
    'pts': 'opp_pts',
    'reb': 'opp_reb',
    'ast': 'opp_ast',
    'stl': 'opp_stl',
    'blk': 'opp_blk',
    'three_pm': 'opp_fg3m',
    'fg_pct': 'opp_fg_pct',
}


class NbaMatchupService:
    def __init__(self) -> None:
        self.logger = logging.getLogger(__name__)
        self._client = httpx.AsyncClient(timeout=httpx.Timeout(30.0), verify=shared_ssl_context())
        self._db = DBService()
        self._def_cache: dict = {
            'ranks': None,
            'values': None,
            'league_avg_values': None,
            'pace': None,
            'ts': None,
            'gen': None,
            'empty': True,
        }
        # Per whitelist day: (fetched_at, [(game_date, slim countable event)]).
        # A day whose events were all filtered out (not countable) is kept with
        # an empty list, so it still counts as cached.
        self._day_events: dict[date, tuple[datetime, list[tuple[date, dict]]]] = {}
        self._explicit_cache: dict[str, tuple[datetime, dict[str, 'GameInfo']]] = {}
        self._resolved_date: str | None = None
        self._whitelist_cache: dict = {'dates': None, 'ts': None}
        # Running schedule fetches, shared by requests and background refreshes.
        self._inflight: dict = {}

    def _def_cache_valid(self) -> bool:
        """Season-to-date defense only changes when box scores are written: kept
        until that write (the box-score data generation) or the safety cap, so
        rebuilding the matchups slate every few minutes does not read (and wake)
        the database. No rows (a failed read, or no games yet) are kept for 5
        minutes only, as before."""
        ts = self._def_cache['ts']
        if ts is None:
            return False
        if self._def_cache['empty']:
            return datetime.now() - ts < _EMPTY_DEF_TTL
        return data_generation.is_fresh(
            self._def_cache['gen'], (data_generation.BOX_SCORES,), ts.timestamp(),
            now=datetime.now().timestamp(),
        )

    def defense_in_memory(self) -> bool:
        """Whether get_all_def_data would answer without reading the database."""
        return not settings.active_database_url or (
            self._def_cache_valid() and self._def_cache['ranks'] is not None)

    async def _ensure_def_cache(self) -> None:
        if self._def_cache_valid() and self._def_cache['ranks'] is not None:
            return
        gen = data_generation.current(data_generation.BOX_SCORES)
        rows = await self._db.get_team_defense_aggregates(_season_str(settings.season_id))
        if not rows:
            self.logger.warning('No team defense aggregates (store empty?) - matchup ranks unavailable')
        self._def_cache.update({
            'ranks': self._build_ranks(rows),
            'values': self._build_values(rows),
            'league_avg_values': self._build_league_avg_values(rows),
            'pace': self._build_pace(rows),
            'ts': datetime.now(),
            'gen': gen,
            'empty': not rows,
        })

    async def get_all_def_data(self) -> dict:
        await self._ensure_def_cache()
        return {
            'ranks': self._def_cache['ranks'],
            'values': self._def_cache['values'],
            'league_avg_values': self._def_cache['league_avg_values'],
            'pace': self._def_cache['pace'],
        }

    @staticmethod
    def _team_abbr(row: dict) -> str:
        return TEAM_ID_TO_ABBR.get(int(row['team_id']), str(row['team_id']))

    def _build_ranks(self, rows: list[dict]) -> dict[str, dict[str, int]]:
        ranks: dict[str, dict[str, int]] = {}
        for stat_key, col in _STAT_COLS.items():
            # ascending → lowest value allowed = rank 1, highest = rank 30 (best matchup)
            for rank, row in enumerate(sorted(rows, key=lambda r: float(r[col] or 0)), start=1):
                ranks.setdefault(self._team_abbr(row), {})[stat_key] = rank
        return ranks

    def _build_values(self, rows: list[dict]) -> dict[str, dict[str, float]]:
        values: dict[str, dict[str, float]] = {}
        for row in rows:
            abbr = self._team_abbr(row)
            for stat_key, col in _STAT_COLS.items():
                raw = float(row[col] or 0)
                values.setdefault(abbr, {})[stat_key] = (
                    round(raw, 3) if stat_key == 'fg_pct' else round(raw, 1)
                )
        return values

    def _build_league_avg_values(self, rows: list[dict]) -> dict[str, float]:
        avgs: dict[str, float] = {}
        if not rows:
            return avgs
        for stat_key, col in _STAT_COLS.items():
            raw = sum(float(r[col] or 0) for r in rows) / len(rows)
            avgs[stat_key] = round(raw, 3) if stat_key == 'fg_pct' else round(raw, 1)
        return avgs

    def _build_pace(self, rows: list[dict]) -> dict[str, float]:
        return {self._team_abbr(r): float(r['pace'] or 0) for r in rows}

    def get_pace_badge(self, team_pace: float, league_avg_pace: float) -> str:
        diff = team_pace - league_avg_pace
        if diff > 2.0:
            return 'Fast'
        if diff < -2.0:
            return 'Slow'
        return 'Average'

    async def get_games_today(self, date: str | None = None) -> dict[str, GameInfo]:
        if date is not None:
            # Explicit/testing date: trusted verbatim, bypasses the whitelist
            # and the shared events cache entirely.
            hit = self._explicit_cache.get(date)
            saved = None
            if hit is not None:
                # Its games also say which are over.
                today = datetime.now(ZoneInfo('America/New_York')).strftime('%Y%m%d')
                limits = freshness.SLATE_FUTURE if date > today else freshness.SLATE_TODAY
                saved = limits.saved(hit[1], (datetime.now() - hit[0]).total_seconds())
            return dict(await serve_saved(
                self._inflight, ('pinned', date), saved, lambda: self._fetch_pinned_date(date),
                name=f'slate-refresh-{date}'))

        # Default view = the UPCOMING slate. The date is always pinned (ESPN's
        # dateless scoreboard returns the NEAREST game day — the season finale
        # all offseason, which is not "upcoming"). Starting from US/Eastern
        # today (the NBA game-day convention), take the first day that still
        # has a non-final countable game: today while games are pending or
        # live, tomorrow once the whole slate is final, the next slate across
        # the All-Star break, and empty in the offseason.
        base = datetime.now(ZoneInfo('America/New_York')).date()
        by_day = await self._countable_events_by_day(
            base, _UPCOMING_LOOKAHEAD_DAYS,
            enough=lambda found: any(not is_final(e) for events in found.values() for e in events),
        )
        games: dict[str, GameInfo] = {}
        resolved_date: date | None = None
        for offset in range(_UPCOMING_LOOKAHEAD_DAYS + 1):
            events = by_day.get(base + timedelta(days=offset), [])
            if any(not is_final(e) for e in events):
                games = self._games_from(events)
                resolved_date = base + timedelta(days=offset)
                break

        # Preseason: nothing within the normal lookahead window, but the real
        # season opener (settings.season_start, now derived from the NBA
        # schedule) is a known future date — preview it instead of reporting
        # a flat offseason "no games".
        if resolved_date is None and base < settings.season_start:
            opener_events = (await self._countable_events_by_day(settings.season_start, 0)).get(
                settings.season_start, []
            )
            if opener_events:
                games = self._games_from(opener_events)
                resolved_date = settings.season_start

        self._resolved_date = resolved_date.isoformat() if resolved_date else None
        return games

    async def _fetch_pinned_date(self, date: str) -> dict[str, GameInfo]:
        resp = await espn_client.scoreboard_async(self._client, date)
        # The same filter as the default slate: no NBA Cup final or
        # All-Star game, which count in no fantasy matchup, and no
        # postponed game, which ESPN keeps on its original date.
        games = self._games_from(expected_events(resp))
        if len(self._explicit_cache) >= _EXPLICIT_DATE_MAX_ENTRIES:
            self._explicit_cache.clear()
        self._explicit_cache[date] = (datetime.now(), games)
        return games

    def get_schedule_date(self) -> str | None:
        """ISO date the last default-view (date=None) get_games_today call
        resolved to — None in the offseason, when there's no upcoming slate.
        Lets the UI show which real calendar day 'Upcoming (live)' means."""
        return self._resolved_date

    async def get_upcoming_game_dates(
        self, count: int = 5, lookahead_days: int = 14
    ) -> list[str]:
        """The next ``count`` days that have countable games (ISO dates, today
        included while its slate is still pending), scanning at most
        ``lookahead_days`` ahead. Offseason -> empty."""
        base = datetime.now(ZoneInfo('America/New_York')).date()

        def has_enough(by_day: dict[date, list[dict]]) -> bool:
            days = sum(
                1 for day, events in by_day.items()
                if events and (day != base or any(not is_final(e) for e in events))
            )
            return days >= count

        by_day = await self._countable_events_by_day(base, lookahead_days, enough=has_enough, first_batch=count + 1)
        found: list[str] = []
        for offset in range(lookahead_days + 1):
            day = base + timedelta(days=offset)
            events = by_day.get(day, [])
            if events and (offset > 0 or any(not is_final(e) for e in events)):
                found.append(day.isoformat())
                if len(found) >= count:
                    break

        return found

    async def _ensure_whitelist(self) -> None:
        """Every game date of the season, from ESPN's whitelist calendar —
        static once published, so this is worth caching far longer than the
        5-min schedule caches (a season doesn't grow new game days mid-day)."""
        saved = None
        if self._whitelist_cache['ts'] is not None:
            age_s = (datetime.now() - self._whitelist_cache['ts']).total_seconds()
            saved = freshness.SCHEDULE.saved(None, age_s)
        await serve_saved(self._inflight, 'whitelist', saved, self._fetch_whitelist, name='game-days-refresh')

    async def _fetch_whitelist(self) -> None:
        raw = await espn_client.calendar_whitelist_async(self._client)
        self._whitelist_cache.update({
            'dates': {
                datetime.fromisoformat(s.replace('Z', '+00:00'))
                .astimezone(ZoneInfo('America/New_York'))
                .date()
                for s in raw
            },
            'ts': datetime.now(),
        })

    async def _countable_events_by_day(
        self, start: date, lookahead_days: int, enough=None, first_batch: int = 2,
    ) -> dict[date, list[dict]]:
        """Countable events for [start, start + lookahead_days], grouped by
        US/Eastern game date. Candidate days come from the whitelist calendar
        (one cached request for the whole season) — only those specific days
        get fetched, never a whole month just to find out which days have
        games. Empty candidates (offseason) short-circuits with zero
        day-scoreboard calls.

        Days are fetched in date order and the scan stops once ``enough(found)``
        is true for the days read so far (``first_batch`` days first, then the
        rest of the window at once), so the default view reads today and
        tomorrow instead of every day of the week ahead. Each day is cached
        (freshness.SLATE_TODAY / SLATE_FUTURE) and shared by get_games_today and get_upcoming_game_dates, so
        a page load calling both never double-fetches a day."""
        await self._ensure_whitelist()
        end = start + timedelta(days=lookahead_days)
        candidates = sorted(d for d in self._whitelist_cache['dates'] if start <= d <= end)
        if not candidates:
            return {}

        # Days that have passed are not asked for again.
        today = datetime.now(ZoneInfo('America/New_York')).date()
        self._day_events = {d: entry for d, entry in self._day_events.items() if d >= today}
        read: list[date] = []
        by_day: dict[date, list[dict]] = {}
        batch = first_batch
        while len(read) < len(candidates):
            chunk = candidates[len(read):len(read) + batch]
            events_of_chunk = await asyncio.gather(*(self._events_on(d, today) for d in chunk))
            read.extend(chunk)
            for events in events_of_chunk:
                for day, event in events:
                    if start <= day <= end:
                        by_day.setdefault(day, []).append(event)
            if enough is not None and enough({d: by_day.get(d, []) for d in read}):
                break
            batch = len(candidates)

        return {d: by_day.get(d, []) for d in read}

    async def _events_on(self, day: date, today: date) -> list[tuple[date, dict]]:
        """One day's (game date, slim countable event) pairs, saved or fetched."""
        hit = self._day_events.get(day)
        saved = None
        if hit is not None:
            limits = freshness.SLATE_FUTURE if day > today else freshness.SLATE_TODAY
            saved = limits.saved(hit[1], (datetime.now() - hit[0]).total_seconds())
        return await serve_saved(self._inflight, ('day', day), saved, lambda: self._fetch_day(day),
                                 name=f'slate-refresh-{day}')

    async def _fetch_day(self, day: date) -> list[tuple[date, dict]]:
        resp = await espn_client.scoreboard_async(self._client, day.strftime('%Y%m%d'))
        events = [
            (event_game_date(event), self._slim_event(event))
            for event in expected_events(resp)
        ]
        self._day_events[day] = (datetime.now(), events)
        return events

    @staticmethod
    def _slim_event(event: dict) -> dict:
        """The parts of a scoreboard event read after the countability filter
        (is_final and _games_from), in the same shape; a full event is ~20 KB."""
        competitors = event.get('competitions', [{}])[0].get('competitors', [])
        return {
            'status': {'type': {'completed': is_final(event)}},
            'competitions': [{'competitors': [
                {'homeAway': c.get('homeAway'), 'team': {'abbreviation': c['team']['abbreviation']}}
                for c in competitors
            ]}],
        }

    @staticmethod
    def _games_from(events: list[dict]) -> dict[str, GameInfo]:
        games: dict[str, GameInfo] = {}
        for event in events:
            competitors = event.get('competitions', [{}])[0].get('competitors', [])
            if len(competitors) == 2:
                a, b = competitors[0], competitors[1]
                # scoreboard abbreviations are site dialect (NY/GS/…) — normalize
                a_abbr = canonical_abbr(a['team']['abbreviation'])
                b_abbr = canonical_abbr(b['team']['abbreviation'])
                over = is_final(event)
                games[a_abbr] = GameInfo(opponent=b_abbr, is_home=a.get('homeAway') == 'home', finished=over)
                games[b_abbr] = GameInfo(opponent=a_abbr, is_home=b.get('homeAway') == 'home', finished=over)
        return games

    async def close(self) -> None:
        await self._client.aclose()


_shared_service: NbaMatchupService | None = None


def get_shared_matchup_service() -> NbaMatchupService:
    """The one instance every caller shares, so the whitelist, day-events and
    pinned-date caches (and the HTTP connection pool) are fetched once rather
    than once per caller."""
    global _shared_service
    if _shared_service is None:
        _shared_service = NbaMatchupService()
    return _shared_service
