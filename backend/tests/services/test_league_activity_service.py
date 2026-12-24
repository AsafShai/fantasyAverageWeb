import asyncio
import json
import time
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.exceptions import DataSourceError
from app.models.activity_models import ActivityTeam
from app.services import league_activity_service as las
from app.utils import background_tasks


async def refreshed(svc):
    """A due refresh runs behind the response that serves the last feed;
    this lets it finish and returns what the next request sees."""
    await svc.get_activity()
    await asyncio.gather(*list(background_tasks._tasks))
    return await svc.get_activity()
from app.services.league_activity_service import (
    GameLine,
    LeagueActivityService,
    Schedule,
    build_league_activity,
    merge_card_transactions,
    parse_game_logs,
    parse_pending_trades,
    parse_schedule,
    parse_teams,
)

FIXTURE = json.loads((Path(__file__).parent.parent / 'fixtures' / 'league_activity_2026_trimmed.json').read_text())
SEASON_START = date.fromisoformat(FIXTURE['season_start'])
ASAF, DOR = 1, 8
ADEBAYO, COLLINS, MOBLEY, REED, DUNN = 4066261, 3908845, 4432158, 4278562, 2991139
MAR17 = 'cf9f5a50-f1d8-4eb9-b3b3-e4e29927f4b9'


def build_fixture(**kwargs):
    txs, names = merge_card_transactions(FIXTURE['cards'])
    return build_league_activity(
        season_id=2026,
        transactions=txs,
        game_logs=parse_game_logs(FIXTURE['stat_cards'], 2026),
        schedule=parse_schedule(FIXTURE['schedule'], 1, 174),
        season_start=SEASON_START,
        teams=parse_teams(FIXTURE['league']),
        categories=['PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FG%', 'FT%'],
        latest_period=174,
        names=names,
        **kwargs,
    )


def raw_points(pid: int, first: int, last: int) -> tuple[float, int]:
    """Independent tally straight from the fixture JSON: points and games
    (minutes > 0) for pid over scoring periods first..last."""
    pts, games = 0.0, 0
    card = next(c for c in FIXTURE['stat_cards'] if c['id'] == pid)
    for s in card['player']['stats']:
        if first <= s['scoringPeriodId'] <= last and s['stats'].get('40', 0) > 0:
            pts += s['stats'].get('0', 0)
            games += 1
    return pts, games


# --- synthetic data -----------------------------------------------------------
# Day n's roster locks at noon UTC on Oct 20 + n; game ids are "g<period>".

DAY_MS = 86_400_000
LOCK0 = int(datetime(2025, 10, 21, 12, tzinfo=timezone.utc).timestamp() * 1000)


def lock(period: int) -> int:
    return LOCK0 + (period - 1) * DAY_MS


def schedule(last: int = 10) -> Schedule:
    return Schedule(
        period_lock={p: lock(p) for p in range(1, last + 2)},
        game_start={f'g{p}': lock(p) + 3 * 3_600_000 for p in range(1, last + 1)},
    )


def tx(tx_id: str, kind: str, ms: int, items: list[tuple], related: str | None = None) -> dict:
    out = {'id': tx_id, 'type': kind, 'status': 'EXECUTED', 'proposedDate': ms, 'scoringPeriodId': 0,
           'items': [{'type': t, 'playerId': pid, 'fromTeamId': f, 'toTeamId': to} for t, pid, f, to in items]}
    if related:
        out['relatedTransactionId'] = related
    return out


def games(pid_lines: dict[int, list[int]], played=True) -> dict[int, list[GameLine]]:
    return {pid: [GameLine(period=p, game_id=f'g{p}', box={'PTS': 10.0} if played else {}) for p in ps]
            for pid, ps in pid_lines.items()}


def build(txs, logs=None, last=10, **kw):
    return build_league_activity(
        season_id=2026, transactions=txs, game_logs=logs or {}, schedule=schedule(last),
        season_start=date(2025, 10, 21),
        teams=[ActivityTeam(team_id=i, name=f'T{i}', abbrev=f'T{i}') for i in (1, 2, 3)],
        categories=['PTS'], latest_period=last, **kw,
    )


