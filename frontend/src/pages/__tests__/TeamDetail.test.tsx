import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, RosterDay, TeamDetail as TeamDetailData } from '../../types/api';
import { renderWithProviders } from '../../test/helpers';
import { StatValue, ZButton } from '../../components/team/boardParts';
import type { BoardRow } from '../../hooks/useTeamBoard';
import TeamDetail from '../TeamDetail';

function player(name: string, id: number, teamId: number): Player {
  return {
    player_name: name,
    player_id: id,
    pro_team: 'LAL',
    positions: ['PG'],
    team_id: teamId,
    status: 'ONTEAM',
    stats: {
      pts: 200, reb: 50, ast: 40, stl: 10, blk: 5, fgm: 80, fga: 160, ftm: 30, fta: 40,
      fg_percentage: 0.5, ft_percentage: 0.75, three_pm: 10, minutes: 300, gp: 10,
    },
  };
}

function detail(teamId: number, teamName: string, names: string[]): TeamDetailData {
  const team = { team_id: teamId, team_name: teamName };
  const fixed = { fg_percentage: 0.5, ft_percentage: 0.75, three_pm: 1, ast: 1, reb: 1, stl: 1, blk: 1, pts: 1, gp: 10 };
  return {
    team,
    espn_url: 'https://espn.example',
    players: names.map((name, i) => player(name, teamId * 100 + i, teamId)),
    shot_chart: { team, fgm: 1, fga: 2, fg_percentage: 0.5, ftm: 1, fta: 2, ft_percentage: 0.5, gp: 10 },
    raw_averages: { team, ...fixed, stats: {} },
    ranking_stats: { team, ...fixed, total_points: 8, rank: 1, category_ranks: {}, stats: {} },
    category_ranks: { PTS: 1 },
    slot_usage: {},
  } as unknown as TeamDetailData;
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

// A player's link: his first name for screen readers, his last name on screen.
const hasName = (name: string) => (_: string, el: Element | null) => el?.tagName === 'A' && el.textContent === name;
const findPlayer = (name: string) => screen.findByText(hasName(name));

// The roster table row for a player (the name also appears outside the table).
async function rosterRow(name: string): Promise<HTMLElement> {
  let row: HTMLElement | undefined;
  await waitFor(() => {
    row = screen.getAllByText(hasName(name))
      .map(el => el.closest('tr'))
      .find((tr): tr is HTMLTableRowElement => !!tr && within(tr).queryByRole('checkbox') !== null);
    expect(row).toBeDefined();
  });
  return row!;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return (input as Request).url;
}

describe('TeamDetail', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (/\/teams\/1\b/.test(url)) return jsonResponse(detail(1, 'Alpha Squad', ['Alpha One', 'Alpha Two']));
      if (/\/teams\/2\b/.test(url)) return jsonResponse(detail(2, 'Beta Ballers', ['Beta One', 'Beta Two']));
      if (url.includes('/matchups/today')) return jsonResponse([]);
      if (url.includes('/nba/schedule')) return jsonResponse({ teams: [], calendar_days: [] });
      return jsonResponse({});
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts every player included again after moving to another team', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Link to="/team/2?mode=stats">to team 2</Link>
        <Routes>
          <Route path="/team/:teamId" element={<TeamDetail />} />
        </Routes>
      </>,
      { route: '/team/1?mode=stats' },
    );

    await user.click(await screen.findByRole('button', { name: 'Who counts' }));
    const alphaRow = await rosterRow('Alpha One');
    await user.click(within(alphaRow).getByRole('checkbox'));
    expect(within(alphaRow).getByRole('checkbox')).not.toBeChecked();

    await user.click(screen.getByText('to team 2'));
    await findPlayer('Beta One');
    await user.click(screen.getByRole('button', { name: 'Who counts' }));
    const betaRow = await rosterRow('Beta One');
    await waitFor(() => expect(within(betaRow).getByRole('checkbox')).toBeChecked());
    const betaTwoRow = await rosterRow('Beta Two');
    expect(within(betaTwoRow).getByRole('checkbox')).toBeChecked();
    expect(screen.getByText('2 players')).toBeInTheDocument();
  });
});

