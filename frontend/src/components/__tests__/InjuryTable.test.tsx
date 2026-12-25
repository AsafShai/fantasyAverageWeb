import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InjuryRecord } from '../../types/injury';
import { injuryRecordKey } from '../../utils/injuryBadges';
import { renderWithProviders } from '../../test/helpers';
import InjuryTable from '../injuries/InjuryTable';

function rec(partial: Partial<InjuryRecord> = {}): InjuryRecord {
  return {
    game_date: null,
    game: 'DAL@BOS',
    team: 'DAL',
    player: 'Star Player',
    status: 'Out',
    injury: 'ankle',
    last_update: '2025-01-15T10:00:00Z',
    game_time_utc: '2025-01-16T01:00:00Z',
    ...partial,
  };
}

describe('InjuryTable', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })));
  });

  it('renders rows with player and team', () => {
    renderWithProviders(<InjuryTable records={[rec({ player: 'Kyrie' })]} totalCount={1} />);
    expect(screen.getAllByText('Kyrie').length).toBeGreaterThan(0);
    expect(screen.getAllByText('DAL').length).toBeGreaterThan(0);
  });

  it.each([['table', false, 'TR'], ['phone cards', true, 'DIV']])(
    'draws only the %s at that width, with updated report entries highlighted',
    (_, belowSm, tag) => {
      const { matchMedia } = window;
      vi.stubGlobal('matchMedia', (query: string) => ({ ...matchMedia(query), matches: belowSm }));
      const newEntry = rec({ player: 'New Player' });
      const { container } = renderWithProviders(<InjuryTable
        records={[rec(), newEntry]}
        totalCount={2}
        recentlyUpdated={new Map([[injuryRecordKey(newEntry), 30_000]])}
      />);
      expect(screen.getAllByText('New Player')).toHaveLength(1);
      expect(screen.queryAllByRole('table')).toHaveLength(belowSm ? 0 : 1);
      const highlighted = container.querySelectorAll('[data-recently-updated]');
      expect(Array.from(highlighted, row => row.tagName)).toEqual([tag]);
      expect(highlighted[0]).toHaveTextContent('New Player');
      vi.unstubAllGlobals();
    },
  );

  it('keeps the rows as they are when the page redraws with the same data', () => {
    const records = [rec()];
    const playerIdFor = vi.fn(() => undefined);
    const table = () => <InjuryTable records={records} totalCount={1} playerIdFor={playerIdFor} />;
    const { rerender } = renderWithProviders(table());
    const calls = playerIdFor.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    rerender(table());
    expect(playerIdFor).toHaveBeenCalledTimes(calls);
  });

  it('uses initials if a matched player photo fails to load', () => {
    renderWithProviders(<InjuryTable
      records={[rec({ player: 'Kyrie Irving' })]}
      totalCount={1}
      playerIdFor={() => 6442}
    />);
    const playerCell = screen.getByRole('rowheader', { name: 'Kyrie Irving' });
    const photo = playerCell.querySelector('img')!;
    expect(photo).toHaveAttribute('src', expect.stringContaining('/6442.png'));
    fireEvent.error(photo);
    expect(playerCell.querySelector('img')).toBeNull();
    expect(within(playerCell).getByText('KI')).toBeInTheDocument();
  });

  it('sorts by team when header clicked and toggles direction', async () => {
    const user = userEvent.setup();
    const rows = [
      rec({ team: 'ZZZ', player: 'Zed', last_update: '2025-01-10T10:00:00Z' }),
      rec({ team: 'AAA', player: 'Abe', last_update: '2025-01-11T10:00:00Z' }),
    ];
    renderWithProviders(<InjuryTable records={rows} totalCount={2} />);
    const table = screen.getAllByRole('table')[0]!;
    const teamHeader = within(table).getByRole('columnheader', { name: /team/i });
    await user.click(teamHeader);
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(within(bodyRows[0]).getByText('AAA')).toBeInTheDocument();
    await user.click(teamHeader);
    const bodyRows2 = within(screen.getAllByRole('table')[0]!).getAllByRole('row').slice(1);
    expect(within(bodyRows2[0]).getByText('ZZZ')).toBeInTheDocument();
  });

  it('filters empty records with totalCount > 0 shows filter message', () => {
    renderWithProviders(<InjuryTable records={[]} totalCount={3} />);
    expect(screen.getByText(/no results match your filters/i)).toBeInTheDocument();
  });

  it('totalCount 0 shows no data message', () => {
    renderWithProviders(<InjuryTable records={[]} totalCount={0} />);
    expect(screen.getByText(/no injury data available/i)).toBeInTheDocument();
  });

  it('Out status uses red badge classes', () => {
    const { container } = renderWithProviders(<InjuryTable records={[rec({ status: 'Out' })]} totalCount={1} />);
    const badge = container.querySelector('.bg-chip-red');
    expect(badge).toBeTruthy();
    expect(badge).toHaveTextContent('Out');
  });

  it('links a team to its depth chart on the NBA Teams page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([
        { team_id: '2', abbreviation: 'BOS', team_name: 'Boston Celtics' },
      ]), { headers: { 'Content-Type': 'application/json' } })),
    );
    renderWithProviders(
      <InjuryTable records={[rec({ team: 'Boston Celtics', player: 'Jayson Tatum' })]} totalCount={1} />,
    );
    const links = await screen.findAllByRole('link', { name: 'Boston Celtics roster' });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/nba-teams?team=2');
      expect(link).toHaveTextContent('Roster');
    }
  });

  it('links a team whose report name lost a space (Philadelphia76ers)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([
        { team_id: '20', abbreviation: 'PHL', team_name: 'Philadelphia 76ers' },
      ]), { headers: { 'Content-Type': 'application/json' } })),
    );
    renderWithProviders(
      <InjuryTable records={[rec({ team: 'Philadelphia76ers', player: 'Joel Embiid' })]} totalCount={1} />,
    );
    const links = await screen.findAllByRole('link', { name: 'Philadelphia76ers roster' });
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/nba-teams?team=20');
    }
  });
});
