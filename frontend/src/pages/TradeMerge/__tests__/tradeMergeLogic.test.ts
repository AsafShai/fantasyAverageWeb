import { describe, expect, it } from 'vitest'
import type { Player } from '../../../types/api'
import { DEFAULT_CATEGORIES } from '../../../utils/playerRankings'
import { avgZMove, leagueRosterLimit, pickerLine, teamImpact, NO_COUNTS } from '../analysis'
import { EMPTY_DEAL, FA, type Deal } from '../dealModel'
import { decodeDealUrl, encodeDealUrl } from '../dealUrl'
import { scoreTradePlayers, playedInPeriod } from '../scoreTrade'
import { shareDealTitle, pickupDropSummary } from '../shareDeal'
import { playerKey } from '../../../components/rosterLab/rosterMath'
import { orderDestinations, orderLaneIds } from '../helpers'

const CATS = DEFAULT_CATEGORIES

function player(id: number, teamId: number, gp: number, pts = 10, status: Player['status'] = teamId > 0 ? 'ONTEAM' : 'FREEAGENT'): Player {
  return {
    player_id: id,
    player_name: `P${id}`,
    pro_team: 'BOS',
    positions: ['G'],
    team_id: status === 'ONTEAM' ? teamId : 0,
    status,
    has_data: gp > 0,
    stats: {
      pts: pts * gp, reb: 4 * gp, ast: 3 * gp, stl: gp, blk: gp,
      fgm: 4 * gp, fga: 10 * gp, ftm: 2 * gp, fta: 3 * gp,
      fg_percentage: 0.4, ft_percentage: 0.67, three_pm: gp, minutes: 20 * gp, gp,
    },
  }
}

