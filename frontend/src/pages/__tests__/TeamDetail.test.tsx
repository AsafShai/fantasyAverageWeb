import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, RosterDay, TeamDetail as TeamDetailData } from '../../types/api';
import { renderWithProviders } from '../../test/helpers';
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

// The roster table row for a player (the name also appears outside the table).
async function rosterRow(name: string): Promise<HTMLElement> {
  let row: HTMLElement | undefined;
  await waitFor(() => {
    row = screen.getAllByText(name)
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

function openNight(night: RosterDay, route: string) {
  const pool = [player('Pool One', 901, 9), { ...player('Pool Two', 902, 9), stats: { ...player('Pool Two', 902, 9).stats, pts: 100 } }];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = requestUrl(input);
    if (url.includes('/roster-day')) return jsonResponse(night);
    if (url.includes('/roster-nights')) return jsonResponse({ team_id: 1, nights: [{ date: '2026-11-02', play: 3, b2b: 1 }] });
    if (/\/teams\/1\b/.test(url)) return jsonResponse(detail(1, 'Alpha Squad', ['Alpha One']));
    if (url.includes('/players')) return jsonResponse({ players: pool, categories: [], reverse_categories: [], total_count: 2, page: 1, limit: 1200, has_more: false });
    if (url.includes('/matchups/')) return jsonResponse([]);
    if (url.includes('/nba/schedule')) return jsonResponse({ teams: [], calendar_days: [] });
    return jsonResponse({});
  }));
  return renderWithProviders(<Routes><Route path="/team/:teamId" element={<TeamDetail />} /></Routes>, { route });
}

const names = () => screen.getAllByTestId('team-row').map(row => within(row).getByRole('rowheader').querySelector('a')!.textContent);
const rowOf = (name: string) => screen.getAllByTestId('team-row').find(row => within(row).queryByText(name))!;

describe('TeamDetail: a finished night', () => {
  beforeEach(async () => {
    localStorage.clear();
    openNight(NIGHT, '/team/1?day=2026-11-02');
    await screen.findByText('Jarace Walker', { selector: 'a' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists the lineup, starters first, with the line, the shots and the result', () => {
    expect(names()).toEqual(['Jarace Walker', 'Kawhi Leonard', 'Zach Edey']);
    const row = rowOf('Jarace Walker');
    expect(row).toHaveTextContent('6/1540.0%');
    expect(row).toHaveTextContent('24.5');
    expect(row).toHaveTextContent('L 99–101 OT');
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
    await screen.findByText('Jarace Walker', { selector: 'a' });
    const row = rowOf('Jarace Walker');
    expect(row).toHaveTextContent('78–71');
    expect(row).toHaveTextContent('Q3 4:12');
    expect(rowOf('Ausar Thompson')).toHaveTextContent('W 112–104');
    await waitFor(() => expect(within(rowOf('Ausar Thompson')).getByText('12').parentElement!.getAttribute('style')).toMatch(/background-color/));
    expect(within(row).getByText('15').parentElement!.getAttribute('style') ?? '').not.toMatch(/background-color/);
    // 15 so far + 12 final.
    expect(screen.getByRole('columnheader', { name: /PTS/ })).toHaveTextContent('27');
  });

  it('no spoilers hides the scores, the clock and the lines', async () => {
    openNight(LIVE_NIGHT, '/team/1');
    await screen.findByText('Jarace Walker', { selector: 'a' });
    await userEvent.click(screen.getByRole('button', { name: 'No spoilers' }));
    const board = screen.getByTestId('team-board');
    expect(board).toHaveTextContent('vs ATL');
    expect(board).not.toHaveTextContent('78–71');
    expect(board).not.toHaveTextContent('Q3 4:12');
    expect(board).not.toHaveTextContent('6/15');
  });
});