class TestParsing:
    def test_card_transactions_are_merged_across_cards(self):
        shared = {'id': 'x', 'type': 'FREEAGENT', 'items': [{'type': 'ADD', 'playerId': 1, 'fromTeamId': 0, 'toTeamId': 3}]}
        other_copy = {'id': 'x', 'type': 'FREEAGENT', 'items': [{'type': 'DROP', 'playerId': 2, 'fromTeamId': 3, 'toTeamId': 0}]}
        txs, names = merge_card_transactions([
            {'id': 1, 'player': {'fullName': 'One'}, 'transactions': [shared]},
            {'id': 2, 'player': {'fullName': 'Two'}, 'transactions': [other_copy]},
        ])
        assert len(txs) == 1
        assert [i['type'] for i in txs[0]['items']] == ['ADD', 'DROP']
        assert names == {1: 'One', 2: 'Two'}

    def test_game_logs_keep_single_games_and_mark_dnp(self):
        card = {'id': 7, 'player': {'stats': [
            {'seasonId': 2026, 'scoringPeriodId': 3, 'statSourceId': 0, 'statSplitTypeId': 5, 'externalId': '11',
             'stats': {'0': 21.0, '6': 9.0, '14': 15.0, '40': 33.0}},
            {'seasonId': 2026, 'scoringPeriodId': 4, 'statSourceId': 0, 'statSplitTypeId': 5, 'externalId': '12', 'stats': {}},
            {'seasonId': 2026, 'scoringPeriodId': 0, 'statSourceId': 0, 'statSplitTypeId': 0, 'stats': {'0': 999.0}},
            {'seasonId': 2026, 'scoringPeriodId': 3, 'statSourceId': 1, 'statSplitTypeId': 5, 'stats': {'0': 18.0}},
        ]}}
        lines = parse_game_logs([card], 2026)[7]
        assert [(g.period, g.game_id) for g in lines] == [(3, '11'), (4, '12')]
        assert lines[0].box['PTS'] == 21.0 and lines[0].box['FGA'] == 15.0
        assert lines[0].box['MIN'] == 33.0
        assert lines[1].box == {}

    def test_schedule_locks_at_first_tip_and_fills_off_days(self):
        data = {'settings': {'proTeams': [
            {'proGamesByScoringPeriod': {'1': [{'id': 1, 'date': 5_000}], '3': [{'id': 3, 'date': 9_000_000_000}]}},
            {'proGamesByScoringPeriod': {'1': [{'id': 2, 'date': 4_000}]}},
        ]}}
        s = parse_schedule(data, 1, 3)
        assert s.period_lock[1] == 4_000  # earliest game of the day
        assert s.period_lock[2] == 4_000 + DAY_MS  # no games: a day after period 1
        assert s.game_start['2'] == 4_000


class TestRealTrade:
    """The 2026-03-17 trade between teams 1 and 8, from trimmed real data."""

    def trade(self, result):
        return next(t for t in result.trades if t.id == MAR17)

    def stint(self, result, pid):
        return next(p for s in self.trade(result).sides for p in s.received if p.player_id == pid)

    def test_sides_and_dates(self):
        trade = self.trade(build_fixture())
        received = {s.team_id: sorted(p.name for p in s.received) for s in trade.sides}
        assert received == {ASAF: ['Bam Adebayo', 'John Collins'], DOR: ['Evan Mobley']}
        assert trade.date == date(2026, 3, 17)

    def test_release_made_for_the_trade(self):
        result = build_fixture()
        assert [p.name for p in self.trade(result).released_for_trade] == ['Kris Dunn']
        trade_drops = [m for m in result.moves if m.kind == 'trade_drop']
        assert [p.player_id for m in trade_drops for p in m.dropped] == [DUNN]

    def test_stint_totals_match_raw_box_scores(self):
        adebayo = self.stint(build_fixture(), ADEBAYO)
        pts, games_played = raw_points(ADEBAYO, 148, 174)
        assert (adebayo.games_played, adebayo.totals['PTS']) == (games_played, pts) == (13, 266.0)
        assert adebayo.team_games == 14  # one DNP while on team 1
        assert adebayo.start == date(2026, 3, 17)
        assert adebayo.exit == 'on_roster'

    def test_season_over_marks_season_end(self):
        assert self.stint(build_fixture(season_over=True), ADEBAYO).exit == 'season_end'

    def test_released_player_picked_up_by_other_team(self):
        collins = self.stint(build_fixture(), COLLINS)
        assert (collins.exit, collins.end, collins.games_played) == ('released', date(2026, 3, 27), 5)
        assert collins.picked_up_after.team_id == DOR
        assert collins.picked_up_after.date == date(2026, 3, 30)

    def test_open_roster_spot_is_the_no_drop_pickup(self):
        spot = self.trade(build_fixture()).open_roster_spot
        assert (spot.team_id, spot.stint.player_id, spot.added_on) == (DOR, REED, date(2026, 3, 17))

    def test_released_list_threshold(self):
        assert all(r.stint.games_played >= las.MIN_RELEASED_GAMES for r in build_fixture().released)
        with patch.object(las, 'MIN_RELEASED_GAMES', 1):
            released = build_fixture().released
        assert ('John Collins', ASAF, DOR) in [(r.name, r.released_by, r.stint.team_id) for r in released]

    def test_feed_is_newest_first_and_has_the_trade(self):
        result = build_fixture()
        assert [m.at for m in result.moves] == sorted((m.at for m in result.moves), reverse=True)
        trade_move = next(m for m in result.moves if m.trade_id == MAR17)
        assert {trade_move.team_id, trade_move.other_team_id} == {ASAF, DOR}
        assert {m.kind for m in result.moves} <= {'add', 'drop', 'waiver', 'trade_drop', 'trade'}