const line = { minutes: 45, fgm: 6, fga: 15, ftm: 2, fta: 3, three_pm: 1, reb: 7, ast: 3, stl: 1, blk: 1, pts: 15, to: 2 };
const NIGHT = {
  team_id: 1, date: '2026-11-02', scoring_period_id: 14, is_today: false, has_games: true, lock_at: '2026-11-03T00:00:00Z',
  first_date: '2026-10-20', last_date: '2026-11-05',
  players: [
    { player_id: 3, player_name: 'Kawhi Leonard', positions: ['SF', 'PF'], pro_team: 'TOR', lineup_slot: 'BE', opponent: 'LAC', status: 'dnp', stats: null, added: false, dropped: false },
    { player_id: 1, player_name: 'Jarace Walker', positions: ['SF', 'PF'], pro_team: 'IND', lineup_slot: 'PF', opponent: 'ATL', status: 'played', stats: line, usg: 24.5, added: true, dropped: false,
      game: { status: 'final', detail: 'Final/OT', start_time: null, team_score: 99, opp_score: 101, won: false }, game_id: '401910007' },
    { player_id: 2, player_name: 'Zach Edey', positions: ['C'], pro_team: 'MEM', lineup_slot: 'BE', opponent: 'NOP', status: 'played', stats: { ...line, pts: 6 }, usg: 12, added: false, dropped: false },
  ],
  moves: [
    { id: 'b', kind: 'free_agent', at: '2026-11-02T18:01:13Z', after_lock: false,
      added: [{ player_id: 1, name: 'Jarace Walker', on_roster: true }], dropped: [{ player_id: 9, name: 'Egor Demin', on_roster: false }] },
  ],
} as unknown as RosterDay;

const LIVE = { active: true, period: 16, slate_date: null, as_of: '2026-11-06T01:42:00Z', games_total: 4, games_live: 2, games_final: 1, official_updated_at: null };
const LIVE_NIGHT = {
  ...NIGHT, is_today: true, date: '2026-11-05', live: LIVE, moves: [],
  players: [
    { ...NIGHT.players[1], usg: undefined, status: 'live', added: false,
      game: { status: 'live', detail: 'Q3 4:12', start_time: '2026-11-06T00:00:00Z', team_score: 78, opp_score: 71, won: null } },
    { ...NIGHT.players[2], player_name: 'Ausar Thompson', player_id: 4, lineup_slot: 'SF', stats: { ...line, pts: 12 },
      game: { status: 'final', detail: 'Final', start_time: '2026-11-06T00:00:00Z', team_score: 112, opp_score: 104, won: true } },
    NIGHT.players[0],
  ],
} as unknown as RosterDay;

const COUNTS = () => ({ team_id: 1, nights: [{ date: '2026-11-02', play: 3, b2b: 1 }], loading: false });

const HOME_GAME = (abbreviation: string, opponent_abbreviation: string) => ({
  abbreviation, games: ['2026-11-02', '2026-11-05'].map(date => ({ date, opponent_abbreviation, is_home: true })),
});
const SCHEDULE = {
  teams: [HOME_GAME('IND', 'ATL'), HOME_GAME('MEM', 'NOP')],
  calendar_days: [{ date: '2026-11-05', slate_size: 2 }, { date: '2027-04-11', slate_size: 15 }],
};

