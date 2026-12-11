import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import RosterHealth from '../RosterHealth'
import { RosterHealthCard } from '../../../mobile/today/RosterHealthCard'

const teams = [{ team_id: 1, team_name: 'One', games_tonight: 3, available_tonight: 2, probable: 0, questionable: 1, doubtful: 0, out: 0 }]

describe('roster health source note', () => {
  it('says the counts are from the NBA injury report only (desktop)', () => {
    render(<MemoryRouter><RosterHealth slateDate="2026-12-11" gamesCount={4} teams={teams} /></MemoryRouter>)
    expect(screen.getByTestId('roster-health-source')).toHaveTextContent('NBA injury report only')
  })

  it('says the same on mobile', () => {
    render(<MemoryRouter><RosterHealthCard slateDate="2026-12-11" gamesCount={4} teams={teams} /></MemoryRouter>)
    expect(screen.getByTestId('roster-health-source')).toHaveTextContent('NBA injury report only')
  })
})