class TestPendingTrades:
    # The real mPendingTransactions entry from 2026-10-26: LA (4) and MT (15)
    # accepted, DOR (8) voted to approve, processing a day after acceptance.
    PENDING = {'pendingTransactions': [{
        'acceptedDate': 1793005283870, 'expirationDate': 1793177739536, 'id': '0759883a-ffe5-45ca-a359-02ac21513d75',
        'isPending': True, 'processDate': 1793091683870, 'proposedDate': 1793005057011, 'scoringPeriodId': 7,
        'status': 'PENDING', 'teamActions': {'4': 'ACCEPTED', '15': 'ACCEPTED', '8': 'APPROVED'},
        'teamId': 4, 'type': 'TRADE_ACCEPT', 'items': [
            {'fromLineupSlotId': 5, 'fromTeamId': 15, 'playerId': 4066354, 'toLineupSlotId': -1, 'toTeamId': 4, 'type': 'TRADE'},
            {'fromLineupSlotId': 3, 'fromTeamId': 4, 'playerId': 3064290, 'toLineupSlotId': -1, 'toTeamId': 15, 'type': 'TRADE'},
        ]}]}
    NAMES = {4066354: 'Payton Pritchard', 3064290: 'Aaron Gordon'}

    def test_accepted_trade_with_sides_times_and_votes(self):
        [t] = parse_pending_trades(self.PENDING, self.NAMES)
        assert t.proposed_by == 4
        assert [(s.team_id, [p.name for p in s.received]) for s in t.sides] == [
            (4, ['Payton Pritchard']), (15, ['Aaron Gordon'])]
        assert t.accepted_at == datetime(2026, 10, 26, 9, 1, 23, 870000, tzinfo=timezone.utc)
        assert t.processes_at == datetime(2026, 10, 27, 9, 1, 23, 870000, tzinfo=timezone.utc)
        assert (t.approvals, t.vetoes) == (1, 0)

    def test_unaccepted_offers_and_other_pending_moves_are_left_out(self):
        base = self.PENDING['pendingTransactions'][0]
        data = {'pendingTransactions': [
            {**base, 'id': 'offer', 'type': 'TRADE_PROPOSAL'},
            {**base, 'id': 'claim', 'type': 'WAIVER'},
            {**base, 'id': 'done', 'status': 'EXECUTED'},
        ]}
        assert parse_pending_trades(data, self.NAMES) == []
        assert parse_pending_trades({}, {}) == []

    def test_side_that_gives_without_receiving_is_kept_and_order_is_soonest_first(self):
        base = self.PENDING['pendingTransactions'][0]
        one_way = {**base, 'id': 'one-way', 'processDate': base['processDate'] - 1, 'teamActions': {'8': 'VETOED'},
                   'items': [base['items'][0]]}
        sooner, later = parse_pending_trades({'pendingTransactions': [base, one_way]}, {})
        assert sooner.id == 'one-way' and later.id == base['id']
        assert [(s.team_id, s.received) for s in sooner.sides][1] == (15, [])
        assert sooner.sides[0].received[0].name == 'Player 4066354'
        assert (sooner.approvals, sooner.vetoes) == (0, 1)


class TestOwnership:
    def test_move_after_first_tip_counts_from_the_next_day(self):
        # Added after day 3's first tip-off: day 3's game isn't his team's.
        txs = [tx('a', 'FREEAGENT', lock(3) + 1, [('ADD', 10, 0, 1)])]
        b = las._Builder(txs, games({10: [3, 4, 5]}), schedule(), date(2025, 10, 21), {}, False, 10, False)
        s = b.stints[0]
        assert (s.first_period, b._games(s)[0]) == (4, 2)

    def test_per_game_lock_uses_the_players_own_tip_off(self):
        # Same add, but this league locks each player at his own game (3h after the day's lock).
        txs = [tx('a', 'FREEAGENT', lock(3) + 1, [('ADD', 10, 0, 1)])]
        b = las._Builder(txs, games({10: [3, 4, 5]}), schedule(), date(2025, 10, 21), {}, False, 10, True)
        assert b._games(b.stints[0])[0] == 3

    def test_dnp_counts_as_team_game_not_game_played(self):
        txs = [tx('d', 'DRAFT', lock(1) - 1, [('DRAFT', 10, 0, 1)])]
        logs = {10: [GameLine(1, 'g1', {'PTS': 12.0}), GameLine(2, 'g2', {})]}
        b = las._Builder(txs, logs, schedule(), date(2025, 10, 21), {}, False, 10, False)
        assert b._games(b.stints[0])[:2] == (1, 2)


