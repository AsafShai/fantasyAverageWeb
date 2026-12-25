import json
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.exceptions import DataSourceError
from app.services import league_activity_service as las
from app.services.league_activity_service import (
    LeagueActivityService,
    build_player_moves,
    merge_card_transactions,
    player_stints,
)

FIXTURE = json.loads((Path(__file__).parent.parent / 'fixtures' / 'league_activity_2026_trimmed.json').read_text())
ME, OTHER, IN_TRADE, DROPPED_FOR_ME = 100, 200, 300, 400
NAMES = {ME: 'Me', OTHER: 'Other', IN_TRADE: 'Trade Partner', DROPPED_FOR_ME: 'Bench Guy'}


def item(kind, pid, frm, to, **extra):
    return {'type': kind, 'playerId': pid, 'fromTeamId': frm, 'toTeamId': to, **extra}


def tx(tx_id, kind, ms, *items, status='EXECUTED'):
    return {'id': tx_id, 'type': kind, 'status': status, 'proposedDate': ms, 'items': list(items)}


SEASON = [
    tx('d', 'DRAFT', 1_000, item('DRAFT', ME, 0, 1, overallPickNumber=26)),
    # standalone drop with a lineup move for someone else riding along
    tx('r', 'ROSTER', 2_000, item('LINEUP', OTHER, 1, 1), item('DROP', ME, 1, 0)),
    tx('w', 'WAIVER', 3_000, item('ADD', ME, 0, 2), item('DROP', DROPPED_FOR_ME, 2, 0)),
    tx('lineup', 'ROSTER', 3_500, item('LINEUP', ME, 2, 2)),
    tx('t', 'TRADE_ACCEPT', 4_000,
       item('TRADE', ME, 2, 3), item('TRADE', IN_TRADE, 3, 2), item('DROP', OTHER, 3, 0)),
    tx('pending', 'TRADE_ACCEPT', 5_000, item('TRADE', ME, 3, 1), status='PENDING'),
    tx('f', 'FREEAGENT', 6_000, item('ADD', OTHER, 0, 3), item('DROP', ME, 3, 0)),
    tx('a', 'FREEAGENT', 7_000, item('ADD', ME, 0, 4)),
]


def test_moves_cover_draft_adds_drops_and_trades_only():
    moves = build_player_moves(ME, list(reversed(SEASON)), NAMES, num_teams=12)
    assert [m.kind for m in moves] == ['draft', 'drop', 'waiver', 'trade', 'drop', 'add']
    draft, standalone, claim, trade, drop, add = moves
    assert (draft.team_id, draft.pick, draft.round) == (1, 26, 3)
    assert (standalone.team_id, standalone.swapped) == (1, [])
    assert claim.team_id == 2 and [p.name for p in claim.swapped] == ['Bench Guy']
    assert (trade.team_id, trade.from_team_id) == (3, 2)
    assert {s.team_id: [p.player_id for p in s.players] for s in trade.trade_sides} == {3: [ME], 2: [IN_TRADE]}
    assert [(d.team_id, [p.player_id for p in d.players]) for d in trade.trade_drops] == [(3, [OTHER])]
    assert drop.team_id == 3 and [p.name for p in drop.swapped] == ['Other'] and not drop.in_trade
    assert add.team_id == 4 and add.swapped == []
    assert draft.at == datetime.fromtimestamp(1, tz=timezone.utc)


def test_drop_to_make_room_in_a_trade_is_flagged():
    moves = build_player_moves(OTHER, SEASON, NAMES, num_teams=12)
    trade_drop = next(m for m in moves if m.id == 't')
    assert (trade_drop.kind, trade_drop.team_id, trade_drop.in_trade) == ('drop', 3, True)


def test_stints_follow_the_moves():
    stints = player_stints(build_player_moves(ME, SEASON, NAMES, num_teams=12))
    ms = lambda s: (s.team_id, s.start.timestamp() * 1000, s.end and s.end.timestamp() * 1000)
    assert [ms(s) for s in stints] == [
        (1, 1_000, 2_000), (2, 3_000, 4_000), (3, 4_000, 6_000), (4, 7_000, None),
    ]


def test_player_with_no_moves():
    assert build_player_moves(999, SEASON, NAMES, num_teams=12) == []
    assert player_stints([]) == []


