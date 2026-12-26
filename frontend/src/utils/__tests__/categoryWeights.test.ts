import { describe, expect, it } from 'vitest'
import { cleanWeights, EVEN_WEIGHTS, sameWeights, weightsNote, weightsParam, weightSummary } from '../categoryWeights'

const CATS = ['FG%', 'FT%', 'AST', 'STL', 'BLK', 'PTS']

describe('category weights', () => {
  it('reads what storage holds and leaves out what is not a weight', () => {
    expect(cleanWeights({ AST: 1.3, 'FT%': 0, PTS: 5, REB: -1, STL: '2', BLK: null })).toEqual({ AST: 1.3, 'FT%': 0 })
    expect(cleanWeights(null)).toEqual({})
    expect(cleanWeights('broken')).toEqual({})
  })

  it('counts a category that is not mentioned as 1', () => {
    expect(sameWeights({}, EVEN_WEIGHTS)).toBe(true)
    expect(sameWeights({ AST: 1.3 }, { AST: 1.3, TO: 1 })).toBe(true)
    expect(sameWeights({ AST: 1.3 }, {})).toBe(false)
  })

  it('names the changed categories, and how many more there are', () => {
    expect(weightSummary(CATS, { 'FT%': 0, AST: 1.3 })).toBe('FT% punt · AST 1.3')
    expect(weightSummary(CATS, {})).toBe('Every category at 1')
    expect(weightSummary(CATS, { 'FT%': 0, AST: 1.3, STL: 2, BLK: 0.5, PTS: 0.1 })).toBe('FT% punt · AST 1.3 · STL 2.0 · +2 more')
  })

  it('writes every changed weight on a share image, in the league order', () => {
    expect(weightsNote(undefined)).toBe('All categories weighted equally')
    expect(weightsNote(EVEN_WEIGHTS)).toBe('All categories weighted equally')
    expect(weightsNote({ PTS: 0.1, BLK: 0.5, STL: 2, AST: 1.3, 'FT%': 0, REB: 1 })).toBe('Weights: FT% punt · AST 1.3 · STL 2.0 · BLK 0.5 · PTS 0.1')
  })

  it('gives the API one spelling per choice, and nothing for even weights', () => {
    expect(weightsParam({ PTS: 1, 'FT%': 0, AST: 1.3 })).toBe('AST:1.3,FT%:0')
    expect(weightsParam({ AST: 1.3, 'FT%': 0 })).toBe('AST:1.3,FT%:0')
    expect(weightsParam(EVEN_WEIGHTS)).toBeUndefined()
    expect(weightsParam(undefined)).toBeUndefined()
  })
})