class TestTrades:
    def test_trade_sides_and_onward_trade_link(self):
        txs = [
            tx('d1', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1)]),
            tx('d2', 'DRAFT', lock(1) - 8, [('DRAFT', 20, 0, 2)]),
            tx('t1', 'TRADE_ACCEPT', lock(3) - 5, [('TRADE', 10, 1, 2), ('TRADE', 20, 2, 1)], related='T1'),
            tx('t2', 'TRADE_ACCEPT', lock(6) - 5, [('TRADE', 20, 1, 3)], related='T2'),
        ]
        r = build(txs, games({10: [1, 2, 3, 4], 20: [3, 4, 5, 6]}))
        assert [t.id for t in r.trades] == ['T1', 'T2']
        t1 = r.trades[0]
        assert t1.date == date(2025, 10, 23)
        got = {s.team_id: [(p.player_id, p.games_played, p.exit, p.exit_trade_id) for p in s.received] for s in t1.sides}
        assert got == {1: [(20, 3, 'traded', 'T2')], 2: [(10, 2, 'on_roster', None)]}

    def test_same_day_trade_and_release_is_a_zero_day_stint(self):
        txs = [
            tx('d', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1)]),
            tx('t', 'TRADE_ACCEPT', lock(4) - 9, [('TRADE', 10, 1, 2)], related='T'),
            tx('r', 'ROSTER', lock(4) - 5, [('DROP', 10, 2, 0)]),
        ]
        stint = build(txs, games({10: [3, 4]})).trades[0].sides[1].received[0]
        assert (stint.days, stint.games_played, stint.exit) == (0, 0, 'released')

    def test_open_spot_needs_a_pickup_without_a_drop_inside_the_window(self):
        base = [
            tx('d1', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1), ('DRAFT', 11, 0, 1)]),
            tx('d2', 'DRAFT', lock(1) - 8, [('DRAFT', 20, 0, 2)]),
            tx('t', 'TRADE_ACCEPT', lock(3) - 5, [('TRADE', 10, 1, 2), ('TRADE', 11, 1, 2), ('TRADE', 20, 2, 1)], related='T'),
        ]
        swap = tx('s', 'FREEAGENT', lock(3), [('ADD', 30, 0, 1), ('DROP', 20, 1, 0)])
        late = tx('l', 'FREEAGENT', lock(3) + 4 * DAY_MS, [('ADD', 31, 0, 1)])
        assert build(base + [swap, late]).trades[0].open_roster_spot is None
        clean = tx('c', 'FREEAGENT', lock(3) + DAY_MS, [('ADD', 32, 0, 1)])
        spot = build(base + [clean]).trades[0].open_roster_spot
        assert (spot.team_id, spot.stint.player_id) == (1, 32)

    def test_draft_pick_trades_are_ignored(self):
        txs = [tx('p', 'TRADE_ACCEPT', lock(1) - 99, [('DRAFT_TRADE', 0, 1, 2)], related='P')]
        assert build(txs).trades == []

    def test_released_then_readded_by_same_team_is_not_listed(self):
        txs = [
            tx('d', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1)]),
            tx('r', 'ROSTER', lock(2) - 5, [('DROP', 10, 1, 0)]),
            tx('a', 'FREEAGENT', lock(3) - 5, [('ADD', 10, 0, 1)]),
        ]
        with patch.object(las, 'MIN_RELEASED_GAMES', 1):
            assert build(txs, games({10: [1, 2, 3, 4, 5]})).released == []


class TestCurrentPickups:
    def test_lists_open_free_agent_and_waiver_stints_only(self):
        txs = [
            tx('d', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1)]),
            tx('a', 'FREEAGENT', lock(3) - 5, [('ADD', 20, 0, 1)]),
            tx('w', 'WAIVER', lock(4) - 5, [('ADD', 30, 0, 2)]),
            tx('x', 'FREEAGENT', lock(2) - 5, [('ADD', 40, 0, 3)]),
            tx('r', 'ROSTER', lock(5) - 5, [('DROP', 40, 3, 0)]),
            tx('y', 'FREEAGENT', lock(2) - 5, [('ADD', 50, 0, 3)]),
            tx('t', 'TRADE_ACCEPT', lock(6) - 5, [('TRADE', 50, 3, 2)], related='T'),
        ]
        r = build(txs, games({10: [1, 2, 3], 20: [2, 3, 4, 5], 30: [3, 4, 5, 6], 40: [2, 3], 50: [2, 3]}))
        got = [(p.player_id, p.team_id, p.start, p.games_played, p.exit) for p in r.current_pickups]
        assert got == [
            (20, 1, date(2025, 10, 23), 3, 'on_roster'),
            (30, 2, date(2025, 10, 24), 3, 'on_roster'),
        ]

    def test_pickup_is_valued_against_the_pool(self):
        txs = [tx('a', 'FREEAGENT', lock(3) - 5, [('ADD', 20, 0, 1)])]
        logs = games({20: [3, 4, 5]})
        pool = {**logs, 21: [GameLine(p, f'g{p}', {'PTS': 5.0}) for p in (3, 4, 5)]}
        value = build(txs, logs, pool_logs=pool).current_pickups[0].value
        assert (value.rank, value.of) == (1, 2)
        assert value.z > 0