def test_real_trade_lists_both_sides():
    txs, names = merge_card_transactions(FIXTURE['cards'])
    mobley = 4432158
    moves = build_player_moves(mobley, txs, names, num_teams=12)
    assert [m.kind for m in moves] == ['draft', 'trade', 'drop']
    trade = moves[1]
    assert (trade.from_team_id, trade.team_id) == (1, 8)
    sides = {s.team_id: sorted(p.player_id for p in s.players) for s in trade.trade_sides}
    assert sides == {8: [mobley], 1: sorted([3908845, 4066261])}
    assert [(d.team_id, [p.player_id for p in d.players]) for d in trade.trade_drops] == [(1, [2991139])]
    assert all(p.name and not p.name.startswith('Player ') for s in trade.trade_sides for p in s.players)


@pytest.fixture
def fresh_cache():
    las._cache.clear()
    yield
    las._cache.clear()


@pytest.mark.asyncio
async def test_service_reads_cards_only(fresh_cache):
    service = LeagueActivityService(season_id=2026, league_id=1)
    responses = {'league': FIXTURE['league'], 'cards': {'players': FIXTURE['cards']}}

    async def fake_get(params, fantasy_filter=None, url=None, etag_key=None):
        return responses.get(etag_key)

    with patch.object(service, '_get', side_effect=fake_get) as get:
        history = await service.get_player_history(4432158)
        again = await service.get_player_history(4432158)
    keys = [call.kwargs.get('etag_key') for call in get.call_args_list]
    assert keys[:2] == ['league', 'cards']
    assert keys.count('league') == 1 and keys.count('cards') == 1
    assert [m.kind for m in history.moves] == ['draft', 'trade', 'drop']
    assert [s.team_id for s in history.stints] == [1, 8]
    assert history.stints[-1].end is not None
    assert {t.team_id for t in history.teams} >= {1, 8}
    assert again.moves == history.moves


@pytest.mark.asyncio
async def test_service_raises_when_espn_is_down_and_nothing_cached(fresh_cache):
    service = LeagueActivityService(season_id=2026, league_id=1)
    with patch.object(service, '_get', AsyncMock(side_effect=httpx.ConnectError('down'))):
        with pytest.raises(DataSourceError):
            await service.get_player_history(1)


@pytest.mark.asyncio
async def test_usage_is_keyed_by_scoring_period():
    from datetime import date

    service = LeagueActivityService(season_id=2026, league_id=1)
    start = las.settings.season_start
    played = {'min': 30, 'fga': 15, 'fta': 4, 'tov': 2, 't_fga': 85, 't_fta': 20, 't_tov': 12, 't_min': 240}
    rows = [
        {'game_date': start, **played},
        {'game_date': date.fromordinal(start.toordinal() + 2), **played},
        {'game_date': date.fromordinal(start.toordinal() + 3), 'min': 0},  # sat: no usage
    ]
    with patch('app.services.db_service.DBService.get_player_box_logs', AsyncMock(return_value=rows)):
        usage = await service._safe_usage(7)
    assert set(usage) == {1, 3}
    assert usage[1] == 28.4


@pytest.mark.asyncio
async def test_usage_failure_leaves_lines_without_usage():
    service = LeagueActivityService(season_id=2026, league_id=1)
    with patch('app.services.db_service.DBService.get_player_box_logs', AsyncMock(side_effect=RuntimeError('db'))):
        assert await service._safe_usage(7) == {}


def _fixture_service(fail_pool_for=None):
    """A service on the fixture league. ``fail_pool_for``: every stats call but
    this player's own card fails while ``state['pool_down']`` is set."""
    service = LeagueActivityService(season_id=2026, league_id=1)
    state = {'pool_down': fail_pool_for is not None}
    stats_calls: list[list[int]] = []

    async def fake_get(params, fantasy_filter=None, url=None, etag_key=None):
        if etag_key == 'league':
            return FIXTURE['league']
        if etag_key == 'cards':
            return {'players': FIXTURE['cards']}
        if etag_key == 'schedule':
            return FIXTURE['schedule']
        ids = json.loads(fantasy_filter)['players']['filterIds']['value']
        stats_calls.append(ids)
        if state['pool_down'] and ids != [fail_pool_for]:
            raise httpx.ConnectError('down')
        return {'players': [c for c in FIXTURE['stat_cards'] if c['id'] in ids]}

    service._get = AsyncMock(side_effect=fake_get)
    service._lineup_slots = AsyncMock(return_value={})
    service._safe_usage = AsyncMock(return_value={})
    return service, state, stats_calls


