import { describe, expect, it } from 'vitest'
import type { Player } from '../../types/api'
import { filterPlayers, playerTeamLabel, PLAYERS_URL_SCHEMA, shownStat, sortPlayers } from '../playerList'

const player = (player_name: string, over: Partial<Player> = {}, stats: Partial<Player['stats']> = {}) => ({
  player_name, pro_team: 'LAL', positions: ['PG'], team_id: 1, status: 'ONTEAM', ...over,
  stats: { pts: 100, gp: 10, minutes: 300, fg_percentage: 0.5, ...stats },
}) as Player

const A = player('Alpha')
const B = player('Beta', { pro_team: 'BOS', positions: ['C'], status: 'FREEAGENT', team_id: 0 }, { pts: 120, gp: 20, fg_percentage: 0.6 })
const C = player('Cedar', { pro_team: 'CHI', status: 'WAIVERS', team_id: 0 }, { pts: 0, gp: 0 })
const all = [A, B, C]
const names = (players: Player[]) => players.map(p => p.player_name)
const none = { search: '', positions: [], status: [], team_id: null, stat_filters: [] }

describe('filterPlayers', () => {
  it('searches name, NBA team and position', () => {
    expect(names(filterPlayers(all, none, 'bet', true, 'any'))).toEqual(['Beta'])
    expect(names(filterPlayers(all, none, 'bos', true, 'any'))).toEqual(['Beta'])
    expect(names(filterPlayers(all, none, 'pg', true, 'any'))).toEqual(['Alpha', 'Cedar'])
  })
  it('applies status, fantasy team and stat filters together', () => {
    expect(names(filterPlayers(all, { ...none, status: ['WAIVERS'] }, '', true, 'any'))).toEqual(['Cedar'])
    expect(names(filterPlayers(all, { ...none, team_id: 0 }, '', true, 'any'))).toEqual(['Beta', 'Cedar'])
    expect(names(filterPlayers(all, { ...none, stat_filters: [{ stat: 'pts', operator: 'gt', value: 8 }] }, '', true, 'any'))).toEqual(['Alpha'])
  })
  it('keeps only teams on the slate, and nobody while the slate is unknown', () => {
    expect(names(filterPlayers(all, none, '', true, new Set(['CHI'])))).toEqual(['Cedar'])
    expect(filterPlayers(all, none, '', true, null)).toEqual([])
  })
})

describe('shownStat', () => {
  it('divides by games for averages, except percentages and games', () => {
    expect(shownStat(A, 'pts', true)).toBe(10)
    expect(shownStat(A, 'pts', false)).toBe(100)
    expect(shownStat(A, 'fg_percentage', true)).toBe(0.5)
    expect(shownStat(A, 'gp', true)).toBe(10)
    expect(shownStat(C, 'pts', true)).toBe(0)
  })
})

describe('sortPlayers', () => {
  const ctx = { showAverages: true, teamMap: new Map([[1, 'Zebras']]), opponents: new Map<string, string>(), weekDays: [] }
  it('orders by what the column shows', () => {
    expect(names(sortPlayers(all, 'pts', 'desc', ctx))).toEqual(['Alpha', 'Beta', 'Cedar'])
    expect(names(sortPlayers(all, 'pts', 'desc', { ...ctx, showAverages: false }))).toEqual(['Beta', 'Alpha', 'Cedar'])
    expect(names(sortPlayers(all, 'team_id', 'asc', ctx))).toEqual(['Beta', 'Cedar', 'Alpha'])
  })
  it('leaves the given list alone', () => {
    sortPlayers(all, 'player_name', 'desc', ctx)
    expect(names(all)).toEqual(['Alpha', 'Beta', 'Cedar'])
  })
})

describe('playerTeamLabel', () => {
  it('names the team, free agency or waivers', () => {
    const teams = new Map([[1, 'Zebras']])
    expect(all.map(p => playerTeamLabel(p, teams))).toEqual(['Zebras', 'Free Agent', 'Waivers'])
    expect(playerTeamLabel(player('X', { team_id: 9 }), teams)).toBe('Unknown Team')
  })
})

describe('stat filters in the address', () => {
  const { parse, serialize } = PLAYERS_URL_SCHEMA.sf
  it('round-trips and drops what it does not know', () => {
    expect(parse('pts:gt:20,nope:gt:1,reb:gte:')).toEqual([{ stat: 'pts', operator: 'gt', value: 20 }])
    expect(parse('nope')).toBeUndefined()
    expect(serialize([{ stat: 'reb', operator: 'lte', value: 5 }])).toBe('reb:lte:5')
  })
})