class TestPickups:
    TXS = [
        tx('d', 'DRAFT', lock(1) - 9, [('DRAFT', 10, 0, 1)]),
        tx('r', 'ROSTER', lock(2) - 5, [('DROP', 10, 1, 0)]),
        tx('w', 'WAIVER', lock(3) - 5, [('ADD', 10, 0, 2)]),
        tx('t', 'TRADE_ACCEPT', lock(5) - 5, [('TRADE', 10, 2, 3)], related='T'),
        tx('a', 'FREEAGENT', lock(4) - 5, [('ADD', 20, 0, 1)]),
        tx('b', 'FREEAGENT', lock(6) - 5, [('ADD', 30, 0, 1), ('DROP', 20, 1, 0)]),
        tx('c', 'FREEAGENT', lock(8) - 5, [('ADD', 20, 0, 1), ('DROP', 30, 1, 0)]),
    ]

    def test_every_pickup_with_where_he_came_from_and_is_now(self):
        r = build(self.TXS, games({10: [1, 3, 4, 5, 6], 20: [4, 5, 6, 9], 30: [6, 7]}))
        got = [(p.player_id, p.kind, p.team_id, p.from_team_id, p.now_team_id, p.exit, p.games_played) for p in r.pickups]
        assert got == [
            # drafted by 1, claimed by 2, then traded to 3: the draft and the trade are not pickups
            (10, 'waiver', 2, 1, 3, 'traded', 2),
            (20, 'add', 1, None, 1, 'released', 2),
            (20, 'add', 1, 1, 1, 'on_roster', 1),
            (30, 'add', 1, None, None, 'released', 2),
        ]
        assert r.pickups[0].totals['PTS'] == 20.0

    def test_ranked_against_the_pool_over_his_own_dates(self):
        logs = games({20: [4, 5]})
        pool = {**logs, 21: [GameLine(p, f'g{p}', {'PTS': 5.0}) for p in (4, 5)]}
        first = next(p for p in build(self.TXS, logs, pool_logs=pool).pickups if p.player_id == 20)
        assert first.rank == 1
        assert first.z > 0


