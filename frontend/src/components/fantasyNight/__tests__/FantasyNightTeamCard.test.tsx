import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { FantasyNightTeamCard } from '../FantasyNightTeamCard'
import type { NightTeam } from '../fantasyNight'

const team: NightTeam = {
  key: 't1', name: 'Team One', teamId: 1, rank: 1, tied: false, last: false, avg: 0.85, benchAvg: null,
  stats: [
    { category: 'REB', label: 'REB', z: 1.6, weight: 1 },
    { category: 'PTS', label: 'PTS', z: -0.4, weight: 0 },
  ],
  starters: [], bench: [],
}

describe('FantasyNightTeamCard', () => {
  it('opens the team average by category from the starters average', () => {
    render(<MemoryRouter><FantasyNightTeamCard team={team} startersOnly={false} /></MemoryRouter>)
    const average = screen.getByTestId('night-team-avg')
    expect(average).toHaveTextContent('+0.85')
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(average)
    const tiles = within(screen.getByRole('dialog')).getAllByTestId('night-team-stat')
    expect(tiles.map(tile => tile.textContent)).toEqual(['REB+1.60', 'PTS−0.40'])
    expect(tiles[1]).toHaveAttribute('title', 'PTS punted: not in the average')

    fireEvent.click(average)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leaves a team with no starter as a plain dash', () => {
    render(<MemoryRouter><FantasyNightTeamCard team={{ ...team, avg: null, rank: null }} startersOnly={false} /></MemoryRouter>)
    expect(screen.getByTestId('night-team-avg').tagName).toBe('DIV')
  })
})
