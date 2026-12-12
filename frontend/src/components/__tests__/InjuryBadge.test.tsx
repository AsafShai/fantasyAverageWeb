import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import InjuryBadge from '../InjuryBadge'

describe('InjuryBadge', () => {
  it('tags an ESPN status so it never passes for the NBA report', () => {
    render(<InjuryBadge info={{ player: 'Kawhi Leonard', team: 'TOR', status: 'Out', source: 'espn', injury: '', reason: 'no_game' }} />)
    const badge = screen.getByLabelText('Out (ESPN status)')
    expect(badge).toHaveTextContent('ESPN')
    expect(badge).toHaveAttribute('title', 'Out\nESPN status · no game, so no NBA report')
  })

  it('shows a report status without the tag, with its source in the tooltip', () => {
    render(<InjuryBadge info={{ player: 'Jalen Brunson', team: 'New York Knicks', status: 'Questionable', source: 'report', injury: 'Ankle', matchup: 'BOS@NYK' }} />)
    const badge = screen.getByText('Questionable')
    expect(badge).not.toHaveTextContent('ESPN')
    expect(badge.getAttribute('title')).toBe('Questionable: Ankle\nNBA report · BOS@NYK')
  })

  it('renders nothing without a status', () => {
    const { container } = render(<InjuryBadge info={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