class TestServiceCaching:
    LEAGUE = {'status': {'firstScoringPeriod': 1, 'latestScoringPeriod': 3, 'finalScoringPeriod': 10},
              'teams': [{'id': 1, 'name': 'One', 'abbrev': 'ONE'}],
              'settings': {'scoringSettings': {'scoringItems': [{'statId': 0}]},
                           'rosterSettings': {'rosterLocktimeType': 'FIRSTGAME_SCORINGPERIOD'}}}
    CARD = {'id': 10, 'player': {'fullName': 'Ten'}, 'transactions': [
        {'id': 'd', 'type': 'DRAFT', 'status': 'EXECUTED', 'proposedDate': 1, 'items': [
            {'type': 'DRAFT', 'playerId': 10, 'fromTeamId': 0, 'toTeamId': 1}]}]}

    @pytest.fixture(autouse=True)
    def fresh_cache(self):
        las._cache.clear()
        yield
        las._cache.clear()

    def service(self, fail=False):
        calls = []

        async def fake_get(params, fantasy_filter=None, url=None, etag_key=None):
            views = tuple(v for k, v in params if k == 'view')
            calls.append(views[0] if 'kona_playercard' not in views else
                         ('stats' if 'filterIds' in (fantasy_filter or '') else 'cards'))
            if fail:
                raise httpx.ConnectError('down')
            if 'mSettings' in views:
                return self.LEAGUE
            if 'proTeamSchedules_wl' in views:
                return {'settings': {'proTeams': []}}
            if 'filterIds' in (fantasy_filter or ''):
                return {'players': [{'id': 10, 'player': {'stats': []}}]}
            return {'players': [self.CARD, {'id': 99, 'player': {'fullName': 'No moves'}, 'transactions': []}]}

        svc = LeagueActivityService(season_id=2026, league_id=1)
        svc._get = AsyncMock(side_effect=fake_get)
        return svc, calls

    @pytest.mark.asyncio
    async def test_cold_start_is_a_handful_of_calls_then_cached(self):
        svc, calls = self.service()
        first = await svc.get_activity()
        assert sorted(calls) == ['cards', 'mSettings', 'proTeamSchedules_wl', 'stats']
        assert [t.abbrev for t in first.teams] == ['ONE']

        calls.clear()
        assert await svc.get_activity() is first
        assert calls == []

    @pytest.mark.asyncio
    async def test_each_source_refreshes_on_its_own_schedule(self):
        svc, calls = self.service()
        await svc.get_activity()
        calls.clear()
        las._cache.cards_at -= las.CARDS_TTL_SECONDS + 1
        await refreshed(svc)
        assert sorted(calls) == ['cards', 'mSettings']  # stats and schedule still fresh

        calls.clear()
        las._cache.stats_at -= las.STATS_TTL_SECONDS + 1
        las._cache.schedule_at -= las.SCHEDULE_TTL_SECONDS + 1
        await refreshed(svc)
        assert sorted(calls) == ['proTeamSchedules_wl', 'stats']

    @pytest.mark.asyncio
    async def test_players_with_transactions_and_the_value_pool_get_stats(self, monkeypatch):
        monkeypatch.setattr(las, 'VALUE_POOL_SIZE', 1)
        svc, _ = self.service()
        await svc.get_activity()
        filters = [c.args[1] for c in svc._get.call_args_list if len(c.args) > 1 and c.args[1]]
        stats_filter = next(f for f in filters if 'filterIds' in f)
        # Card 10 has moves and is also the most-owned; 99 has neither role.
        assert '"value":[10]' in stats_filter.replace(' ', '')

    @pytest.mark.asyncio
    async def test_stats_ask_for_this_seasons_periods_and_cards_for_no_stats(self):
        svc, _ = self.service()
        await svc.get_activity()
        filters = [json.loads(c.args[1]) for c in svc._get.call_args_list if len(c.args) > 1 and c.args[1]]
        stats = next(f for f in filters if 'filterIds' in f['players'])['players']
        cards = next(f for f in filters if 'filterIds' not in f['players'])['players']
        # Every period of the season (final is 10), so no earlier season's games.
        assert stats['filterStatsForScoringPeriodIds'] == {'value': list(range(1, 11))}
        assert 'filterStatsForTopScoringPeriodIds' not in stats
        assert cards['filterStatsForSourceIds'] == {'value': [99]}

    def test_stats_filter_without_league_settings_falls_back_to_top_periods(self):
        svc = LeagueActivityService(season_id=2026, league_id=1)
        flt = json.loads(svc._stats_filter([10]))['players']
        assert flt['filterStatsForTopScoringPeriodIds'] == {'value': 200, 'additionalValue': ['002026']}

    @pytest.mark.asyncio
    async def test_failure_without_cache_raises(self):
        svc, _ = self.service(fail=True)
        with pytest.raises(DataSourceError):
            await svc.get_activity()

    @pytest.mark.asyncio
    async def test_failure_serves_last_good_result(self):
        svc, _ = self.service()
        good = await svc.get_activity()
        las._cache.cards_at -= las.CARDS_TTL_SECONDS + 1
        failing, _ = self.service(fail=True)
        assert await failing.get_activity() is good


