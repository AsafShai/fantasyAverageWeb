from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.services import freshness
from app.services.nba_matchup_service import NbaMatchupService
from app.config import settings

_ET = ZoneInfo('America/New_York')


def _today() -> date:
    return datetime.now(_ET).date()


@pytest.fixture
def service():
    return NbaMatchupService()


# ESPN team ids: 13 = LAL, 30 = CHA, 20 = PHL (canonical abbr dialect)
_LAL_ID, _CHA_ID, _PHI_ID = 13, 30, 20


def _agg_row(team_id: int, pts: float, reb: float, pace: float) -> dict:
    return {
        'team_id': team_id, 'gp': 50,
        'opp_pts': pts, 'opp_reb': reb, 'opp_ast': 26.0, 'opp_stl': 8.2,
        'opp_blk': 5.1, 'opp_fg3m': 13.2, 'opp_fg_pct': 0.471, 'pace': pace,
    }


@pytest.fixture
def mock_agg_rows():
    return [
        _agg_row(_LAL_ID, pts=112.0, reb=44.0, pace=97.5),
        _agg_row(_CHA_ID, pts=118.0, reb=47.0, pace=101.8),
    ]


async def _def_data(service, rows):
    with patch.object(
        service._db, 'get_team_defense_aggregates', new_callable=AsyncMock, return_value=rows
    ):
        return await service.get_all_def_data()


@pytest.mark.asyncio
async def test_higher_opp_pts_gets_higher_rank(service, mock_agg_rows):
    data = await _def_data(service, mock_agg_rows)
    ranks = data['ranks']
    # CHA allows more PTS (118 > 112) → rank 2 (best matchup for 2-team sample)
    assert ranks['CHA']['pts'] > ranks['LAL']['pts']


@pytest.mark.asyncio
async def test_rank_values_within_bounds(service, mock_agg_rows):
    data = await _def_data(service, mock_agg_rows)
    for team_ranks in data['ranks'].values():
        for rank in team_ranks.values():
            assert 1 <= rank <= 30


@pytest.mark.asyncio
async def test_pace_keyed_by_canonical_abbr(service, mock_agg_rows):
    data = await _def_data(service, mock_agg_rows)
    pace = data['pace']
    assert 'CHA' in pace
    assert abs(pace['CHA'] - 101.8) < 0.01


@pytest.mark.asyncio
async def test_team_id_maps_to_canonical_abbr(service, mock_agg_rows):
    # ESPN team id 20 (Philadelphia) must surface as the canonical 'PHL'
    rows = [_agg_row(_PHI_ID, pts=112.0, reb=44.0, pace=97.5), mock_agg_rows[1]]
    data = await _def_data(service, rows)
    assert 'PHL' in data['ranks']
    assert 'PHI' not in data['ranks']


@pytest.mark.asyncio
async def test_def_values_populated(service, mock_agg_rows):
    data = await _def_data(service, mock_agg_rows)
    values = data['values']
    assert 'LAL' in values
    assert abs(values['LAL']['pts'] - 112.0) < 0.1
    assert abs(values['CHA']['reb'] - 47.0) < 0.1


@pytest.mark.asyncio
async def test_league_avg_values_populated(service, mock_agg_rows):
    data = await _def_data(service, mock_agg_rows)
    avgs = data['league_avg_values']
    assert abs(avgs['pts'] - 115.0) < 0.1  # (112 + 118) / 2


@pytest.mark.asyncio
async def test_empty_store_yields_empty_maps(service):
    data = await _def_data(service, [])
    assert data['ranks'] == {}
    assert data['values'] == {}
    assert data['league_avg_values'] == {}
    assert data['pace'] == {}


def test_pace_badge_fast(service):
    assert service.get_pace_badge(101.0, 97.0) == 'Fast'


def test_pace_badge_slow(service):
    assert service.get_pace_badge(94.0, 97.0) == 'Slow'


def test_pace_badge_average(service):
    assert service.get_pace_badge(97.5, 97.0) == 'Average'


def test_pace_badge_boundary_exact_plus_two(service):
    # exactly +2 is still Average, >2 is Fast
    assert service.get_pace_badge(99.0, 97.0) == 'Average'
    assert service.get_pace_badge(99.1, 97.0) == 'Fast'


def _scoreboard_event(home_id: int, away_id: int, home_abbr: str, away_abbr: str,
                      completed: bool, game_date: date, season_type: int = 2) -> dict:
    return {
        'date': f'{game_date.isoformat()}T19:00Z',  # midday ET regardless of DST
        'season': {'type': season_type},
        'status': {'type': {'completed': completed}},
        'competitions': [{
            'competitors': [
                {'homeAway': 'home', 'team': {'id': str(home_id), 'abbreviation': home_abbr}},
                {'homeAway': 'away', 'team': {'id': str(away_id), 'abbreviation': away_abbr}},
            ],
            'notes': [],
        }],
    }