function openNight(night: RosterDay, route: string, nights: () => unknown = COUNTS, matchups: unknown[] = [], schedule: () => unknown = () => SCHEDULE, badges: unknown[] | Promise<unknown[]> = []) {
  const pool = [player('Pool One', 901, 9), { ...player('Pool Two', 902, 9), stats: { ...player('Pool Two', 902, 9).stats, pts: 100 } }];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url.includes('/roster-day')) return jsonResponse(night);
    if (url.includes('/roster-nights')) return jsonResponse(nights());
    if (/\/teams\/1\b/.test(url)) return jsonResponse({ ...detail(1, 'Alpha Squad', ['Alpha One']), live: night.live });
    if (url.includes('/players')) return jsonResponse({ players: pool, categories: [], reverse_categories: [], total_count: 2, page: 1, limit: 1200, has_more: false });
    if (url.includes('/matchups/')) return jsonResponse(matchups);
    if (url.includes('/nba/schedule')) return jsonResponse(await schedule());
    if (url.includes('/league/summary')) return jsonResponse({ season_start: '2026-10-20' });
    if (url.includes('/injuries/badges')) return jsonResponse({ badges: await badges });
    return jsonResponse({});
  }));
  return renderWithProviders(<Routes><Route path="/team/:teamId" element={<TeamDetail />} /></Routes>, { route });
}

const names = () => screen.getAllByTestId('team-row').map(row => within(row).getByRole('rowheader').querySelector('a')!.textContent);
const rowOf = (name: string) => screen.getAllByTestId('team-row').find(row => within(row).queryByText(hasName(name)))!;

describe('TeamDetail: after a server restart', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('asks for the past nights again until their counts are all in', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let asked = 0;
    openNight(NIGHT, '/team/1?day=2026-11-02', () => {
      asked += 1;
      return asked === 1 ? { team_id: 1, nights: [], loading: true } : { team_id: 1, nights: [{ date: '2026-11-02', play: 3, b2b: 1 }], loading: false };
    });
    const night = async () => (await screen.findByTestId('night-strip')).querySelector('[aria-pressed="true"]');
    expect(await night()).not.toHaveTextContent('play');
    await vi.advanceTimersByTimeAsync(5_500);
    await waitFor(async () => expect(await night()).toHaveTextContent('3 play'));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toBe(2);
  });
});

