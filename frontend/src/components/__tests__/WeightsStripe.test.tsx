import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { WeightedMark } from '../WeightedMark'
import { FollowsWeights, WeightsStripe } from '../WeightsStripe'

const save = (weights: Record<string, number>) => localStorage.setItem('fw:playerRankings.weights', JSON.stringify(weights))
const page = (part: React.ReactNode) => <MemoryRouter><WeightsStripe />{part}</MemoryRouter>

describe('WeightsStripe', () => {
  beforeEach(() => localStorage.clear())

  it('names every changed weight, once, while something on the page follows them', () => {
    save({ PTS: 1.4, AST: 1.3, BLK: 0.6, STL: 1.1, 'FT%': 0, REB: 1 })
    const { rerender } = render(page(<><FollowsWeights /><WeightedMark /></>))
    expect(screen.getByTestId('weights-stripe')).toHaveTextContent('Your weights: FT% punt · AST 1.3 · STL 1.1 · BLK 0.6 · PTS 1.4')
    rerender(page(<WeightedMark />))
    expect(screen.getByTestId('weights-stripe')).toBeInTheDocument()
    rerender(page(null))
    expect(screen.queryByTestId('weights-stripe')).toBeNull()
  })

  it('stays away while every weight is 1, and for a window over the page', () => {
    const { unmount } = render(page(<FollowsWeights />))
    expect(screen.queryByTestId('weights-stripe')).toBeNull()
    unmount()
    save({ PTS: 0 })
    render(page(<WeightedMark stripe={false} />))
    expect(screen.queryByTestId('weights-stripe')).toBeNull()
  })
})