def _resp(events: list[dict]) -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {'events': events}
    resp.raise_for_status = MagicMock()
    return resp


def _client_get_by_day(events_by_day: dict[date, list[dict]]):
    """Fake ``httpx.AsyncClient.get`` for the async ESPN client — answers the
    whitelist-calendar request (candidates derived from ``events_by_day``'s
    own keys, so every day with events is a valid candidate) and per-day
    scoreboard requests. Real calls go through ``client.async_get_json`` with
    ``params=``, not an embedded query string."""
    calendar = [f'{d.isoformat()}T07:00Z' for d in events_by_day]

    async def _get(url: str, params: dict, timeout: float | None = None) -> MagicMock:
        if params.get('calendartype') == 'whitelist':
            return _whitelist_resp(calendar)
        dates = params['dates']
        d = date(int(dates[:4]), int(dates[4:6]), int(dates[6:8]))
        return _resp(events_by_day.get(d, []))
    return _get


@pytest.mark.asyncio
async def test_get_games_today_both_directions(service):
    today = _today()
    events_by_day = {today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)]}

    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day)):
        games = await service.get_games_today()

    assert games['LAL'].opponent == 'CHA'
    assert games['LAL'].is_home is True
    assert games['CHA'].opponent == 'LAL'
    assert games['CHA'].is_home is False


@pytest.mark.asyncio
async def test_get_games_today_normalizes_site_abbrs(service):
    """ESPN scoreboards speak the site dialect (NY/GS/…); the games map must be
    keyed by the canonical dialect the fantasy side uses (NYK/GSW/…)."""
    today = _today()
    events_by_day = {today: [_scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=today)]}

    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day)):
        games = await service.get_games_today()

    assert games['NYK'].opponent == 'GSW'
    assert games['GSW'].opponent == 'NYK'


@pytest.mark.asyncio
async def test_default_view_rolls_forward_to_the_upcoming_slate(service):
    """ESPN's dateless scoreboard returns the NEAREST game day (the season
    finale all offseason), so the default view pins dates explicitly and rolls
    forward: today's slate all-final -> tomorrow's pending slate is shown."""
    today, tomorrow = _today(), _today() + timedelta(days=1)
    events_by_day = {
        today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=True, game_date=today)],
        tomorrow: [_scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=tomorrow)],
    }

    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        games = await service.get_games_today()

    # 1 whitelist call + one day-fetch per whitelist candidate (today,
    # tomorrow) — never one call per calendar day of the 8-day window.
    assert len(get.call_args_list) == 3
    day_calls = [c for c in get.call_args_list if c.kwargs['params'].get('calendartype') != 'whitelist']
    assert len(day_calls) == 2
    for call in day_calls:
        assert len(call.kwargs['params']['dates']) == 8
    # the picked slate is the pending one, normalized to canonical abbrs
    assert games['NYK'].opponent == 'GSW'
    assert 'LAL' not in games
    assert service.get_schedule_date() == tomorrow.isoformat()


@pytest.mark.asyncio
async def test_get_schedule_date_is_none_with_no_upcoming_slate(service):
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ):
        await service.get_games_today()

    assert service.get_schedule_date() is None


@pytest.mark.asyncio
async def test_get_schedule_date_unset_before_any_default_view_call(service):
    assert service.get_schedule_date() is None


@pytest.mark.asyncio
async def test_default_view_empty_when_no_upcoming_slate(service):
    """Offseason: no games within the lookahead window -> empty map (never a
    stale past slate)."""
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ) as get:
        games = await service.get_games_today()

    assert games == {}
    # offseason short circuit: whitelist has zero candidates in range -> only
    # the whitelist call itself, no day-scoreboard fetches at all.
    assert len(get.call_args_list) == 1


@pytest.mark.asyncio
async def test_upcoming_game_dates_skips_empty_days_and_counts_game_days(service):
    """Next-5-game-days scan: empty days are skipped, finished-today is skipped,
    only days with countable pending games are offered."""
    today = _today()
    offsets = {0: True, 1: None, 2: False, 3: False, 4: False, 5: None, 6: False, 7: False}
    events_by_day: dict[date, list[dict]] = {}
    for offset, completed in offsets.items():
        if completed is None:
            continue  # off day: no events
        d = today + timedelta(days=offset)
        events_by_day[d] = [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=completed, game_date=d)]

    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day)):
        dates = await service.get_upcoming_game_dates(count=5)

    assert len(dates) == 5
    assert dates == sorted(dates)  # chronological