describe('TeamDetail: a finished night', () => {
  beforeEach(async () => {
    localStorage.clear();
    openNight(NIGHT, '/team/1?day=2026-11-02');
    await findPlayer('Jarace Walker');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists the lineup, starters first, with the line, the shots and the result', () => {
    expect(names()).toEqual(['Jarace Walker', 'Kawhi Leonard', 'Zach Edey']);
    const row = rowOf('Jarace Walker');
    expect(row).toHaveTextContent('6/1540.0%');
    expect(row).toHaveTextContent('24.5');
    expect(row).toHaveTextContent('vs ATLOTL 99–101');
    expect(within(row).getByText('Added')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Box score, vs ATL' })).toHaveAttribute('href', '/box-scores?date=2026-11-02&game=401910007');
    expect(rowOf('Kawhi Leonard')).toHaveTextContent('Did not play');
    expect(screen.getAllByText('Empty')).toHaveLength(9);
  });

  it('keeps the total of the starters alone in the heading', () => {
    // Edey is on the bench: only Walker's 15.
    expect(screen.getByRole('columnheader', { name: /PTS/ })).toHaveTextContent('PTS15');
    expect(screen.getByRole('columnheader', { name: /^Starters/ })).toHaveTextContent('1 game');
  });

  it('colours the numbers until the heatmap is switched off', async () => {
    const pts = () => within(rowOf('Jarace Walker')).getByText('15').parentElement!;
    await waitFor(() => expect(pts().getAttribute('style')).toMatch(/background-color/));
    await userEvent.click(screen.getByRole('button', { name: 'Heatmap' }));
    expect(pts().getAttribute('style') ?? '').not.toMatch(/background-color/);
  });

  it('fades a punted column, without colour, and only a punted one', async () => {
    cleanup();
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0, REB: 1.5 }));
    openNight(NIGHT, '/team/1?day=2026-11-02');
    await findPlayer('Jarace Walker');
    const pts = within(rowOf('Jarace Walker')).getByText('15').closest('td')!;
    const reb = within(rowOf('Jarace Walker')).getByText('7').closest('td')!;
    await waitFor(() => expect(within(rowOf('Jarace Walker')).getByRole('button', { name: /^Jarace Walker: Z/ })).toBeInTheDocument());
    expect(pts).toHaveClass('mr-tm-punted');
    expect(pts.firstElementChild!.getAttribute('style') ?? '').not.toMatch(/background-color/);
    expect(reb).not.toHaveClass('mr-tm-punted');
    expect(screen.getByRole('columnheader', { name: /PTS.*punted/ })).toHaveClass('mr-tm-punted');
    expect(screen.queryByRole('columnheader', { name: /REB.*punted/ })).toBeNull();
  });

  it('opens the Z of every category on a click on it or on the row, not on hover', async () => {
    const z = await within(rowOf('Jarace Walker')).findByRole('button', { name: /Z .*Jarace Walker|Jarace Walker.*Z/i });
    fireEvent.mouseEnter(z);
    fireEvent.mouseOver(z);
    expect(screen.queryByTestId('z-panel')).toBeNull();
    await userEvent.click(z);
    expect(screen.getByTestId('z-panel')).toHaveTextContent('Jarace Walker');
    expect(screen.getByTestId('z-panel')).toHaveTextContent('Mon, Nov 2, against the league average');
    await userEvent.click(within(rowOf('Zach Edey')).getByText('6'));
    expect(screen.getByTestId('z-panel')).toHaveTextContent('Zach Edey');
  });

  it('can show only those who played, and sorts by a column', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Played only' }));
    expect(names()).toEqual(['Jarace Walker', 'Zach Edey']);
    const pts = screen.getByRole('columnheader', { name: /PTS/ });
    await userEvent.click(within(pts).getByRole('button'));
    expect(pts).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(within(pts).getByRole('button'));
    expect(names()).toEqual(['Zach Edey', 'Jarace Walker']);
    await userEvent.click(screen.getByRole('button', { name: 'Lineup order' }));
    expect(names()).toEqual(['Jarace Walker', 'Zach Edey']);
  });

  it('marks a player of the moves line in the table', async () => {
    const moves = screen.getByTestId('roster-day-moves');
    expect(within(moves).queryByRole('button', { name: /Egor Demin/ })).toBeNull();
    await userEvent.click(within(moves).getByRole('button', { name: /Jarace Walker/ }));
    expect(rowOf('Jarace Walker')).toHaveClass('mr-tm-lit');
    await userEvent.click(within(moves).getByRole('button', { name: /Jarace Walker/ }));
    expect(rowOf('Jarace Walker')).not.toHaveClass('mr-tm-lit');
  });
});

