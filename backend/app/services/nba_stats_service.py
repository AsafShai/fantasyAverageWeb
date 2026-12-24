import asyncio
import httpx
from bisect import bisect_left
from typing import Optional
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
import logging

from app.services import freshness
from app.utils.ssl_context import shared_ssl_context
from app.utils.single_flight import Saved, coalesced, serve_saved
from model_stats_inference.espn import site_host

_CACHE_TTL = timedelta(seconds=freshness.NBA_PACE.fresh_s)
# After a failed fetch, try ESPN again this soon rather than waiting a full TTL.
_FAILURE_RETRY_AFTER = timedelta(minutes=2)
# The season's game-day calendar and its regular-season window are static once
# published (a season doesn't grow new game days mid-day), so they are kept far
# longer (freshness.SCHEDULE) than the day counts derived from them against today's date.
# NBA days are US dates; the server clock is UTC, already on the next date
# while the evening's games are being played.
_EASTERN = ZoneInfo("America/New_York")


class NBAStatsService:
    """Service for fetching NBA league-wide statistics from ESPN APIs.

    Singleton (like DataProvider) so its pooled httpx client is reused across
    requests instead of a fresh connection pool per Dashboard load."""

    _instance = None
    _initialized = False

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        if NBAStatsService._initialized:
            return
        self.logger = logging.getLogger(__name__)
        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=10.0),
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
            verify=shared_ssl_context()
        )
        self._pace_cache: dict = {'season_id': None, 'value': None, 'ts': None}
        self._game_days_cache: dict = {'season_id': None, 'value': None, 'ts': None}
        self._calendar_cache: dict = {'season_id': None, 'value': None, 'ts': None}
        # Running calendar / game-days fetches, so concurrent callers (the league
        # summary asks for days left and days played at the same moment) share one.
        self._inflight: dict = {}
        NBAStatsService._initialized = True

    async def get_nba_average_pace(self, season_id: int) -> Optional[float]:
        """
        Get average games played per NBA team from standings, cached 30 min
        (moves at most once/day; polled on every Dashboard load otherwise).

        Args:
            season_id: NBA season year (e.g., 2026)

        Returns:
            Average games played across all 30 NBA teams, or None if fetch fails
        """
        cache = self._pace_cache
        saved = None
        if (
            cache['season_id'] == season_id
            and cache['ts'] is not None
        ):
            age_s = (datetime.now() - cache['ts']).total_seconds()
            if cache['value'] is not None:
                saved = freshness.NBA_PACE.saved(cache['value'], age_s)
            else:   # a failed fetch: only worth waiting out its short retry time
                saved = Saved(None, age_s, freshness.NBA_PACE.fresh_s, freshness.NBA_PACE.fresh_s)
        return await serve_saved(self._inflight, ('pace', season_id), saved,
                                 lambda: self._refresh_pace(season_id), name='nba-pace-refresh')

    async def _refresh_pace(self, season_id: int) -> Optional[float]:
        cache = self._pace_cache
        value = await self._fetch_nba_average_pace(season_id)
        if value is None:
            # ESPN intermittently 403s us. Keep serving the last good value for
            # this season instead of blanking it for a full TTL, and retry soon.
            last_good = cache['value'] if cache['season_id'] == season_id else None
            self._pace_cache = {
                'season_id': season_id,
                'value': last_good,
                'ts': datetime.now() - _CACHE_TTL + _FAILURE_RETRY_AFTER,
            }
            return last_good

        self._pace_cache = {'season_id': season_id, 'value': value, 'ts': datetime.now()}
        return value

    async def _fetch_nba_average_pace(self, season_id: int) -> Optional[float]:
        try:
            # seasontype=2 pins regular-season standings — without it ESPN returns
            # whichever phase is current, so during preseason the W-L records
            # (and thus the pace) count preseason games.
            url = f"https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?season={season_id}&seasontype=2"
            response = await site_host.get(self._client, url)
            response.raise_for_status()
            data = response.json()

            all_entries = [
                entry
                for conf in data.get('children', [])
                for entry in conf.get('standings', {}).get('entries', [])
            ]

            if not all_entries:
                self.logger.warning("No standings entries found in NBA API response")
                return None

            games_played_list = []
            for entry in all_entries:
                stats = entry.get('stats', [])

                stats_map = {s['name']: s.get('value') for s in stats}  # store None if missing

                wins = stats_map.get('wins')
                if wins is None:
                    self.logger.warning("'wins' stat missing or null in ESPN standings response")
                    wins = 0

                losses = stats_map.get('losses')
                if losses is None:
                    self.logger.warning("'losses' stat missing or null in ESPN standings response")
                    losses = 0
                games_played = wins + losses
                games_played_list.append(games_played)

            if not games_played_list:
                self.logger.warning("No valid games played data found in standings")
                return None

            average_pace = sum(games_played_list) / len(games_played_list)
            return round(average_pace, 1)

        except httpx.RequestError as e:
            self.logger.warning(f"Failed to fetch NBA standings: {type(e).__name__}: {e}")
            return None
        except (KeyError, ValueError, IndexError) as e:
            self.logger.warning(f"Failed to parse NBA standings response: {type(e).__name__}: {e}")
            return None
        except Exception as e:
            self.logger.warning(f"Unexpected error fetching NBA average pace: {type(e).__name__}: {e}")
            return None

    async def get_nba_game_days_remaining(self, season_id: int) -> Optional[int]:
        """
        Calculate remaining game days in NBA regular season, cached 30 min.

        Args:
            season_id: NBA season year (e.g., 2026 for "2025-26")

        Returns:
            Number of days with NBA games remaining until end of regular season, or None if fetch fails
        """
        game_days = await self._get_game_days(season_id)
        return game_days[1] if game_days else None

    async def get_nba_game_days_elapsed(self, season_id: int) -> Optional[int]:
        """
        Regular-season game days already played (before today), cached 30 min
        together with the remaining count — elapsed + remaining = the whole season.

        Returns:
            Number of days with NBA games so far this regular season, or None if fetch fails
        """
        game_days = await self._get_game_days(season_id)
        return game_days[0] if game_days else None

    async def _get_game_days(self, season_id: int) -> Optional[tuple[int, int]]:
        """(elapsed, remaining) regular-season game days, one calendar fetch per 30 min."""
        cache = self._game_days_cache
        if (
            cache['season_id'] == season_id
            and cache['ts'] is not None
            and datetime.now() - cache['ts'] < _CACHE_TTL
        ):
            return cache['value']

        async def _compute():
            value = await self._fetch_nba_game_days(season_id)
            checked = datetime.now()
            if value is None:
                # As for the pace: keep the last good counts and retry soon.
                last = self._game_days_cache
                value = last['value'] if last['season_id'] == season_id else None
                checked += _FAILURE_RETRY_AFTER - _CACHE_TTL
            self._game_days_cache = {'season_id': season_id, 'value': value, 'ts': checked}
            return value

        return await coalesced(self._inflight, ('game_days', season_id), _compute)

    async def get_regular_season_start_date(self, season_id: int):
        """The actual first regular-season game date for `season_id` (skips
        preseason), derived from ESPN's whitelist calendar — not cached here,
        meant to be called once at app startup and stored on settings."""
        try:
            dates, start_idx, _ = await self._get_cached_regular_season_calendar(season_id)
            return dates[start_idx]
        except Exception as e:
            self.logger.warning(f"Failed to derive regular season start for {season_id}: {type(e).__name__}: {e}")
            return None

    async def _get_cached_regular_season_calendar(self, season_id: int) -> tuple[list, int, int]:
        """_get_regular_season_calendar, kept as freshness.SCHEDULE says. Failures are not
        cached, so the next call retries."""
        cache = self._calendar_cache
        saved = None
        if cache['season_id'] == season_id and cache['ts'] is not None:
            saved = freshness.SCHEDULE.saved(cache['value'], (datetime.now() - cache['ts']).total_seconds())

        async def _compute():
            value = await self._get_regular_season_calendar(season_id)
            self._calendar_cache = {'season_id': season_id, 'value': value, 'ts': datetime.now()}
            return value

        return await serve_saved(self._inflight, ('calendar', season_id), saved, _compute,
                                 name='nba-calendar-refresh')

    async def _fetch_event_season_type(self, day) -> Optional[int]:
        """_get_event_season_type, raising when the fetch fails."""
        url = f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates={day.strftime('%Y%m%d')}"
        response = await site_host.get(self._client, url)
        response.raise_for_status()
        events = response.json().get('events', [])
        return events[0].get('season', {}).get('type') if events else None

    async def _get_event_season_type(self, day) -> Optional[int]:
        """season.type for the first event on `day` (1=preseason, 2=regular, 3+=postseason/play-in),
        or None if the fetch fails / no events that day."""
        try:
            return await self._fetch_event_season_type(day)
        except Exception as e:
            self.logger.warning(f"Failed to fetch season type for {day}: {type(e).__name__}: {e}")
            return None

    async def _binary_search_first(self, calendar_dates: list, min_type: int) -> Optional[int]:
        """Leftmost index in sorted `calendar_dates` whose season.type >= min_type,
        or None if no probed date qualifies. Raises when a probe can't be read:
        taken as "not yet", it would move the boundary."""
        lo, hi = 0, len(calendar_dates) - 1
        result = None
        while lo <= hi:
            mid = (lo + hi) // 2
            season_type = await self._fetch_event_season_type(calendar_dates[mid])
            if season_type is not None and season_type >= min_type:
                result = mid
                hi = mid - 1
            else:
                lo = mid + 1
        return result

    async def _get_regular_season_calendar(self, season_id: int) -> tuple[list, int, int]:
        """(all_game_dates, start_idx, end_idx) bounding the regular season for
        `season_id` (ESPN convention: season_id = year the season ends, e.g.
        2026 for "2025-26"). Anchors the calendar query to a date safely inside
        that season instead of ESPN's default (which reflects whichever season
        is nearest to *today*, not necessarily the one this app is configured
        for) — an already-completed or future SEASON_ID would otherwise derive
        the wrong season's boundaries entirely. An anchored/historical calendar
        also includes playoffs, so both ends are probed rather than just the
        start."""
        anchor = datetime(season_id - 1, 11, 1).strftime('%Y%m%d')
        url = f"https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?calendartype=whitelist&dates={anchor}"
        response, boundaries = await asyncio.gather(
            site_host.get(self._client, url),
            self._fetch_season_type_boundaries(season_id),
        )
        response.raise_for_status()
        data = response.json()

        calendar = data.get('leagues', [{}])[0].get('calendar', [])
        if not calendar:
            raise ValueError("No calendar data found in NBA scoreboard response")

        all_game_dates = [datetime.fromisoformat(d.replace('Z', '+00:00')).date() for d in calendar]

        regular_start, postseason_start = boundaries if boundaries else (None, None)
        start_idx = bisect_left(all_game_dates, regular_start) if regular_start else None
        postseason_idx = bisect_left(all_game_dates, postseason_start) if postseason_start else None

        start_ok, postseason_ok = await asyncio.gather(
            self._boundary_holds(all_game_dates, start_idx, min_type=2),
            self._boundary_holds(all_game_dates, postseason_idx, min_type=3),
        )
        start_ok = start_ok and start_idx < len(all_game_dates)

        probes = {}
        if not start_ok:
            probes['regular-season start'] = self._binary_search_first(all_game_dates, min_type=2)
        if not postseason_ok:
            probes['postseason start'] = self._binary_search_first(all_game_dates, min_type=3)
        if probes:
            self.logger.warning(
                f"Season-type metadata for {season_id} did not match the calendar at "
                f"{', '.join(sorted(probes))}; falling back to probing"
            )
            probed = dict(zip(probes, await asyncio.gather(*probes.values())))
            if 'regular-season start' in probed:
                start_idx = probed['regular-season start']
            if 'postseason start' in probed:
                postseason_idx = probed['postseason start']

        if start_idx is None:
            self.logger.warning(f"Could not determine regular-season start for {season_id}; not filtering preseason")
            start_idx = 0

        end_idx = (postseason_idx - 1) if postseason_idx is not None else len(all_game_dates) - 1

        return all_game_dates, start_idx, end_idx

    async def _boundary_holds(self, calendar_dates: list, idx: Optional[int], min_type: int) -> bool:
        """Whether `idx` really is the leftmost index in `calendar_dates` whose season.type
        >= min_type, checked against the events straddling it. ESPN's declared season-type
        dates have been a day or two stale for past seasons (e.g. 2023 lists Play-In as
        starting 2023-04-12 while 2023-04-11 already carried play-in games), and a
        misplaced boundary silently shifts every derived regular-season day count."""
        if idx is None:
            return False
        checks = []
        if idx > 0:
            checks.append(self._get_event_season_type(calendar_dates[idx - 1]))
        if idx < len(calendar_dates):
            checks.append(self._get_event_season_type(calendar_dates[idx]))
        types = await asyncio.gather(*checks)
        if any(t is None for t in types):
            return False
        if idx > 0 and types[0] >= min_type:
            return False
        return not (idx < len(calendar_dates) and types[-1] < min_type)

    async def _fetch_season_type_boundaries(self, season_id: int) -> Optional[tuple[date, Optional[date]]]:
        """(regular_season_start, postseason_start) for `season_id` in one request, as
        the UTC dates of ESPN's boundary stamps — the same convention the whitelist
        calendar entries are parsed with. Returns None if the lookup fails or yields no
        regular-season start, so the caller can fall back to probing.

        Play-In is type 5 yet starts ~5 days BEFORE the type-3 Postseason, so the
        regular season ends at the EARLIEST start among all types >= 3, not at the
        Postseason's own start."""
        try:
            url = f"https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/seasons/{season_id}"
            response = await self._client.get(url)
            response.raise_for_status()
            items = response.json().get('types', {}).get('items', [])

            regular_start = None
            post_starts = []
            for item in items:
                try:
                    season_type = int(item.get('type'))
                except (TypeError, ValueError):
                    continue
                raw_start = item.get('startDate')
                if not raw_start:
                    continue
                start = datetime.fromisoformat(raw_start.replace('Z', '+00:00')).date()
                if season_type == 2:
                    regular_start = start
                elif season_type >= 3:
                    post_starts.append(start)

            if regular_start is None:
                return None
            return regular_start, (min(post_starts) if post_starts else None)
        except Exception as e:
            self.logger.warning(f"Failed to fetch season boundaries for {season_id}: {type(e).__name__}: {e}")
            return None

    async def _fetch_nba_game_days(self, season_id: int) -> Optional[tuple[int, int]]:
        try:
            all_game_dates, start_idx, end_idx = await self._get_cached_regular_season_calendar(season_id)
            today = datetime.now(_EASTERN).date()
            regular_season_dates = all_game_dates[start_idx:end_idx + 1]
            future_game_dates = [d for d in regular_season_dates if d >= today]
            return len(regular_season_dates) - len(future_game_dates), len(future_game_dates)
        except httpx.RequestError as e:
            self.logger.warning(f"Failed to fetch NBA calendar: {type(e).__name__}: {e}")
            return None
        except (KeyError, ValueError, IndexError) as e:
            self.logger.warning(f"Failed to parse NBA calendar response: {type(e).__name__}: {e}")
            return None
        except Exception as e:
            self.logger.warning(f"Unexpected error fetching NBA game days remaining: {type(e).__name__}: {e}")
            return None

    async def close(self):
        """Close the HTTP client connection pool"""
        if hasattr(self, '_client'):
            await self._client.aclose()