@pytest.mark.asyncio
async def test_upcoming_game_dates_empty_in_offseason(service):
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ):
        dates = await service.get_upcoming_game_dates()

    assert dates == []


@pytest.mark.asyncio
async def test_explicit_date_is_used_verbatim(service):
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ) as get:
        await service.get_games_today(date='20260412')

    assert get.call_args.kwargs['params']['dates'] == '20260412'


@pytest.mark.asyncio
async def test_get_games_today_empty_on_no_games(service):
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ):
        games = await service.get_games_today()

    assert games == {}


def _whitelist_resp(calendar: list[str]) -> MagicMock:
    resp = MagicMock()
    resp.json.return_value = {'leagues': [{'calendar': calendar}]}
    resp.raise_for_status = MagicMock()
    return resp


def _whitelist_get(calendar: list[str]):
    """Fake ``httpx.AsyncClient.get`` for the whitelist-calendar request —
    real calls go through ``client.async_get_json`` with ``params=``, not an
    embedded query string, unlike the day/month scoreboard fakes above."""
    async def _get(url: str, params: dict | None = None, timeout=None) -> MagicMock:
        assert params == {'calendartype': 'whitelist'}
        return _whitelist_resp(calendar)
    return _get


@pytest.mark.asyncio
async def test_ensure_whitelist_parses_calendar_entries_to_et_dates(service):
    calendar = ['2025-10-02T07:00Z', '2026-01-29T08:00Z', '2026-06-13T07:00Z']

    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_whitelist_get(calendar)):
        await service._ensure_whitelist()

    assert service._whitelist_cache['dates'] == {
        date(2025, 10, 2), date(2026, 1, 29), date(2026, 6, 13),
    }


@pytest.mark.asyncio
async def test_ensure_whitelist_caches_for_24_hours(service):
    calendar = ['2025-10-02T07:00Z']

    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_whitelist_get(calendar),
    ) as get:
        await service._ensure_whitelist()
        await service._ensure_whitelist()

    assert get.await_count == 1


@pytest.mark.asyncio
async def test_ensure_whitelist_refetches_after_ttl_expiry(service):
    calendar = ['2025-10-02T07:00Z']
    service._whitelist_cache = {'dates': {date(2020, 1, 1)}, 'ts': datetime.now() - timedelta(days=8)}

    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_whitelist_get(calendar),
    ) as get:
        await service._ensure_whitelist()

    assert get.await_count == 1
    assert service._whitelist_cache['dates'] == {date(2025, 10, 2)}


@pytest.mark.asyncio
async def test_get_games_today_and_get_upcoming_game_dates_share_one_fetch(service):
    """Both callers read the same underlying day-events cache — a page load
    that calls both (as /today's route does via _known_slate_dates) must not
    double the ESPN traffic for the overlapping date range."""
    today = _today()
    events_by_day = {
        today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)],
        today + timedelta(days=3): [
            _scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=today + timedelta(days=3))
        ],
    }

    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        await service.get_upcoming_game_dates(lookahead_days=14)
        first_call_count = len(get.call_args_list)
        await service.get_games_today()

    assert first_call_count > 0
    assert len(get.call_args_list) == first_call_count


class TestPreseasonOpenerPreview:
    """Preseason: nothing within the normal lookahead window, but the real
    season opener (settings.season_start) is a known future date — it should
    be previewed instead of reporting a flat offseason 'no games'."""

    @pytest.mark.asyncio
    async def test_previews_season_opener_when_nothing_in_lookahead_window(self, service, monkeypatch):
        today = _today()
        opener = today + timedelta(days=30)  # well beyond the 7-day lookahead window
        monkeypatch.setattr(settings, 'season_start', opener)
        events_by_day = {
            opener: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=opener)],
        }

        with patch.object(
            service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
        ):
            games = await service.get_games_today()

        assert games['LAL'].opponent == 'CHA'
        assert service.get_schedule_date() == opener.isoformat()

    @pytest.mark.asyncio
    async def test_stays_empty_when_opener_itself_has_no_events_yet(self, service, monkeypatch):
        """The opener date is known but ESPN hasn't published its events yet
        (whitelist calendar doesn't include it) — still a flat empty result,
        not a crash."""
        today = _today()
        opener = today + timedelta(days=30)
        monkeypatch.setattr(settings, 'season_start', opener)

        with patch.object(
            service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
        ):
            games = await service.get_games_today()

        assert games == {}
        assert service.get_schedule_date() is None

    @pytest.mark.asyncio
    async def test_does_not_preview_opener_once_season_has_started(self, service, monkeypatch):
        """base >= season_start (regular season underway) must never trigger
        the preseason preview branch, even with an empty lookahead window."""
        today = _today()
        monkeypatch.setattr(settings, 'season_start', today - timedelta(days=1))

        with patch.object(
            service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
        ) as get:
            games = await service.get_games_today()

        assert games == {}
        assert service.get_schedule_date() is None
        # only the single whitelist call from the normal lookahead scan —
        # no extra opener-day probe
        assert len(get.call_args_list) == 1