class TestConditionalRefresh:
    """Refreshes send the last ETag; a 304 keeps what was parsed and the built result."""
    LEAGUE = TestServiceCaching.LEAGUE
    CARD = TestServiceCaching.CARD

    @pytest.fixture(autouse=True)
    def fresh_cache(self):
        las._cache.clear()
        yield
        las._cache.clear()

    def service(self):
        svc = LeagueActivityService(season_id=2026, league_id=1)
        sent = []
        state = {'unchanged': False}

        async def fake_http_get(url, params=None, headers=None):
            headers = headers or {}
            views = tuple(v for k, v in params if k == 'view')
            flt = headers.get('x-fantasy-filter') or ''
            kind = ('stats' if 'filterIds' in flt else 'cards') if 'kona_playercard' in views else views[0]
            sent.append((kind, headers.get('If-None-Match')))
            req = httpx.Request('GET', url)
            if state['unchanged'] and headers.get('If-None-Match'):
                return httpx.Response(304, request=req)
            if kind == 'mSettings':
                body = self.LEAGUE
            elif kind == 'proTeamSchedules_wl':
                body = {'settings': {'proTeams': []}}
            elif kind == 'stats':
                body = {'players': [{'id': 10, 'player': {'stats': []}}]}
            else:
                body = {'players': [self.CARD]}
            return httpx.Response(200, json=body, headers={'ETag': f'W/"{kind}"'}, request=req)

        client = AsyncMock()
        client.get.side_effect = fake_http_get
        svc._client = client
        return svc, sent, state

    @staticmethod
    def age_feed(seconds):
        """As if the feed had last been confirmed ``seconds`` ago."""
        las._cache.cards_at -= seconds
        las._cache.stats_at -= seconds
        las._cache.result_checked = (las._cache.cards_at, las._cache.stats_at, las._cache.schedule_at)

    def expire_all(self):
        las._cache.cards_at -= las.CARDS_TTL_SECONDS + 1
        las._cache.stats_at -= las.STATS_TTL_SECONDS + 1
        las._cache.schedule_at -= las.SCHEDULE_TTL_SECONDS + 1

    @pytest.mark.asyncio
    async def test_first_fetch_is_unconditional(self):
        svc, sent, _ = self.service()
        await svc.get_activity()
        assert sorted(sent) == [('cards', None), ('mSettings', None), ('proTeamSchedules_wl', None), ('stats', None)]

    @pytest.mark.asyncio
    async def test_unchanged_sources_keep_data_and_result(self):
        svc, sent, state = self.service()
        first = await svc.get_activity()
        sent.clear()
        state['unchanged'] = True
        self.expire_all()
        second = await refreshed(svc)
        assert second.model_dump(exclude={'last_updated'}) == first.model_dump(exclude={'last_updated'})
        assert second.last_updated >= first.last_updated
        assert await svc.get_activity() is second  # no new check, no new copy
        assert sorted(sent) == [('cards', 'W/"cards"'), ('mSettings', 'W/"mSettings"'),
                                ('proTeamSchedules_wl', 'W/"proTeamSchedules_wl"'), ('stats', 'W/"stats"')]
        assert las._cache.stats[10] == []

    @pytest.mark.asyncio
    async def test_changed_source_rebuilds(self):
        svc, sent, state = self.service()
        first = await svc.get_activity()
        self.expire_all()
        second = await refreshed(svc)  # every source answers 200 again
        assert second is not first
        assert second.model_dump(exclude={'last_updated'}) == first.model_dump(exclude={'last_updated'})

    @pytest.mark.asyncio
    async def test_due_refresh_serves_last_feed_without_waiting_on_espn(self):
        svc, sent, state = self.service()
        first = await svc.get_activity()
        sent.clear()
        self.expire_all()
        served = await svc.get_activity()
        assert served is first
        assert sent == []  # nothing asked of ESPN before the response
        again = await svc.get_activity()  # refresh pending: no second one
        assert again is first
        await asyncio.gather(*list(background_tasks._tasks))
        assert sorted(k for k, _ in sent) == ['cards', 'mSettings', 'proTeamSchedules_wl', 'stats']

    @pytest.mark.asyncio
    async def test_feed_unchecked_for_long_refreshes_in_foreground(self):
        svc, sent, state = self.service()
        first = await svc.get_activity()
        self.age_feed(las.STALE_SERVE_SECONDS + 1)
        second = await svc.get_activity()  # every source answers 200 again
        assert second is not first

    @pytest.mark.asyncio
    async def test_failed_stats_round_drops_its_etags(self):
        svc, sent, state = self.service()
        await svc.get_activity()
        las._cache.stats_at -= las.STATS_TTL_SECONDS + 1
        original = svc._client.get.side_effect

        async def failing(url, params=None, headers=None):
            if 'filterIds' in ((headers or {}).get('x-fantasy-filter') or ''):
                raise httpx.ConnectError('down')
            return await original(url, params=params, headers=headers)

        svc._client.get.side_effect = failing
        with patch.object(las.asyncio, 'sleep', new=AsyncMock()):
            await refreshed(svc)  # serves the last good result
        assert not any(k[0] == 'stats' for k in las._cache.etags if isinstance(k, tuple))

    @pytest.mark.asyncio
    async def test_stats_refresh_drops_etags_of_batches_no_longer_requested(self):
        svc, sent, state = self.service()
        await svc.get_activity()
        assert ('stats', (10,)) in las._cache.etags
        las._cache.pool_ids = [11]  # the card list moved: the batch is now (10, 11)
        las._cache.cards_at = las._cache.schedule_at = time.monotonic()
        las._cache.stats_at -= las.STATS_TTL_SECONDS + 1
        await refreshed(svc)
        assert [k for k in las._cache.etags if isinstance(k, tuple)] == [('stats', (10, 11))]