describe('TeamDetail: tonight, live', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('shows lines so far with the score and the clock, uncoloured while a game is on', async () => {
    openNight(LIVE_NIGHT, '/team/1');
    await findPlayer('Jarace Walker');
    const row = rowOf('Jarace Walker');
    expect(row).toHaveTextContent('78–71');
    expect(row).toHaveTextContent('Q3 4:12');
    expect(rowOf('Ausar Thompson')).toHaveTextContent('W 112–104');
    await waitFor(() => expect(within(rowOf('Ausar Thompson')).getByText('12').parentElement!.getAttribute('style')).toMatch(/background-color/));
    expect(within(row).getByText('15').parentElement!.getAttribute('style') ?? '').not.toMatch(/background-color/);
    // 15 so far + 12 final.
    expect(screen.getByRole('columnheader', { name: /PTS/ })).toHaveTextContent('27');
  });

  it('marks a player only while he is on the court, also before his first stats, and not with No spoilers', async () => {
    const [jarace, ausar] = LIVE_NIGHT.players;
    const sub = { ...jarace, player_name: 'Zach Edey', player_id: 5, lineup_slot: 'C', stats: null };
    openNight({ ...LIVE_NIGHT, players: [{ ...jarace, on_court: true }, ausar, { ...sub, on_court: true }, { ...sub, player_name: 'Paul Reed', player_id: 6, lineup_slot: 'PF' }] } as unknown as RosterDay, '/team/1');
    await findPlayer('Jarace Walker');
    const header = (name: string) => within(rowOf(name)).getByRole('rowheader');
    expect(header('Jarace Walker')).toHaveTextContent('On court');
    expect(header('Zach Edey')).toHaveTextContent('On court');
    expect(rowOf('Zach Edey')).toHaveTextContent('No stats yet');
    expect(rowOf('Paul Reed')).toHaveTextContent('Not in yet');
    expect(screen.getAllByTitle('On the court now')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'No spoilers' }));
    expect(screen.queryByTitle('On the court now')).toBeNull();
  });

  // Injury reports are for today and later, so the test is on that night. Its late games end after midnight.
  it.each([['before', '2026-11-05T22:00:00-05:00'], ['after', '2026-11-06T00:40:00-05:00']])('says Out, with no clock running, for a player who is out of a game that is on (%s midnight)', async (when, now) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    const [jarace] = LIVE_NIGHT.players;
    const sub = { ...jarace, lineup_slot: 'BE', stats: null };
    openNight({ ...LIVE_NIGHT, players: [jarace, { ...sub, player_name: 'Zach Edey', player_id: 5 }, { ...sub, player_name: 'Paul Reed', player_id: 6 }, { ...jarace, player_name: 'Ryan Rollins', player_id: 7 }] } as unknown as RosterDay,
      '/team/1', COUNTS, [], () => SCHEDULE, ['Zach Edey', 'Ryan Rollins'].map(name => ({ player: name, status: 'Out', source: 'nba' })));
    await findPlayer('Zach Edey');
    await waitFor(() => expect(within(rowOf('Zach Edey')).getByText(/ · Out$/)).toBeInTheDocument());
    const asked = vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input as RequestInfo)).filter(url => url.includes('/injuries/badges'));
    expect(asked.some(url => url.includes(`date=${LIVE_NIGHT.date}`))).toBe(when === 'after');
    const clock = jarace.game!.detail!;
    expect(rowOf('Zach Edey')).not.toHaveTextContent(clock);
    expect(rowOf('Paul Reed')).toHaveTextContent('Not in yet');
    expect(rowOf('Paul Reed')).toHaveTextContent(clock);
    // Listed out, but he plays: his numbers say so.
    expect(rowOf('Ryan Rollins')).toHaveTextContent(clock);
    await userEvent.click(screen.getByRole('button', { name: 'No spoilers' }));
    expect(rowOf('Zach Edey')).toHaveTextContent('Hidden');
  });

  it('does not say Not in yet before it knows who is out', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-05T22:00:00-05:00') });
    const [jarace] = LIVE_NIGHT.players;
    let answer!: (badges: unknown[]) => void;
    openNight({ ...LIVE_NIGHT, players: [jarace, { ...jarace, stats: null, player_name: 'Zach Edey', player_id: 5 }, { ...jarace, stats: null, player_name: 'Paul Reed', player_id: 6 }] } as unknown as RosterDay,
      '/team/1', COUNTS, [], () => SCHEDULE, new Promise(done => { answer = done }));
    await findPlayer('Zach Edey');
    const clock = jarace.game!.detail!;
    for (const name of ['Zach Edey', 'Paul Reed']) {
      expect(rowOf(name)).toHaveTextContent('78');
      expect(rowOf(name)).not.toHaveTextContent('Not in yet');
      expect(rowOf(name)).not.toHaveTextContent(clock);
    }
    answer([{ player: 'Zach Edey', status: 'Out', source: 'nba' }]);
    await waitFor(() => expect(rowOf('Paul Reed')).toHaveTextContent('Not in yet'));
    expect(rowOf('Paul Reed')).toHaveTextContent(clock);
    expect(rowOf('Zach Edey')).toHaveTextContent('Out');
    expect(rowOf('Zach Edey')).not.toHaveTextContent(clock);
  });

  it('colours Z by the rule of the whole site while games are on, with the heatmap off too', async () => {
    openNight(LIVE_NIGHT, '/team/1');
    await findPlayer('Jarace Walker');
    await userEvent.click(screen.getByRole('button', { name: 'Heatmap' }));
    const zs = [screen.getByRole('button', { name: /^Jarace Walker: Z/ }), screen.getByRole('button', { name: /^Starters: Z/ })];
    for (const z of zs) {
      const value = Number(z.textContent!.replace('−', '-'));
      expect(z).toHaveClass(value >= 0.5 ? 'mr-up' : value <= -0.5 ? 'mr-down' : 'mr-flat');
    }
    const { container } = render(<>{[0.5, 0.47, -0.44, -0.52].map(z => <ZButton key={z} z={z} label="Z" />)}</>);
    expect([...container.children].map(el => el.className.split(' ').at(-1))).toEqual(['mr-up', 'mr-flat', 'mr-flat', 'mr-down']);
  });

  it('lights up a number that an update changed, only while his game is on, and not for another night', () => {
    const row = (reb: string, live = true) => ({ live, heat: {}, cells: { reb: { text: reb }, usg_pct: { text: reb } } }) as unknown as BoardRow;
    const cell = (reb: string, live = true, night = '2026-11-05', stat: 'reb' | 'usg_pct' = 'reb') => <StatValue row={row(reb, live)} stat={stat} night={night} />;
    const { container, rerender } = render(cell('4'));
    const lit = () => container.querySelector('.mr-tm-flash')?.textContent ?? null;
    expect(lit()).toBeNull();
    rerender(cell('5'));
    expect(lit()).toBe('5');
    const first = container.querySelector('.mr-tm-flash');
    rerender(cell('6'));
    expect(lit()).toBe('6');
    expect(container.querySelector('.mr-tm-flash')).not.toBe(first); // a new light, not the end of the last one
    rerender(cell('9', true, '2026-11-04'));
    expect(lit()).toBeNull();
    rerender(cell('10', false, '2026-11-04'));
    expect(lit()).toBeNull();
    rerender(cell('20', true, '2026-11-04', 'usg_pct'));
    expect(lit()).toBeNull();
  });

  it('puts what to like in an opponent in the cell of that game, not under the player', async () => {
    const later = { ...NIGHT.players[2], status: 'scheduled', stats: null, game: { status: 'scheduled', detail: '7:00 PM ET', start_time: '2026-11-06T02:00:00Z', team_score: null, opp_score: null, won: null } };
    openNight({ ...LIVE_NIGHT, players: [...LIVE_NIGHT.players.slice(0, 2), later] } as unknown as RosterDay, '/team/1', COUNTS,
      [{ player_name: 'Zach Edey', opponent: 'NOP', game_date: '2026-11-05', is_home: true, def_ranks: { pts: 4, reb: 29, ast: 12 } }]);
    await findPlayer('Zach Edey');
    const hint = await within(rowOf('Zach Edey')).findByRole('button', { name: /^Zach Edey against NOP.*REB defense ranks 29 of 30/ });
    expect(hint.closest('td')).toHaveTextContent(/^vs NOP.*REB #29/);
    expect(within(rowOf('Zach Edey')).getByRole('rowheader')).not.toHaveTextContent('#29');
  });

  it('no spoilers hides the scores, the clock and the lines', async () => {
    openNight(LIVE_NIGHT, '/team/1');
    await findPlayer('Jarace Walker');
    await userEvent.click(screen.getByRole('button', { name: 'No spoilers' }));
    const board = screen.getByTestId('team-board');
    expect(board).toHaveTextContent('vs ATL');
    expect(board).not.toHaveTextContent('78–71');
    expect(board).not.toHaveTextContent('Q3 4:12');
    expect(board).not.toHaveTextContent('6/15');
  });
});

