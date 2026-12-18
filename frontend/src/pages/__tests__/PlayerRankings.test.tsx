import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '../../types/api';
import { MyTeamProvider } from '../../context/MyTeamContext';
import { renderWithProviders } from '../../test/helpers';
import PlayerRankings from '../PlayerRankings';

function player(name: string, minutes: number, gp: number, pts: number, proTeam = 'LAL', positions: string[] = ['PG']): Player {
  return {
    player_name: name,
    pro_team: proTeam,
    positions,
    stats: {
      pts, reb: 5 * gp, ast: 5 * gp, stl: gp, blk: gp, three_pm: 2 * gp,
      fg_percentage: 0.47, ft_percentage: 0.85,
      fgm: 8 * gp, fga: 17 * gp, ftm: 4 * gp, fta: 5 * gp,
      minutes, gp,
    },
    team_id: 0,
    status: 'FREEAGENT',
  };
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return (input as Request).url;
}

describe('PlayerRankings page', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('/players/')) {
          return jsonResponse({
            players: [player('Alpha Guard', 700, 20, 600), player('Beta Wing', 300, 10, 150, 'BOS')],
            total_count: 2, page: 1, limit: 1200, has_more: false,
          });
        }
        if (url.includes('/teams/')) return jsonResponse([]);
        if (url.includes('/league/activity/latest')) return jsonResponse({ teams: [], moves: [] });
        return new Response('not found', { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows minutes per game, or total minutes, following the display mode', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());

    expect(screen.getByRole('columnheader', { name: 'MPG' })).toBeInTheDocument();
    expect(within(screen.getByText('Alpha Guard').closest('tr')!).getByText('35.0')).toBeInTheDocument();

    const displayGroup = screen.getByText('Display mode').parentElement!;
    await user.click(within(displayGroup).getByRole('button', { name: 'Totals' }));

    expect(screen.getByRole('columnheader', { name: 'MIN' })).toBeInTheDocument();
    expect(within(screen.getByText('Alpha Guard').closest('tr')!).getByText('700')).toBeInTheDocument();
  });

  it('has no minutes z-score column, so minutes are not part of the ranking', async () => {
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent ?? '');
    expect(headers.some(h => /^(MIN|MPG)_z/.test(h))).toBe(false);
  });

  it('sorts by the minutes column', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());

    const table = screen.getByRole('table');
    await user.click(within(table).getByRole('button', { name: 'MPG' }));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Alpha Guard');
    await user.click(within(table).getByRole('button', { name: /MPG/ }));
    const ascRows = within(table).getAllByRole('row').slice(1);
    expect(ascRows[0]).toHaveTextContent('Beta Wing');
  });

  it('filters by a name search, keeping each match\'s overall rank', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Beta Wing')).toBeInTheDocument());

    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'beta');

    await waitFor(() => expect(screen.queryByText('Alpha Guard')).not.toBeInTheDocument());
    const row = screen.getByText('Beta Wing').closest('tr')!;
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('2');
    expect(screen.getByText(/1 player found/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());
  });

  it('shows an empty state with a clear button when nothing matches', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());

    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'zzz');
    await waitFor(() => expect(screen.getByText(/No players match “zzz”/)).toBeInTheDocument());
    await user.click(screen.getByText('Clear search', { selector: 'button' }));
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());
  });

  it('keeps a locked player in search results without changing the table sort or counting it as a match', async () => {
    localStorage.setItem('fw:playerRankings.locksEnabled', 'true');
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    const lock = await screen.findByRole('button', { name: 'Lock Beta Wing', pressed: false });
    await user.click(lock);
    expect(lock).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'alpha');
    await screen.findByText(/1 player found.*1 locked also shown/);
    const table = within(screen.getByRole('table'));
    const rows = () => table.getAllByRole('row').slice(1);
    expect(rows()[0]).toHaveTextContent('Alpha Guard');
    expect(rows()[1]).toHaveTextContent('Beta Wing');
    expect(within(rows()[1]).getByRole('button', { name: 'Lock Beta Wing', pressed: true })).toBeVisible();
    expect(within(rows()[1]).queryByText('Outside filters')).not.toBeInTheDocument();

    await user.click(table.getByRole('button', { name: 'MPG' }));
    await user.click(table.getByRole('button', { name: /MPG/ }));
    expect(rows()[0]).toHaveTextContent('Beta Wing');
    expect(rows()[1]).toHaveTextContent('Alpha Guard');
    await user.click(lock);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Alpha Guard');
  });

  it('leaves a locked player unranked below minimums and keeps the lock after reset and remount', async () => {
    localStorage.setItem('fw:playerRankings.locksEnabled', 'true');
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<PlayerRankings />);
    await user.click(await screen.findByRole('button', { name: 'Lock Beta Wing' }));
    const minimum = screen.getByRole('spinbutton', { name: 'Min GP' });
    await user.clear(minimum);
    await user.type(minimum, '15');
    const cells = () => within(screen.getByText('Beta Wing').closest('tr')!).getAllByRole('cell');
    expect(cells()[0]).toHaveTextContent('—');
    expect(cells()[1]).toHaveTextContent('0.00'); // measured against the remaining ranked player
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(cells()[0]).toHaveTextContent('2');
    unmount();

    renderWithProviders(<PlayerRankings />);
    expect(await screen.findByRole('button', { name: 'Lock Beta Wing', pressed: true })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Locked only' }));
    expect(screen.queryByText('Alpha Guard')).not.toBeInTheDocument();
    expect(screen.getByText('Beta Wing')).toBeVisible();
  });

  it('keeps the identity but not stale numbers when a locked player is missing in another period', async () => {
    localStorage.setItem('fw:playerRankings.locksEnabled', 'true');
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(requestUrl(input));
      if (url.pathname.includes('/players/')) {
        const players = [{ ...player('Alpha Guard', 700, 20, 600), player_id: 11 }];
        if (url.searchParams.get('time_period') === 'season') {
          players.push({ ...player('Beta Wing', 300, 10, 150), player_id: 12 });
        }
        return jsonResponse({ players, total_count: players.length, page: 1, limit: 1200, has_more: false });
      }
      return jsonResponse([]);
    }));
    renderWithProviders(<PlayerRankings />);
    await user.click(await screen.findByRole('button', { name: 'Lock Beta Wing' }));
    const table = within(screen.getByRole('table'));
    await user.click(table.getByRole('button', { name: 'MPG' }));
    await user.click(table.getByRole('button', { name: /MPG/ }));
    await user.click(screen.getByRole('button', { name: 'Last 7 Days' }));
    const missing = await screen.findByText('No period stats');
    const missingRow = within(missing.closest('tr')!);
    expect(missingRow.getByRole('link', { name: 'Beta Wing' })).toHaveAttribute('href', '/player/12');
    expect(missingRow.getAllByRole('cell')[0]).toHaveTextContent('—');
    expect(missingRow.getAllByRole('cell')[1]).toHaveTextContent('—');
    expect(missingRow.queryByText('30.0')).not.toBeInTheDocument();
    await waitFor(() => expect(table.getByText('Alpha Guard')).toBeInTheDocument());
    expect(table.getAllByRole('row').at(-1)).toHaveTextContent('Beta Wing');
    await user.click(screen.getByRole('button', { name: 'Full Season' }));
    await waitFor(() => expect(table.getAllByRole('row')[1]).toHaveTextContent('Beta Wing'));
    expect(table.queryByText('No period stats')).not.toBeInTheDocument();
  });

  it('keeps every selected position, and drops a position when it is toggled off', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('/players/')) {
          return jsonResponse({
            players: [
              player('Alpha Guard', 700, 20, 600, 'LAL', ['PG']),
              player('Beta Wing', 300, 10, 150, 'BOS', ['C']),
            ],
            total_count: 2, page: 1, limit: 1200, has_more: false,
          });
        }
        if (url.includes('/teams/')) return jsonResponse([]);
        if (url.includes('/league/activity/latest')) return jsonResponse({ teams: [], moves: [] });
        return new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Beta Wing')).toBeInTheDocument());

    const pg = screen.getByRole('button', { name: /^PG$/ });
    const center = screen.getByRole('button', { name: /^C$/ });
    await user.click(pg);
    await user.click(center);
    expect(pg).toHaveAttribute('aria-pressed', 'true');
    expect(center).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Alpha Guard')).toBeInTheDocument();
    expect(screen.getByText('Beta Wing')).toBeInTheDocument();

    await user.click(pg);
    await waitFor(() => expect(screen.queryByText('Alpha Guard')).not.toBeInTheDocument());
    expect(screen.getByText('Beta Wing')).toBeInTheDocument();
  });

  it('filters by position without changing overall rank', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('/players/')) {
          return jsonResponse({
            players: [
              player('Alpha Guard', 700, 20, 600, 'LAL', ['PG']),
              player('Beta Wing', 300, 10, 150, 'BOS', ['C']),
            ],
            total_count: 2, page: 1, limit: 1200, has_more: false,
          });
        }
        if (url.includes('/teams/')) return jsonResponse([]);
        if (url.includes('/league/activity/latest')) return jsonResponse({ teams: [], moves: [] });
        return new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Beta Wing')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /^C$/ }));
    await waitFor(() => expect(screen.queryByText('Alpha Guard')).not.toBeInTheDocument());
    const row = screen.getByText('Beta Wing').closest('tr')!;
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('2');
  });

  it('highlights players on my team with the same row style as the phone table', async () => {
    localStorage.setItem('fw:myTeam.id', '7');
    const mine = player('Alpha Guard', 700, 20, 600);
    mine.team_id = 7;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = requestUrl(input);
        if (url.includes('/players/')) {
          return jsonResponse({
            players: [mine, player('Beta Wing', 300, 10, 150, 'BOS')],
            total_count: 2, page: 1, limit: 1200, has_more: false,
          });
        }
        if (url.includes('/teams/')) return jsonResponse([{ team_id: 7, team_name: 'Mine' }]);
        if (url.includes('/league/activity/latest')) return jsonResponse({ teams: [], moves: [] });
        return new Response('not found', { status: 404 });
      }),
    );
    renderWithProviders(<MyTeamProvider><PlayerRankings /></MyTeamProvider>);
    await waitFor(() => expect(screen.getByText('Alpha Guard')).toBeInTheDocument());

    expect(screen.getByText('Alpha Guard').closest('tr')).toHaveClass('mr-me');
    expect(screen.getByText('Beta Wing').closest('tr')).not.toHaveClass('mr-me');
  });

  it('filters to the NBA teams you search for, and keeps overall rank', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlayerRankings />);
    await waitFor(() => expect(screen.getByText('Beta Wing')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'All teams' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search NBA teams' }), 'celtics');
    await user.click(screen.getByRole('option', { name: /Boston Celtics/ }));

    await waitFor(() => expect(screen.queryByText('Alpha Guard')).not.toBeInTheDocument());
    const row = screen.getByText('Beta Wing').closest('tr')!;
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('2');
    expect(screen.getByRole('button', { name: /BOS · Boston Celtics/ })).toBeInTheDocument();
  });
});