MOBLEY = 4432158


@pytest.mark.asyncio
async def test_no_z_while_the_pool_is_partial_then_retried(fresh_cache):
    service, state, stats_calls = _fixture_service(fail_pool_for=MOBLEY)
    partial = await service.get_player_history(MOBLEY)
    # Only his own log is in: his lines are served, without a z.
    assert set(las._cache.stats) == {MOBLEY} and len(las._cache.pool_ids) > 1
    assert partial.stint_stats_ready and sum(s.games_played for s in partial.stint_stats) > 0
    assert [s.z for s in partial.stint_stats] == [None] * len(partial.stint_stats)

    state['pool_down'] = False
    full = await service.get_player_history(MOBLEY)
    assert all(s.z is not None for s in full.stint_stats if s.games_played)

    stats_calls.clear()
    await service.get_player_history(MOBLEY)
    assert not any(set(ids) - {MOBLEY} for ids in stats_calls)  # the pool is loaded once


@pytest.mark.asyncio
async def test_full_pool_gives_the_activity_feeds_z(fresh_cache):
    service, _, _ = _fixture_service()
    history = await service.get_player_history(MOBLEY)  # the feed was never built
    assert las._cache.result is None
    got = {s.team_id: s.z for s in history.stint_stats}

    las._cache.clear()
    feed = await _fixture_service()[0].get_activity()
    traded = [p for t in feed.trades for side in t.sides for p in side.received
              if p.player_id == MOBLEY and p.value is not None]
    assert traded
    for stint in traded:
        assert got[stint.team_id] == stint.value.z


@pytest.mark.asyncio
async def test_weights_give_the_feed_and_the_player_page_the_same_z(fresh_cache):
    weights = {'PTS': 0.0, 'REB': 2.0, 'NOT_IN_THE_LEAGUE': 2.0}
    service, _, stats_calls = _fixture_service()
    even_feed = await service.get_activity()
    calls = len(stats_calls)
    feed = await service.get_activity(weights)
    history = await service.get_player_history(MOBLEY, weights)
    even_history = await service.get_player_history(MOBLEY)
    assert len(stats_calls) == calls  # valued from what was already loaded

    def stints(activity):
        return [p for t in activity.trades for side in t.sides for p in side.received if p.value is not None]

    assert [p.value.cat_z for p in stints(feed)] == [p.value.cat_z for p in stints(even_feed)]
    assert [p.value.z for p in stints(feed)] != [p.value.z for p in stints(even_feed)]
    assert [m.id for m in feed.moves] == [m.id for m in even_feed.moves]
    got = {s.team_id: s.z for s in history.stint_stats}
    even = {s.team_id: s.z for s in even_history.stint_stats}
    assert got != even
    mobley = [p for p in stints(feed) if p.player_id == MOBLEY]
    assert mobley and all(got[p.team_id] == p.value.z for p in mobley)


@pytest.mark.asyncio
async def test_a_weighted_feed_is_kept_until_the_feed_changes(fresh_cache):
    service, _, _ = _fixture_service()
    even = await service.get_activity()
    first = await service.get_activity({'REB': 2.0})
    with patch.object(las, 'build_league_activity', side_effect=AssertionError('built again')):
        again = await service.get_activity({'REB': 2.0, 'AST': 1.0})
        assert again == first and again.moves is first.moves
        assert await service.get_activity({'REB': 1.0}) is even  # every category at 1: the feed itself
        assert await service.get_activity({'NOT_IN_THE_LEAGUE': 2.0}) is even
    las._cache.result_key = ('changed',)
    assert (await service.get_activity({'REB': 2.0})).moves is not first.moves
    for i in range(las.WEIGHTED_FEEDS + 3):
        await service.get_activity({'REB': round(0.1 * i, 1)})
    assert len(las._cache.weighted) == las.WEIGHTED_FEEDS