describe('TeamDetail: before and outside the data', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const PLAN = { ...LIVE_NIGHT, live: { ...LIVE, active: false }, players: LIVE_NIGHT.players.map(p => ({ ...p, status: 'scheduled', stats: null, game: null })) } as unknown as RosterDay;
  it('shows the days after a night to come: 7 or 14, with the NBA games of each and his total', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-05T12:00:00-05:00') });
    openNight(PLAN, '/team/1');
    await findPlayer('Jarace Walker');
    const heads = () => within(screen.getByTestId('team-board')).getAllByRole('columnheader').length;
    await waitFor(() => expect(screen.getByRole('columnheader', { name: /Nov 5/ })).toHaveTextContent('2 NBA'));
    const seven = heads();
    expect(screen.getByRole('columnheader', { name: /^Games/ })).toHaveTextContent('8 days');
    expect(within(rowOf('Jarace Walker')).getAllByRole('cell').at(-1)).toHaveTextContent(/^1$/);
    await userEvent.click(screen.getByRole('radio', { name: 'Next 14' }));
    expect(heads()).toBe(seven + 7);
    expect(screen.getByRole('columnheader', { name: /^Games/ })).toHaveTextContent('15 days');
  });

  it('has no days switch once the games of the night have started', async () => {
    openNight(LIVE_NIGHT, '/team/1');
    await findPlayer('Jarace Walker');
    expect(screen.queryByRole('radio', { name: 'Next 14' })).toBeNull();
  });

  it('a link to picked dates without the dates opens the season', async () => {
    openNight(NIGHT, '/team/1?mode=stats&period=custom');
    await findPlayer('Alpha One');
    expect(screen.getByRole('radio', { name: 'Season' })).toHaveAttribute('aria-checked', 'true');
    expect(vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input)).filter(url => url.includes('period=custom'))).toEqual([]);
  });

  it('an old link to the schedule opens the night', async () => {
    openNight(PLAN, '/team/1?mode=schedule');
    await findPlayer('Jarace Walker');
    expect(screen.getByRole('radio', { name: 'This night' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('radio', { name: 'Schedule' })).toBeNull();
  });

  it('says nobody has "No game" until the NBA schedule is in', async () => {
    let arrive: (schedule: unknown) => void = () => {};
    const schedule = new Promise(resolve => { arrive = resolve; });
    openNight(PLAN, '/team/1', COUNTS, [], () => schedule);
    await screen.findByTestId('roster-day-note');
    expect(screen.queryByText('No game')).toBeNull();
    expect(document.body).not.toHaveTextContent(/\b0 play/);
    arrive(SCHEDULE);
    await findPlayer('Jarace Walker');
    expect(rowOf('Jarace Walker')).toHaveTextContent('vs ATL');
    expect(rowOf('Kawhi Leonard')).toHaveTextContent('No game');
  });

  it.each([
    ['2027-07-15', 'Sunday, April 11'],
    ['2026-07-15', 'Tuesday, October 20'],
  ])('opens the nearest night of the season for %s', async (day, name) => {
    openNight(NIGHT, `/team/1?day=${day}`, COUNTS, [], () => SCHEDULE);
    await waitFor(() => expect(within(screen.getByTestId('night-strip')).getByText((_, el) => el?.getAttribute('aria-pressed') === 'true')).toHaveAccessibleName(new RegExp(`^${name}`)));
  });

  // The server still counts Nov 5: it has no roster of Nov 6 yet, and refuses to be asked for it.
  it.each(['', '?mode=stats&period=season', '?mode=schedule', '?day=2026-11-06', '?day=2026-11-20'])('past midnight Eastern "Today" is still last night, on /team/1%s', async (query) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-06T01:00:00-05:00') });
    openNight({ ...LIVE_NIGHT, live: { ...LIVE, slate_date: '2026-11-05' } } as unknown as RosterDay, `/team/1${query}`);
    await screen.findAllByTestId('team-row');
    const strip = within(screen.getByTestId('night-strip'));
    await waitFor(() => expect(strip.getByText('Today').closest('button')).toHaveAccessibleName(/November 5/));
    const refused = vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input)).filter(url => url.includes('roster-day?date=') && !url.endsWith('=2026-11-05'));
    expect(refused).toEqual([]);
  });

  describe('the night it opens on', () => {
    const asked = () => vi.mocked(fetch).mock.calls.map(([input]) => requestUrl(input)).filter(url => url.includes('/roster-day')).map(url => new URL(url).searchParams.get('date') ?? 'server');
    const pressed = () => screen.getByTestId('night-strip').querySelector('[aria-pressed="true"]');
    const open = (now: string, route = '/team/1', slate = '2026-11-05') => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
      openNight(PLAN, route);
      // The server has moved on to `slate` and answers for the night it is asked for.
      const answer = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation(async (input) => {
        const url = requestUrl(input as RequestInfo);
        const live = { ...LIVE, active: false, slate_date: slate };
        if (/\/teams\/[12]\?/.test(url)) return jsonResponse({ ...detail(1, 'Alpha Squad', ['Alpha One']), live });
        if (!url.includes('/roster-day')) return answer(input);
        const date = new URL(url).searchParams.get('date') ?? slate;
        return jsonResponse({ ...(date === slate ? PLAN : NIGHT), live, date, is_today: date === slate, last_date: slate });
      });
    };

    it('is last night until 16:00 in Israel, and "Today" stays the new day', async () => {
      open('2026-11-05T08:59:00-05:00');
      await findPlayer('Jarace Walker');
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Wednesday, November 4/));
      expect(asked()).toEqual(['2026-11-04']);
      const strip = within(screen.getByTestId('night-strip'));
      await userEvent.click(strip.getByText('Today').closest('button')!);
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Today, Thursday, November 5/));
      expect(asked()).toEqual(['2026-11-04', '2026-11-05']);
      await userEvent.click(strip.getByRole('button', { name: /^Wednesday, November 4/ }));
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Wednesday, November 4/));
      expect(asked()).toEqual(['2026-11-04', '2026-11-05']);
    });

    it('is the new day from 16:00', async () => {
      open('2026-11-05T09:00:00-05:00');
      await findPlayer('Jarace Walker');
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Today, Thursday, November 5/));
      expect(asked()).toEqual(['server']);
    });

    it('asks once while the server is still on last night too', async () => {
      open('2026-11-06T01:00:00-05:00');
      await findPlayer('Jarace Walker');
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Today, Thursday, November 5/));
      expect(asked()).toEqual(['2026-11-05']);
    });

    it('is not a day before the season', async () => {
      open('2026-10-20T08:00:00-04:00', '/team/1', '2026-10-20');
      await waitFor(() => expect(asked().at(-1)).toBe('server'));
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Today, Tuesday, October 20/));
    });

    it('starts over on another team; a link to a night opens it', async () => {
      open('2026-11-05T12:00:00-05:00');
      cleanup();
      renderWithProviders(
        <><Link to="/team/2">to team 2</Link><Routes><Route path="/team/:teamId" element={<TeamDetail />} /></Routes></>,
        { route: '/team/1?day=2026-11-02' },
      );
      await findPlayer('Jarace Walker');
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Monday, November 2/));
      await userEvent.click(screen.getByText('to team 2'));
      await waitFor(() => expect(pressed()).toHaveAccessibleName(/^Today, Thursday, November 5/));
    });
  });

  it('names who left after the night, as his "Dropped" mark does', async () => {
    openNight({ ...NIGHT, moves: [], players: [NIGHT.players[0], { ...NIGHT.players[1], added: false, dropped: true }] } as unknown as RosterDay, '/team/1?day=2026-11-02');
    const moves = await screen.findByTestId('roster-day-moves');
    expect(moves).toHaveTextContent('− Jarace Walkerafter this night');
    expect(moves).not.toHaveTextContent('No adds or drops');
  });

  it('an unknown team leads back to the teams', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => requestUrl(input).includes('/teams/999')
      ? new Response(JSON.stringify({ detail: 'Team with ID 999 not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
      : jsonResponse(requestUrl(input).includes('/nba/schedule') ? SCHEDULE : {})));
    renderWithProviders(<Routes><Route path="/team/:teamId" element={<TeamDetail />} /></Routes>, { route: '/team/999' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Team with ID 999 not found');
    expect(screen.getByRole('link', { name: /Back to Teams/ })).toHaveAttribute('href', '/teams');
  });
});
