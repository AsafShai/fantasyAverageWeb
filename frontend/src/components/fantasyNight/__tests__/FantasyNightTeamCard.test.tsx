import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { renderWithProviders } from '../../../test/helpers'
import { FantasyNightTeamCard } from '../FantasyNightTeamCard'
import type { NightTeam } from '../fantasyNight'

const team: NightTeam = {
  key: 't1', name: 'Team One', teamId: 1, rank: 1, tied: false, last: false, avg: 0.85, benchAvg: null,
  stats: [
    { category: 'REB', label: 'REB', z: 1.6, weight: 1, lowerIsBetter: false },
    { category: 'PTS', label: 'PTS', z: -0.4, weight: 0, lowerIsBetter: false },
  ],
  starterTotals: null,
  starters: [], bench: [],
}

describe('FantasyNightTeamCard', () => {
  it('opens the team average by category on click, not on desktop hover', () => {
    renderWithProviders(<FantasyNightTeamCard team={team} startersOnly={false} />)
    const average = screen.getByTestId('night-team-avg')
    expect(average).toHaveTextContent('+0.85')
    expect(screen.queryByRole('dialog')).toBeNull()

    const matchMedia = window.matchMedia
    vi.stubGlobal('matchMedia', (query: string) => query === '(hover: hover) and (pointer: fine)'
      ? { ...matchMedia(query), matches: true }
      : matchMedia(query))
    vi.useFakeTimers()
    try {
      fireEvent.pointerOver(average)
      act(() => { vi.advanceTimersByTime(250) })
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }

    fireEvent.click(average)
    const tiles = within(screen.getByRole('dialog')).getAllByTestId('night-team-stat')
    expect(tiles.map(tile => tile.textContent)).toEqual(['REB+1.60', 'PTS−0.40'])
    expect(tiles[1]).toHaveAttribute('title', 'PTS punted: not in the average')

    fireEvent.click(average)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leaves a team with no starter as a plain dash', () => {
    renderWithProviders(<FantasyNightTeamCard team={{ ...team, avg: null, rank: null }} startersOnly={false} />)
    expect(screen.getByTestId('night-team-avg').tagName).toBe('DIV')
    expect(screen.queryByRole('region', { name: 'Team One starter stats' })).not.toBeInTheDocument()
  })
})
