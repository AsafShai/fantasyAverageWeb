import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TeamDepthChart } from '../../types/api';
import { renderWithProviders } from '../../test/helpers';
import NbaTeams from '../NbaTeams';

const nbaTeams = [{ team_id: '13', abbreviation: 'LAL', team_name: 'Lakers' }];

const depthChart: TeamDepthChart = {
  team_id: '13',
  team_name: 'Lakers',
  team_abbreviation: 'LAL',
  team_logo: '',
  record: '10-5',
  positions: [
    {
      abbreviation: 'PG',
      display_name: 'Point Guard',
      players: [
        { injury: null, id: '1', display_name: 'Healthy', short_name: 'H' },
        {
          id: '2',
          display_name: 'Hurt',
          short_name: 'Hu',
          injury: { source: 'report', status: 'Out' },
        },
        { injury: null, id: '3', display_name: 'Dup', short_name: 'D' },
      ],
    },
    {
      abbreviation: 'SG',
      display_name: 'Shooting Guard',
      players: [
        { injury: null, id: '3', display_name: 'Dup', short_name: 'D' },
        { injury: null, id: '4', display_name: 'Two', short_name: 'T' },
      ],
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return (input as Request).url;
}

const b2bRestFixture = {
  team_id: 13,
  season: '2026-27',
  team_b2b_count: 5,
  next_b2b_in_days: 3,
  players: [
    {
      player_id: '1',
      player_name: 'Healthy',
      sat_once: 2,
      participated: 3,
      injury_status: 'Questionable',
      detail: 'Missed last B2B',
      b2b_pattern: [true, true, false],
      b2b_team_indices: [1, 2, 3],
      b2b_sets: [
        {
          split: true,
          b2b_index: 1,
          legs: [
            {
              date: '2026-10-20',
              opponent_abbreviation: 'BOS',
              won: true,
              player_played: true,
              player_minutes: 22,
            },
            {
              date: '2026-10-21',
              opponent_abbreviation: 'POR',
              won: false,
              player_played: false,
              player_minutes: null,
            },
          ],
        },
        { split: true, b2b_index: 2, legs: [] },
        { split: false, b2b_index: 3, legs: [] },
      ],
    },
  ],
};

function routeNbaFetch(url: string, depth = depthChart, teams = nbaTeams): Response | null {
  if (url.includes('b2b-rest')) return jsonResponse(b2bRestFixture);
  if (url.includes('depthchart')) return jsonResponse(depth);
  if (url.includes('/nba-teams/') && url.includes('results')) return jsonResponse([]);
  if (url.includes('/nba/schedule')) {
    return jsonResponse({
      season: '2026-27',
      high_volume_threshold: 10,
      calendar_days: [],
      teams: [
        {
          team_id: 13,
          abbreviation: 'LAL',
          team_name: 'Lakers',
          games: [],
          monthly_games: {},
          total_games: 0,
          b2b_count: 0,
          high_volume_games: 0,
          avg_rest_days: null,
        },
      ],
      published_games_min: 0,
      published_games_max: 0,
    });
  }
  if (url.includes('/nba-teams') && !url.match(/\/nba-teams\/\d+\//)) return jsonResponse(teams);
  return null;
}

async function pickTeam(user: ReturnType<typeof userEvent.setup>, name: RegExp) {
  await user.click(await screen.findByRole('button', { name: /^NBA team:/ }));
  await user.click(screen.getByRole('option', { name }));
}

function depthChartTable() {
  const section = screen.getByRole('heading', { name: 'Depth chart' }).closest('section')!;
  return within(section).getByRole('table');
}

describe('NbaTeams page', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        const routed = routeNbaFetch(url);
        return routed ?? new Response('not found', { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows team dropdown and select prompt until team chosen', async () => {
    renderWithProviders(<NbaTeams />);
    await waitFor(() => expect(screen.queryByText(/loading\.\.\./i)).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^NBA team:/ })).toHaveAccessibleName('NBA team: none selected');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('lists teams with their logos and picks one from the keyboard', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        const extra = [...nbaTeams, { team_id: '20', abbreviation: 'PHL', team_name: '76ers' }];
        const routed = routeNbaFetch(url, depthChart, extra);
        return routed ?? new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<NbaTeams />);
    const button = await screen.findByRole('button', { name: /^NBA team:/ });
    await user.click(button);
    const list = screen.getByRole('listbox', { name: 'NBA teams' });
    const options = within(list).getAllByRole('option');
    expect(options.map(o => o.textContent)).toEqual(['76ersPHL', 'LakersLAL']);
    expect(options[0].querySelector('img')).toHaveAttribute('src', expect.stringContaining('/teamlogos/nba/500/phi.png'));
    expect(options[1].querySelector('img')).toHaveAttribute('src', expect.stringContaining('/teamlogos/nba/500/lal.png'));
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(button).toHaveAccessibleName('NBA team: Lakers');
    expect(button).toHaveFocus();
    expect(button.querySelector('img')).toHaveAttribute('src', expect.stringContaining('lal.png'));
    await waitFor(() => expect(depthChartTable()).toBeInTheDocument());
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('selecting team renders depth chart and player names', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() => expect(depthChartTable()).toBeInTheDocument());
    expect(within(depthChartTable()).getByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('Point Guard')).toBeInTheDocument();
  });

  it('shows B2B rest patterns for the selected team', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() =>
      expect(
        screen.getByLabelText('2 of 3 back-to-backs with a split night. Missed last B2B'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText('5', { selector: '.b2b-rest-head-stat-value' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'B2B rest' })).toBeInTheDocument();
  });

  it('shows injury and detail beside a player in B2B rest', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() =>
      expect(screen.getByLabelText('Players with back-to-back split patterns')).toBeInTheDocument(),
    );
    const list = screen.getByLabelText('Players with back-to-back split patterns');
    const row = within(list)
      .getByLabelText('2 of 3 back-to-backs with a split night. Missed last B2B')
      .closest('li');
    expect(row).not.toBeNull();
    expect(within(row!).getByText('Questionable')).toBeInTheDocument();
    expect(within(row!).getByText('Healthy')).toBeInTheDocument();
    expect(within(row!).getByText('B2B #1')).toBeInTheDocument();
    expect(within(row!).getByText('B2B #3')).toBeInTheDocument();
    expect(
      within(row!).getAllByRole('button', { name: /B2B #\d+: rested one game in this back-to-back/i }),
    ).toHaveLength(2);
  });

  it('shows B2B leg details when a segment is clicked', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() =>
      expect(
        screen.getByLabelText('2 of 3 back-to-backs with a split night. Missed last B2B'),
      ).toBeInTheDocument(),
    );
    const seg = screen.getAllByRole('button', { name: /B2B #1: rested one game in this back-to-back/i })[0];
    await user.click(seg);
    const tip = await screen.findByRole('tooltip');
    expect(within(tip).getByText(/vs BOS/)).toBeInTheDocument();
    expect(within(tip).getByText(/vs POR/)).toBeInTheDocument();
  });

  it('marks a free agent and leaves a rostered player unmarked', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('/players/')) {
          return jsonResponse({
            players: [
              { player_id: 1, status: 'FREEAGENT', player_name: 'Healthy', team_id: 0 },
              { player_id: 2, status: 'ONTEAM', player_name: 'Hurt', team_id: 3 },
              { player_id: 4, status: 'WAIVERS', player_name: 'Two', team_id: 0 },
            ],
          });
        }
        const routed = routeNbaFetch(url);
        return routed ?? new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    const table = await waitFor(() => depthChartTable());
    const healthy = within(table).getByText('Healthy').closest('div')!;
    const hurt = within(table).getByText('Hurt').closest('div')!;
    const two = within(table).getByText('Two').closest('div')!;
    expect(within(healthy).getByText('FA')).toBeInTheDocument();
    expect(within(healthy).getByTitle('Free agent')).toBeInTheDocument();
    expect(within(hurt).queryByText('FA')).not.toBeInTheDocument();
    expect(within(two).queryByText('FA')).not.toBeInTheDocument();
  });

  it('excluding Out status removes Out players', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() => expect(screen.getByText('Hurt')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^out$/i }));
    expect(screen.queryByText('Hurt')).not.toBeInTheDocument();
    expect(within(depthChartTable()).getByText('Healthy')).toBeInTheDocument();
  });

  it('remove duplicates keeps dup only in higher priority position', async () => {
    const user = userEvent.setup();
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() => expect(depthChartTable()).toBeInTheDocument());
    await user.click(screen.getByRole('switch', { name: /hide duplicates/i }));
    const table = depthChartTable();
    const rows = within(table).getAllByRole('row').slice(1);
    const pgRow = rows.find((r) => within(r).queryByText('Point Guard'));
    const sgRow = rows.find((r) => within(r).queryByText('Shooting Guard'));
    expect(pgRow && within(pgRow).queryByText('Dup')).toBeFalsy();
    expect(sgRow && within(sgRow).getByText('Dup')).toBeTruthy();
  });

  it('switching team resets filters via remount', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('depthchart')) {
          const id = url.match(/nba-teams\/(\d+)/)?.[1];
          return jsonResponse({ ...depthChart, team_id: id ?? '13', team_name: id === '14' ? 'Celtics' : 'Lakers' });
        }
        const teamsList = [...nbaTeams, { team_id: '14', abbreviation: 'BOS', team_name: 'Celtics' }];
        const routed = routeNbaFetch(url, depthChart, teamsList);
        return routed ?? new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<NbaTeams />);
    await pickTeam(user, /lakers/i);
    await waitFor(() => expect(screen.getByText('Hurt')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^out$/i }));
    expect(screen.queryByText('Hurt')).not.toBeInTheDocument();
    await pickTeam(user, /celtics/i);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: /celtics/i })).toBeInTheDocument(),
    );
    const inj = screen.queryByRole('button', { name: /^out$/i });
    expect(inj).toHaveAttribute('aria-pressed', 'false');
  });

  it('follows in-app navigation to another team via ?team= (global search)', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('depthchart')) {
          const id = url.match(/nba-teams\/(\d+)/)?.[1];
          return jsonResponse({ ...depthChart, team_id: id ?? '13', team_name: id === '14' ? 'Celtics' : 'Lakers' });
        }
        const teamsList = [...nbaTeams, { team_id: '14', abbreviation: 'BOS', team_name: 'Celtics' }];
        const routed = routeNbaFetch(url, depthChart, teamsList);
        return routed ?? new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(
      <>
        <Link to="/nba-teams?team=14">go celtics</Link>
        <NbaTeams />
      </>,
      { route: '/nba-teams?team=13' },
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^NBA team: Lakers/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByText('go celtics'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^NBA team: Celtics/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /^NBA team:/ })).toHaveAccessibleName('NBA team: Celtics');
  });

  it('loading teams shows spinner', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    renderWithProviders(<NbaTeams />);
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('teams error shows message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ detail: 'x' }, 500)),
    );
    renderWithProviders(<NbaTeams />);
    await waitFor(() => expect(screen.getByText(/failed to load teams/i)).toBeInTheDocument());
  });
});