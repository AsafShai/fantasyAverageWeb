import { describe, expect, it } from 'vitest'
import { SAMPLE_BREAKDOWN } from '../../../mockups/shotQuality/sampleBreakdown'
import type { NbaPlayerBio, ShootingBreakdownResponse } from '../../../types/api'
import { buildShootingShare, shootingShareKey, shootingShareMessage } from '../shootingSharePayload'

// The mockups' sample response (built by the real backend builders):
// Nickeil Alexander-Walker as of Dec 4, 2026, 21 games.

const BIO: NbaPlayerBio = {
  id: '4278039', display_name: 'Nickeil Alexander-Walker', team: 'Atlanta Hawks', team_abbr: 'ATL', conference: 'East',
  division: 'Southeast', position: 'Guard', photo_url: null, height: null, nationality: null, age: null, jersey_number: '7',
}

describe('buildShootingShare', () => {
  it('names the player, his team and the time frame', () => {
    const share = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO)
    expect(share.nameLead).toBe('Nickeil')
    expect(share.nameTail).toBe('Alexander-Walker')
    expect(share.teamLine).toBe('Atlanta Hawks (ATL) · Guard · #7')
    expect(share.frame).toBe('This season · 21 games')
    expect(share.seasons).toEqual(['2025-26', '2026-27'])
  })

  it('falls back to the response name with no bio', () => {
    const share = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, null)
    expect(share.name).toBe('Nickeil Alexander-Walker')
    expect(share.teamLine).toBe('')
  })

  it('reads FG%, 3P% and FT% (in that order) against the chosen Baseline, as the tab does', () => {
    const two = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO)
    expect(two.tiles.map(t => t.stat)).toEqual(['FG%', '3P%', 'FT%'])
    expect(two.tiles.map(t => t.test?.verdict)).toEqual(['Unusually cold', 'Unusually cold', 'Normal ups and downs'])
    expect(two.tiles[0].baseline).toBe(44.83)
    expect(two.baselineLabel).toBe('his 2 seasons before this one')
    const one = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 1, BIO)
    expect(one.tiles[0].baseline).toBe(45.22)
    expect(one.baselineLabel).toBe('last season')
    // the key changes with the choice, so the image is made again
    expect(shootingShareKey(two, 2)).not.toBe(shootingShareKey(one, 1))
  })

  it('carries the plain-words line, makes vs the league and shot difficulty', () => {
    const share = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO)
    expect(share.line).toBe('Same shots, fewer go in.')
    expect(share.makes).toEqual({ value: -6.04, sigma: -1.81 })
    expect(share.difficulty).toEqual({ last: 55.08, now: 55.48 })
  })

  it('splits the FG% change into shot choice and shot making that add up to it', () => {
    const move = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO).fgMove!
    expect(move.last).toBe(45.9)
    expect(move.now).toBe(39.7)
    expect(move.choice).toBe(-0.29)
    expect(move.choice + move.making).toBeCloseTo(-6.2, 6)
    expect(move.sentence).toBe('Almost all of it is misses: he took the same kinds of shots, and fewer went in.')
  })

  it('gives each area its share of shots in both seasons, and threes by type', () => {
    const share = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO)
    expect(share.areas.map(a => a.name)).toEqual(['Rim', 'Short mid', 'Long mid', 'Corner 3', 'Above-break 3'])
    for (const i of [0, 1]) expect(share.areas.reduce((s, a) => s + a.share[i], 0)).toBeCloseTo(100, 6)
    expect(share.threes.map(t => t.kind)).toEqual(['Catch-and-shoot', 'Off the dribble'])
    expect(share.threesLine).toBe('The drop is in his catch-and-shoot threes: 42.4% → 32.9%, 3.2 below the league.')
  })

  it('names a time frame and its dates', () => {
    const data: ShootingBreakdownResponse = { ...SAMPLE_BREAKDOWN, games: 7, time_period: 'last_15', period_start: '2026-11-20', period_end: '2026-12-04' }
    const share = buildShootingShare('4278039', data, 2, BIO)
    expect(share.frame).toBe('Last 15 Days · Nov 20 – Dec 4 · 7 games')
    expect(share.seasons).toEqual(['2025-26', 'Last 15 Days'])
  })

  it('leaves the shot parts out when there are no ESPN shots for him', () => {
    const share = buildShootingShare('4278039', { ...SAMPLE_BREAKDOWN, shots: null }, 2, BIO)
    expect(share.line).toBeNull()
    expect(share.makes).toBeNull()
    expect(share.areas).toEqual([])
    expect(share.fgMove).toBeNull()
    expect(share.threes).toEqual([])
    expect(share.tiles).toHaveLength(3)
  })
})

describe('shootingShareMessage', () => {
  it('says who, when, the line and FG% against the Baseline, then the link', () => {
    const share = buildShootingShare('4278039', SAMPLE_BREAKDOWN, 2, BIO)
    expect(shootingShareMessage(share, 'https://example.test/player/4278039?tab=shooting')).toBe([
      'Nickeil Alexander-Walker · shooting, this season',
      'Same shots, fewer go in.',
      'FG% 39.7% (Baseline 44.8%) · unusually cold',
      'https://example.test/player/4278039?tab=shooting',
    ].join('\n'))
  })
})
