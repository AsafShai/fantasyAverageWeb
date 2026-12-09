import { describe, expect, it } from 'vitest'
import { fgSplitSummary, threesSummary } from '../format'

describe('fgSplitSummary', () => {
  it('names the part that explains the change', () => {
    expect(fgSplitSummary(-0.3, -5.9)).toBe('Almost all of it is misses: he took the same kinds of shots, and fewer went in.')
    expect(fgSplitSummary(0.4, 4.0)).toBe('Almost all of it is makes: he took the same kinds of shots, and more went in.')
    expect(fgSplitSummary(-3.0, -0.5)).toBe('Almost all of it is shot choice: more of his shots came from areas where he makes fewer.')
    expect(fgSplitSummary(2.5, 0.2)).toBe('Almost all of it is shot choice: more of his shots came from areas where he makes more.')
    expect(fgSplitSummary(-2.0, -3.0)).toBe('Both: −2.0 from shot choice, −3.0 from how many went in.')
    expect(fgSplitSummary(0.3, -0.6)).toBe('About the same as last season: same kinds of shots, about as many went in.')
  })
})

const row = (kind: string, made: number[], attempts: number[], league_pct: number | null = 36) => ({ kind, made, attempts, league_pct })

describe('threesSummary', () => {
  it('names the kind of three that moved most, against the league', () => {
    expect(threesSummary([row('Catch-and-shoot', [193, 47], [455, 143], 36.08), row('Off the dribble', [58, 21], [174, 61], 33.07)]))
      .toBe('The drop is in his catch-and-shoot threes: 42.4% → 32.9%, 3.2 below the league.')
    expect(threesSummary([row('Off the dribble', [30, 40], [100, 100], 33)]))
      .toBe('The rise is in his off the dribble threes: 30.0% → 40.0%, 7.0 above the league.')
    expect(threesSummary([row('Catch-and-shoot', [36, 36], [100, 100], 36)]))
      .toBe('About the same as last season on both kinds of threes.')
  })

  it('stays quiet on small samples', () => {
    expect(threesSummary([row('Catch-and-shoot', [10, 2], [30, 20])])).toBeNull()
  })
})
