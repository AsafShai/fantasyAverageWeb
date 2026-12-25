import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/helpers'
import { buildDraftBoard, type ScoredPick, type TeamDiff } from '../../../utils/draftReport'
import type { FaReportRow } from '../../../utils/faReport'
import DraftReportView from '../../../components/draft/DraftReportView'
import FaReportView from '../../../components/draft/FaReportView'

vi.mock('../../flag', () => ({ useMobileRedesign: () => true }))

const pick = (p: Partial<ScoredPick> & Pick<ScoredPick, 'pick' | 'round' | 'team_id' | 'team_name' | 'player_name'>): ScoredPick => ({
  player_id: null,
  gp: 12, mpg: 31.2, totalZ: 4.1, valueRank: 3, diff: 0, badge: 'Fair', ...p,
})

const PICKS = [
  pick({ pick: 1, round: 1, team_id: 1, team_name: 'Oriel', player_name: 'Nikola Jokic', player_id: 3112335, valueRank: 3, diff: -2, gp: 7 }),
  pick({ pick: 2, round: 1, team_id: 2, team_name: 'Roy', player_name: 'Victor Wembanyama', valueRank: 2, diff: 0, gp: 8 }),
  pick({ pick: 3, round: 2, team_id: 2, team_name: 'Roy', player_name: 'Kon Knueppel', valueRank: null, diff: null, gp: 1, badge: 'INJ' }),
  pick({ pick: 4, round: 2, team_id: 1, team_name: 'Oriel', player_name: 'Amen Thompson', valueRank: 119, diff: -115, gp: 9, badge: 'Bust' }),
]

const DIFFS: TeamDiff[] = [
  { team_id: 2, team_name: 'Roy', avgDiff: 0, totalDiff: 0, n: 1, total: 2, unranked: [{ player_name: 'Kon Knueppel', badge: 'INJ', gp: 1, pick: 3 }] },
  { team_id: 1, team_name: 'Oriel', avgDiff: -58.5, totalDiff: -117, n: 2, total: 2, unranked: [] },
]

function renderDraft(over: Partial<Parameters<typeof DraftReportView>[0]> = {}) {
  const props = {
    calcMode: 'per_game' as const,
    onCalcModeChange: vi.fn(),
    showHeat: false,
    board: buildDraftBoard(PICKS),
    totalPicks: PICKS.length,
    showInsights: true,
    teamDiffs: DIFFS,
    teamDiffTopN: null,
    onTeamDiffTopNChange: vi.fn(),
    steals: [],
    busts: [PICKS[3]],
    picks: PICKS,
    sortCol: 'pick' as const,
    sortAsc: true,
    onSort: vi.fn(),
    teamFilter: null,
    onTeamFilterChange: vi.fn(),
    ...over,
  }
  renderWithProviders(<DraftReportView {...props} />)
  return props
}

describe('Draft Report on mobile', () => {
  it('shows every section of the desktop page', () => {
    renderDraft()
    expect(screen.getByRole('heading', { level: 1, name: 'Draft Report Card' })).toBeInTheDocument()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings).toEqual(['Draft Board', 'Team Draft Value', 'Biggest Fallers', 'All Picks'])
    expect(screen.getByText(/Value heat appears after the first 2 months/)).toBeInTheDocument()
  })

  it('keeps teams as columns and rounds as rows, with linked headshots and pick value', () => {
    renderDraft()
    const board = screen.getByRole('table', { name: 'Draft board' })
    expect(within(board).getAllByRole('columnheader').map(h => h.textContent)).toEqual(['Round', 'Oriel', 'Roy'])
    expect(within(board).getAllByRole('rowheader').map(h => h.textContent)).toEqual(['1', '2'])
    expect(within(board).getByRole('cell', { name: /Nikola Jokic/ })).toHaveTextContent('#1 → #3')
    expect(within(board).getByText('7 GP')).toBeInTheDocument()
    expect(within(board).getByRole('cell', { name: /Kon Knueppel/ })).toHaveTextContent('#3 → INJ')
    expect(within(board).getByText('1 GP')).toBeInTheDocument()
    const link = within(board).getByRole('link', { name: 'Nikola Jokic' })
    expect(link).toHaveAttribute('href', '/?player=3112335')
    expect(link.querySelector('img')).toHaveAttribute('src', expect.stringContaining('/3112335.png'))
  })

  it('team rows with unranked picks expand on tap', async () => {
    renderDraft()
    const table = screen.getByRole('table', { name: 'Team draft value' })
    const button = within(table).getByRole('button', { name: /Roy/ })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(within(table).getByText('#3 · 1 GP')).toBeInTheDocument()
  })

  it('All Picks keeps every column, sorts and filters by team', async () => {
    const props = renderDraft()
    const table = screen.getByRole('table', { name: 'All picks' })
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['Player', 'Pick↑', 'Rd', 'Team', 'GP', 'MPG', 'zTotal', 'Value↕', 'Diff↕', 'Verdict'])
    await userEvent.click(within(table).getByRole('button', { name: 'Diff' }))
    expect(props.onSort).toHaveBeenCalledWith('diff')
    await userEvent.click(screen.getByRole('button', { name: 'Team: All teams' }))
    await userEvent.click(screen.getByRole('option', { name: 'Roy' }))
    expect(props.onTeamFilterChange).toHaveBeenCalledWith(2)
  })

  it('Totals / Per Game switch', async () => {
    const props = renderDraft()
    await userEvent.click(screen.getByRole('radio', { name: 'Totals' }))
    expect(props.onCalcModeChange).toHaveBeenCalledWith('totals')
  })
})

