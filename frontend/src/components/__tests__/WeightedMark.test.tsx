import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { WeightedMark } from '../WeightedMark'

const save = (weights: Record<string, number>) => localStorage.setItem('fw:playerRankings.weights', JSON.stringify(weights))

describe('WeightedMark', () => {
  beforeEach(() => localStorage.clear())

  it('is not there while every category counts the same', () => {
    const { container, unmount } = render(<WeightedMark />)
    expect(container).toBeEmptyDOMElement()
    unmount()

    save({ PTS: 1, AST: 1 })
    expect(render(<WeightedMark />).container).toBeEmptyDOMElement()
  })

  it('says what it means and names the weights when tapped', async () => {
    save({ PTS: 1, AST: 1.3, 'FT%': 0 })
    render(<WeightedMark />)
    await userEvent.click(screen.getByRole('button', { name: 'Uses your category weights' }))
    const tip = within(screen.getByRole('tooltip'))
    expect(tip.getByText(/follow the weights in Settings/)).toBeInTheDocument()
    expect(tip.getByText('FT% punt · AST 1.3')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Uses your category weights' }))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