@pytest.mark.asyncio
async def test_explicit_date_is_cached_briefly(service):
    """The player card walks several pinned dates per view; a repeat lookup
    within the TTL must not refetch, and callers get their own dict."""
    day = date(2026, 4, 12)
    events_by_day = {day: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=True, game_date=day)]}
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        first = await service.get_games_today(date='20260412')
        first.clear()
        second = await service.get_games_today(date='20260412')

    assert get.await_count == 1
    assert second['LAL'].opponent == 'CHA'


@pytest.mark.asyncio
async def test_explicit_date_refetched_after_ttl(service):
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({}),
    ) as get:
        await service.get_games_today(date='20260412')
        stamped, games = service._explicit_cache['20260412']
        service._explicit_cache['20260412'] = (stamped - timedelta(seconds=freshness.SLATE_FUTURE.quiet_s), games)
        await service.get_games_today(date='20260412')

    assert get.await_count == 2


@pytest.mark.asyncio
async def test_day_with_only_uncountable_events_does_not_bust_the_cache(service):
    """A whitelisted day whose events are all filtered out (e.g. All-Star) has
    no by_day key; it must still count as fetched, not force a refetch of the
    whole window on every call."""
    today = _today()
    allstar = today + timedelta(days=2)
    events_by_day = {
        today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)],
        allstar: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=allstar, season_type=4)],
    }
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        await service.get_upcoming_game_dates(lookahead_days=7)
        calls = get.await_count
        await service.get_upcoming_game_dates(lookahead_days=7)

    assert get.await_count == calls


def test_callers_share_one_matchup_service():
    from app.services.nba_matchup_service import get_shared_matchup_service
    from app.services.player_next_game_service import PlayerNextGameService
    from app.services.today_service import TodayService
    import app.routes.matchups as matchups_route

    shared = get_shared_matchup_service()
    assert matchups_route._matchup_service is shared
    assert TodayService().matchup_service is shared
    assert PlayerNextGameService()._matchups is shared


@pytest.mark.asyncio
async def test_default_view_stops_reading_days_once_a_pending_slate_is_found(service):
    """Today's slate is still pending: only the first day batch (today and the
    next game day) is read, not every game day of the week ahead."""
    today = _today()
    events_by_day = {
        today + timedelta(days=offset): [
            _scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today + timedelta(days=offset))
        ]
        for offset in range(6)
    }
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        games = await service.get_games_today()

    day_calls = [c for c in get.call_args_list if c.kwargs['params'].get('calendartype') != 'whitelist']
    assert [c.kwargs['params']['dates'] for c in day_calls] == [
        today.strftime('%Y%m%d'), (today + timedelta(days=1)).strftime('%Y%m%d'),
    ]
    assert games['LAL'].opponent == 'CHA'
    assert service.get_schedule_date() == today.isoformat()


@pytest.mark.asyncio
async def test_default_view_reads_further_days_until_a_pending_slate(service):
    """Today and tomorrow have only finished or uncountable games: the scan
    goes on to the rest of the window and finds the same slate as a full read."""
    today = _today()
    events_by_day = {
        today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=True, game_date=today)],
        today + timedelta(days=1): [
            _scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today + timedelta(days=1), season_type=4)
        ],
        today + timedelta(days=4): [
            _scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=today + timedelta(days=4))
        ],
    }
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ):
        games = await service.get_games_today()

    assert games['NYK'].opponent == 'GSW'
    assert 'LAL' not in games
    assert service.get_schedule_date() == (today + timedelta(days=4)).isoformat()


@pytest.mark.asyncio
async def test_upcoming_game_dates_reads_only_the_days_it_needs(service):
    today = _today()
    events_by_day = {
        today + timedelta(days=offset): [
            _scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today + timedelta(days=offset))
        ]
        for offset in range(1, 10)
    }
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        dates = await service.get_upcoming_game_dates(count=3)

    assert dates == [(today + timedelta(days=offset)).isoformat() for offset in (1, 2, 3)]
    day_calls = [c for c in get.call_args_list if c.kwargs['params'].get('calendartype') != 'whitelist']
    assert len(day_calls) == 4  # count + 1, not all 9 game days in the window