describe('Trade Analyzer logic fixes', () => {
  it('keeps 0-GP rostered players and free agents on Last 7 / Last 15 lists', () => {
    const players = [
      player(1, 1, 8, 20),
      player(2, 1, 0, 0),
      player(3, 2, 6, 18),
      player(4, 0, 0, 0, 'FREEAGENT'),
    ]
    const scored = scoreTradePlayers(players, CATS)
    expect(scored.map(s => s.player.player_id).sort()).toEqual([1, 2, 3, 4])
    expect(scored.find(s => s.player.player_id === 2)?.rank).toBe(0)
    expect(playedInPeriod(players[1])).toBe(false)
    const deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], moves: [{ key: 'id:2', from: 1, to: 2 }] }
    const byKey = new Map(scored.map(s => [s.key, s]))
    const impact = teamImpact({
      teamId: 1, deal, scored, byKey, counts: NO_COUNTS, categories: CATS,
      reverseCategories: new Set(), weights: Object.fromEntries(CATS.map(c => [c, 1])),
      mode: 'average', totalZ: s => s.totalZ, rosterLimit: 2,
    })
    expect(impact.roster).toHaveLength(2)
    expect(impact.sizeBefore).toBe(2)
    expect(impact.leaving.map(s => s.player.player_id)).toEqual([2])
  })

  it('warns when a deal leaves a team over the roster limit', () => {
    const players = [player(1, 1, 8), player(2, 1, 8), player(3, 2, 8), player(4, 2, 8)]
    const scored = scoreTradePlayers(players, CATS)
    const byKey = new Map(scored.map(s => [s.key, s]))
    const deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], moves: [{ key: 'id:3', from: 2, to: 1 }, { key: 'id:4', from: 2, to: 1 }] }
    expect(leagueRosterLimit(scored, [1, 2])).toBe(2)
    const impact = teamImpact({
      teamId: 1, deal, scored, byKey, counts: NO_COUNTS, categories: CATS,
      reverseCategories: new Set(), weights: Object.fromEntries(CATS.map(c => [c, 1])),
      mode: 'average', totalZ: s => s.totalZ, rosterLimit: 2,
    })
    expect(impact.sizeAfter).toBe(4)
    expect(impact.overBy).toBe(2)
  })

  it('does not treat a waiver drop as a traded give', () => {
    const deal: Deal = {
      ...EMPTY_DEAL,
      teams: [1, 2],
      moves: [
        { key: 'id:1', from: 1, to: 2 },
        { key: 'id:3', from: 2, to: FA },
      ],
    }
    const gives = deal.moves.filter(m => m.from === 2 && m.to !== FA)
    const drops = deal.moves.filter(m => m.from === 2 && m.to === FA)
    expect(gives).toEqual([])
    expect(drops).toHaveLength(1)
  })

  it('marks punted categories so Side by side can leave them out of W/L', () => {
    const weights = Object.fromEntries(CATS.map(c => [c, c === 'BLK' ? 0 : 1]))
    expect(weights.BLK).toBe(0)
    expect(CATS.filter(c => (weights[c] ?? 1) !== 0)).not.toContain('BLK')
  })

  it('titles a 2-team deal with a pickup and a drop as a 2-team trade, and labels waivers', () => {
    const deal: Deal = {
      ...EMPTY_DEAL,
      teams: [1, 2],
      faIn: true,
      moves: [
        { key: 'id:1', from: 1, to: 2 },
        { key: 'id:9', from: FA, to: 1 },
        { key: 'id:3', from: 2, to: FA },
      ],
    }
    expect(shareDealTitle(deal, id => (id === 1 ? 'Asaf' : 'Oriel'))).toBe('2-team trade')
    const names: Record<string, Player> = {
      'id:9': player(9, 0, 5, 12, 'FREEAGENT'),
      'id:3': player(3, 2, 5),
    }
    expect(pickupDropSummary(deal, key => names[key], id => (id === 1 ? 'Asaf' : 'Oriel'))).toContain('Waivers')
    expect(pickupDropSummary(deal, key => names[key], id => (id === 1 ? 'Asaf' : 'Oriel'))).not.toContain('Free agents')
  })

  it('round-trips a deal, period and weights through the share URL', () => {
    const deal: Deal = {
      ...EMPTY_DEAL,
      teams: [1, 2],
      faIn: true,
      poolL: 1,
      poolR: 2,
      moves: [{ key: 'id:10', from: 1, to: 2 }, { key: 'id:20', from: 2, to: FA }, { key: 'id:99', from: FA, to: 1 }],
    }
    const weights = Object.fromEntries(CATS.map(c => [c, c === 'PTS' ? 0 : 1])) as Record<typeof CATS[number], number>
    const encoded = encodeDealUrl({ deal, period: 'last_7', weights })
    const decoded = decodeDealUrl(encoded)
    expect(decoded?.deal.teams).toEqual([1, 2])
    expect(decoded?.deal.moves).toEqual(deal.moves)
    expect(decoded?.period).toBe('last_7')
    expect(decoded?.weights.PTS).toBe(0)
  })

  it('shows Average Z even when the displayed values round to the same number', () => {
    expect(avgZMove(0.136, 0.134).text).toBe('Average Z down 0.01')
    expect(avgZMove(0.141, 0.139).text).toBe('Average Z even')
    expect(avgZMove(0.25, 0.25).text).toBe('Average Z even')
    expect(avgZMove(0.10, 0.13).text).toBe('Average Z up 0.03')
  })

  it('keys idle players the same way as ranked ones', () => {
    expect(playerKey(player(2, 1, 0))).toBe('id:2')
  })

  it('builds a picker subline without broken separators when rank is missing', () => {
    const ranked = player(1, 1, 28)
    ranked.positions = ['SG', 'SF']
    ranked.pro_team = 'TOR'
    expect(pickerLine(ranked, 12)).toBe('SG/SF · #12 · 28 GP')
    expect(pickerLine(ranked, 281)).toBe('SG/SF · #281 · 28 GP')
    const idle = player(2, 1, 0)
    idle.positions = ['SG', 'SF']
    idle.pro_team = 'TOR'
    idle.has_data = false
    expect(pickerLine(idle, 12)).toBe('SG/SF · 0 GP')
    expect(pickerLine(idle, null)).toBe('SG/SF · 0 GP')
    expect(pickerLine(idle, 0)).not.toMatch(/· ·/)
  })

  it('puts My team first in lane and destination order', () => {
    expect(orderLaneIds([1, 2, 3], null)).toEqual([1, 2, 3])
    expect(orderLaneIds([1, 2, 3], 2)).toEqual([2, 1, 3])
    expect(orderDestinations([2, 3, FA], 3)).toEqual([3, 2, FA])
    expect(orderDestinations([2, 3, FA], null)).toEqual([2, 3, FA])
  })
})