class TestStintRoleSplit:
    def test_lock_bench_ir_and_a_missing_slot(self):
        # Traded after period 3's lock, so that game stays with the old team.
        txs = [
            tx('draft', 'DRAFT', lock(1) - 3_600_000, [('DRAFT', 10, None, 1)]),
            tx('trade', 'TRADE_ACCEPT', lock(3) + 3_600_000, [('TRADE', 10, 1, 2)]),
        ]
        logs = {10: [
            GameLine(2, 'g2', {'PTS': 10.0}),
            GameLine(3, 'g3', {'PTS': 20.0}),
            GameLine(4, 'g4', {'PTS': 8.0}),
            GameLine(5, 'g5', {'PTS': 40.0}),
            GameLine(6, 'g6', {}),  # did not play
        ]}
        builder = las._Builder(txs, logs, schedule(), date(2025, 10, 21), {}, False, 10, False)
        slots = {(1, 2): 'PG', (1, 3): 'BE', (2, 4): 'IR'}  # period 5 has no slot
        lines = builder.stint_stats(10, slots)

        assert [line.team_id for line in lines] == [2, 1]
        current, earlier = lines
        assert current.current is True and earlier.current is False
        assert current.games_played == 2 and current.totals['PTS'] == 48
        assert current.ir is not None and current.ir.gp == 1 and current.ir.totals['PTS'] == 8
        assert current.started.gp == 0 and current.bench.gp == 0
        assert current.unsplit_games == 1
        # The period-3 game locked before the trade, and its bench points stay off Started.
        assert earlier.games_played == 2 and earlier.totals['PTS'] == 30
        assert earlier.started.gp == 1 and earlier.started.totals['PTS'] == 10
        assert earlier.bench.gp == 1 and earlier.bench.totals['PTS'] == 20
        assert earlier.ir is None and earlier.unsplit_games == 0


class TestFetchRetry:
    @pytest.mark.asyncio
    async def test_transport_error_is_retried(self):
        svc = LeagueActivityService(season_id=2026, league_id=1)
        ok = httpx.Response(200, json={'ok': True}, request=httpx.Request('GET', svc.url))
        client = AsyncMock()
        client.get.side_effect = [httpx.RemoteProtocolError('Server disconnected'), ok]
        svc._client = client
        with patch.object(las.asyncio, 'sleep', new=AsyncMock()):
            assert await svc._get([('view', 'mTeam')]) == {'ok': True}
        assert client.get.call_count == 2

    @pytest.mark.asyncio
    async def test_gives_up_after_retries(self):
        svc = LeagueActivityService(season_id=2026, league_id=1)
        client = AsyncMock()
        client.get.side_effect = httpx.ConnectError('down')
        svc._client = client
        with patch.object(las.asyncio, 'sleep', new=AsyncMock()), pytest.raises(httpx.ConnectError):
            await svc._get([('view', 'mTeam')])
        assert client.get.call_count == las.FETCH_RETRIES + 1


class TestStintStats:
    """The player page's per-stretch lines: minutes, usage and z per role."""

    def builder(self, valuer=None):
        txs = [tx('d', 'DRAFT', lock(1) - 1, [('DRAFT', 7, 0, 1)])]
        logs = {7: [GameLine(period=p, game_id=f'g{p}', box={'PTS': 10.0 * p, 'MIN': 30.0}) for p in (1, 2, 3)]}
        return las._Builder(txs, logs, schedule(5), date(2025, 10, 21), {}, False, 5, False, valuer)

    def test_minutes_ride_in_the_totals_and_usage_is_a_per_game_mean(self):
        slots = {(1, 1): 'PG', (1, 2): 'PG', (1, 3): 'BE'}
        [line] = self.builder().stint_stats(7, slots, {1: 20.0, 2: 30.0, 3: 10.0})
        assert line.totals['MIN'] == 90.0
        assert line.usg == 20.0
        assert line.started.usg == 25.0 and line.bench.usg == 10.0
        assert (line.usage_games, line.started.usage_games, line.bench.usage_games) == (3, 2, 1)
        assert line.z is None and line.started.z is None

    def test_usage_observation_counts_exclude_missing_boxes_but_include_zero(self):
        slots = {(1, 1): 'PG', (1, 2): 'PG', (1, 3): 'BE'}
        [line] = self.builder().stint_stats(7, slots, {1: 0.0, 3: 20.0})
        assert line.games_played == 3 and line.started.gp == 2
        assert (line.usage_games, line.started.usage_games, line.bench.usage_games) == (2, 1, 1)
        assert line.usg == 10.0 and line.started.usg == 0.0

    def test_usage_is_none_without_any_game_matched(self):
        [line] = self.builder().stint_stats(7, {(1, 1): 'PG'}, {})
        assert line.usg is None and line.started.usg is None
        assert line.usage_games == line.started.usage_games == 0

    def test_z_comes_from_the_pool_valuer(self):
        pool = {i: [GameLine(period=p, game_id=f'g{p}', box={'PTS': float(i)}) for p in (1, 2, 3)] for i in range(1, 21)}
        valuer = las.StintValuer(pool, ['PTS'], set(), 5)
        [line] = self.builder(valuer).stint_stats(7, {(1, 1): 'PG', (1, 2): 'PG', (1, 3): 'BE'})
        assert line.z is not None and line.z > 0
        assert line.started.z is not None and line.bench.z > line.started.z
        assert line.ir is None