@pytest.mark.asyncio
async def test_day_events_refetched_after_ttl(service):
    from app.services import nba_matchup_service as module
    today = _today()
    events_by_day = {today: [_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)]}
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day),
    ) as get:
        await service.get_games_today()
        calls = get.await_count
        await service.get_games_today()
        assert get.await_count == calls
        stamped, events = service._day_events[today]
        service._day_events[today] = (stamped - timedelta(seconds=freshness.SLATE_TODAY.quiet_s), events)
        await service.get_games_today()

    assert get.await_count == calls + 1


@pytest.mark.asyncio
async def test_defense_is_read_once_until_a_box_score_write(service, mock_agg_rows):
    from datetime import datetime, timedelta
    from app.utils import data_generation

    read = AsyncMock(return_value=mock_agg_rows)
    with patch.object(service._db, 'get_team_defense_aggregates', read):
        first = await service.get_all_def_data()
        # Rebuilding the slate an hour later: no read (it used to expire in 5 minutes).
        service._def_cache['ts'] = datetime.now() - timedelta(hours=1)
        assert await service.get_all_def_data() == first
        data_generation.bump(data_generation.INJURIES, data_generation.STANDINGS)
        await service.get_all_def_data()
        assert read.await_count == 1

        data_generation.bump(data_generation.BOX_SCORES)
        await service.get_all_def_data()
        assert read.await_count == 2

        service._def_cache['ts'] = datetime.now() - timedelta(seconds=data_generation.MAX_AGE_S + 60)
        await service.get_all_def_data()
        assert read.await_count == 3


@pytest.mark.asyncio
async def test_no_defense_rows_are_tried_again_after_five_minutes(service, mock_agg_rows):
    from datetime import datetime, timedelta

    read = AsyncMock(return_value=[])
    with patch.object(service._db, 'get_team_defense_aggregates', read):
        await service.get_all_def_data()
        await service.get_all_def_data()
        assert read.await_count == 1
        service._def_cache['ts'] = datetime.now() - timedelta(minutes=6)
        read.return_value = mock_agg_rows
        data = await service.get_all_def_data()
        assert read.await_count == 2 and data['ranks']


@pytest.mark.asyncio
async def test_explicit_date_leaves_out_the_nba_cup_final(service):
    """A pinned date gets the same countability filter as the default slate:
    the Cup final is on ESPN's scoreboard as a regular-season game but counts
    in no fantasy matchup."""
    day = date(2026, 12, 11)
    final = _scoreboard_event(2, 24, 'BOS', 'SA', completed=False, game_date=day)
    final['competitions'][0]['notes'] = [{'type': 'event', 'headline': 'NBA Cup Championship'}]
    with patch.object(
        service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day({day: [final]}),
    ):
        games = await service.get_games_today(date='20261211')

    assert games == {}


def _postponed(event: dict) -> dict:
    event['status'] = {'type': {'name': 'STATUS_POSTPONED', 'state': 'post', 'completed': False}}
    return event


@pytest.mark.asyncio
async def test_a_postponed_game_is_not_on_the_slate(service):
    """Its players have no game tonight, on the default slate and on a picked date."""
    today = _today()
    events_by_day = {today: [
        _postponed(_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)),
        _scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=today),
    ]}
    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day)):
        assert set(await service.get_games_today()) == {'NYK', 'GSW'}
        assert set(await service.get_games_today(today.strftime('%Y%m%d'))) == {'NYK', 'GSW'}


@pytest.mark.asyncio
async def test_a_postponed_game_does_not_hold_the_default_slate(service):
    """Everything else today is final: the slate moves on to tomorrow."""
    today, tomorrow = _today(), _today() + timedelta(days=1)
    events_by_day = {
        today: [
            _postponed(_scoreboard_event(13, 30, 'LAL', 'CHA', completed=False, game_date=today)),
            _scoreboard_event(2, 5, 'BOS', 'CLE', completed=True, game_date=today),
        ],
        tomorrow: [_scoreboard_event(18, 9, 'NY', 'GS', completed=False, game_date=tomorrow)],
    }
    with patch.object(service._client, 'get', new_callable=AsyncMock, side_effect=_client_get_by_day(events_by_day)):
        assert set(await service.get_games_today()) == {'NYK', 'GSW'}
    assert service.get_schedule_date() == tomorrow.isoformat()
