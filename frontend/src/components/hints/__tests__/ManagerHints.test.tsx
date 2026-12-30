import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { HintsBell } from '../HintsBell'

const hint = {
  id: 'test-1',
  category: 'lineup',
  severity: 'opportunity',
  priority: 90,
  title: 'Consider starting a hot bench player',
  body: 'Player A is #40 (L15) on your bench — consider starting them.',
  players: [
    {
      playerId: 99,
      name: 'Player A',
      lineupSlot: 'BE',
      ranks: { last15: { rank: 40 } },
    },
  ],
}

const hintsState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
const withHints = (hints: unknown[]) => {
  hintsState.current = {
    isLoading: false, isReady: true, visible: hints, hidden: [], hiddenCount: 0, dismiss: vi.fn(), teamName: 'Alpha', expandAll: hints,
  }
}

vi.mock('../../../hooks/useTeamHints', () => ({ useTeamHints: () => hintsState.current }))
const myTeam = vi.hoisted(() => ({ id: 1 as number | null }))
vi.mock('../../../context/MyTeamContext', () => ({
  useMyTeam: () => ({ myTeamId: myTeam.id, myTeam: myTeam.id === null ? null : { team_id: 1, team_name: 'Alpha' } }),
}))

const renderBell = () => render(<MemoryRouter><HintsBell className="bell" /></MemoryRouter>)

describe('HintsBell', () => {
  beforeEach(() => {
    myTeam.id = 1
    withHints([hint])
    localStorage.clear()
  })

  it('opens the hints of my team, and closes on a second click', async () => {
    renderBell()
    await userEvent.click(screen.getByRole('button', { name: 'Manager hints' }))
    const list = await screen.findByRole('dialog', { name: 'Manager hints' })
    expect(within(list).getByText(/for Alpha/)).toBeInTheDocument()
    expect(within(list).getByText(/Consider starting a hot bench player/)).toBeInTheDocument()
    expect(within(list).getByText('Player A')).toBeInTheDocument()
    expect(within(list).getByText('#40')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Manager hints, 1 new' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is marked when its ranks follow the weights in Settings', async () => {
    localStorage.setItem('fw:playerRankings.weights', JSON.stringify({ PTS: 0 }))
    renderBell()
    await userEvent.click(screen.getByRole('button', { name: 'Manager hints' }))
    expect(await screen.findByRole('button', { name: 'Uses your category weights' })).toBeInTheDocument()
  })

  it('says so when no hints remain', async () => {
    withHints([])
    renderBell()
    await userEvent.click(screen.getByRole('button', { name: 'Manager hints' }))
    expect(await screen.findByText('No hints right now.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /new/ })).toBeNull()
  })

  it('is not there without a chosen team', () => {
    myTeam.id = null
    renderBell()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