const ROWS: FaReportRow[] = [
  {
    player_id: 11,
    player_name: 'Duncan Robinson',
    pro_team: 'DET',
    fantasy_status: 'ONTEAM',
    fantasy_team_id: 7,
    fantasy_team_name: "Roy's Rowdy Team",
    gp: 12,
    totalZ: 2.31,
    valueRank: 88,
    lastFaPickup: { at: '2026-10-20T12:00:00Z', kind: 'add', team_id: 7, team_name: "Roy's Rowdy Team" },
    sincePickup: { start: '2026-10-21', gp: 8, totalZ: 0.74, rank: 52, of: 300 },
    tradedSincePickup: false,
  },
  {
    player_id: null,
    player_name: 'DeAndre Jordan',
    pro_team: 'NOP',
    fantasy_status: 'FREEAGENT',
    fantasy_team_id: 0,
    fantasy_team_name: null,
    gp: 10,
    totalZ: 0.5,
    valueRank: 190,
    lastFaPickup: null,
    sincePickup: null,
    tradedSincePickup: false,
  },
  {
    player_id: 12,
    player_name: 'Alex Caruso',
    pro_team: 'OKC',
    fantasy_status: 'ONTEAM',
    fantasy_team_id: 4,
    fantasy_team_name: 'Hapoel',
    gp: 20,
    totalZ: 0.03,
    valueRank: 123,
    lastFaPickup: { at: '2026-11-21T12:00:00Z', kind: 'add', team_id: 5, team_name: 'Chat GPT' },
    sincePickup: null,
    tradedSincePickup: true,
  },
]

describe('Undrafted Report', () => {
  it('keeps player images, rank, roster status, and history in both layouts', async () => {
    const onStatus = vi.fn()
    const onPickupFilter = vi.fn()
    renderWithProviders(
      <FaReportView
        calcMode="per_game"
        onCalcModeChange={vi.fn()}
        statusFilter="all"
        onStatusChange={onStatus}
        pickupFilter={{ teamId: null, kind: 'all' }}
        onPickupFilterChange={onPickupFilter}
        pickupTeams={[[7, "Roy's Rowdy Team"]]}
        counts={{ all: 3, available: 1, rostered: 2 }}
        history="ready"
        rows={ROWS}
      />,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Undrafted Report' })).toBeInTheDocument()
    expect(screen.getByText('3 players')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Undrafted player rankings' })
    const cards = screen.getByRole('list', { name: 'Undrafted player rankings' })
    for (const view of [table, cards]) {
      const link = within(view).getByRole('link', { name: 'Duncan Robinson DET' })
      expect(link).toHaveAttribute('href', '/?player=11')
      const photo = link.querySelector('img')!
      expect(photo).toHaveAttribute('src', expect.stringContaining('/11.png'))
      fireEvent.error(photo)
      expect(within(link).getByText('DR')).toBeInTheDocument()
      expect(within(view).getByText('#88')).toBeInTheDocument()
      expect(within(view).getAllByText('Rostered')).toHaveLength(2)
      expect(within(view).getByText('Free agent')).toBeInTheDocument()
      expect(within(view).getAllByText('Free-agent add')).toHaveLength(2)
      expect(within(view).getByText("Roy's Rowdy Team")).toBeInTheDocument()
      const since = within(view).getByLabelText('Since pickup, per game')
      expect(within(since).getByText('0.74')).toBeInTheDocument()
      expect(within(since).getByText('#52')).toBeInTheDocument()
      expect(within(view).getByText('Traded since pickup')).toBeInTheDocument()
      expect(within(view).queryByRole('link', { name: /DeAndre Jordan/ })).not.toBeInTheDocument()
      expect(within(view).getByText('DJ')).toBeInTheDocument()
    }
    expect(within(table).getByRole('columnheader', { name: 'Season rank' })).toHaveAttribute('aria-sort', 'ascending')
    expect(within(table).queryByRole('button')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Pickup team' }), '7')
    expect(onPickupFilter).toHaveBeenCalledWith({ teamId: 7, kind: 'all' })
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Pickup type' }), 'waiver')
    expect(onPickupFilter).toHaveBeenCalledWith({ teamId: null, kind: 'waiver' })
    await userEvent.click(screen.getByRole('button', { name: 'Available 1' }))
    expect(onStatus).toHaveBeenCalledWith('available')
  })
})
