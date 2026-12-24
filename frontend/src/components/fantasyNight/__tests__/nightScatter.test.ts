import { describe, expect, it } from 'vitest'
import { buildNightPlayerRows } from '../fantasyNight'
import { buildNightScatter, nightCells, nightLineupOf, NIGHT_Z, type NightScatterFilters } from '../nightScatter'
import { describeMapStat, nightMapMessage, ordinal, posterTeam } from '../nightMapPoster'
import type { Player, Team } from '../../../types/api'
import type { SlateLine, SlateValues } from '../../../types/boxScore'

const seasonPlayer = (i: number): Player => ({
  player_name: `s${i}`, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
  stats: { pts: i % 2 ? 200 : 100, reb: 0, ast: 0, stl: 0, blk: 0, fgm: i % 2 ? 60 : 40, fga: 100, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0,
    three_pm: 0, minutes: 300, gp: 10, stats: { PTS: i % 2 ? 200 : 100 } },
})
const SEASON = Array.from({ length: 100 }, (_, i) => seasonPlayer(i))
const TEAMS: Team[] = [{ team_id: 1, team_name: 'Team One', abbrev: 'ONE' }, { team_id: 2, team_name: 'Team Two', abbrev: 'TWO' }]

function line(id: string, minutes: number, pts: number, fg: string, team: string | null, started: boolean | null = true): SlateLine {
  return {
    on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
    player_id: id, name: `Player ${id}`, position: 'G', team_abbr: 'LAL', team_logo: '', opponent_abbr: 'UTAH', is_home: true, game_id: '1',
    game_status: 'final', min: String(minutes), pts: '', reb: '', ast: '', stl: '', blk: '', tov: '', fg, fg3: '', ft: '',
    stats: { MIN: minutes, PTS: pts }, fantasy_team: team, fantasy_team_name: team && `Team ${team}`,
    lineup_slot: started ? 'PG' : 'BE', started: team ? started : null,
  }
}
const slate: SlateValues = {
  fantasy_players: {},
  date: '2026-12-02', complete: true, games_counted: 1, categories: ['FG%', 'PTS'], reverse_categories: [],
  players: [
    line('a', 30, 30, '10-20', 'ONE'),
    line('b', 12, 10, '0-0', 'ONE', false),
    line('c', 25, 10, '4-10', 'TWO'),
    line('d', 8, 22, '9-12', null),
  ],
}
const players = buildNightPlayerRows(slate, SEASON, TEAMS)
const ALL: NightScatterFilters = { scope: 'all', minMinutes: 0 }
const ids = (filters: NightScatterFilters, metric = NIGHT_Z) =>
  buildNightScatter(players, metric, 'z', filters, null).rows.map(d => d.row.line.player_id).sort()

describe('buildNightScatter', () => {
  it('puts every player on the axis at his Night Z, best first', () => {
    const { rows, axis } = buildNightScatter(players, NIGHT_Z, 'z', ALL, players.find(row => row.line.player_id === 'a')!.fantasyTeam!.key)
    expect(rows).toHaveLength(4)
    for (const d of rows) {
      expect(d.value).toBe(d.row.z)
      expect(d.value).toBeGreaterThan(axis.lo)
      expect(d.value).toBeLessThan(axis.hi)
    }
    expect(rows.map(d => d.value)).toEqual([...rows.map(d => d.value)].sort((a, b) => b - a))
    expect(rows.filter(d => d.marked).map(d => d.row.line.player_id).sort()).toEqual(['a', 'b'])
    for (const { row, lineup } of rows) expect(lineup).toBe(row.fantasyTeam && ['started', 'bench'].includes(row.lineup) ? row.lineup : null)
  })

  it('centers z-scores on 0, but not box score numbers', () => {
    for (const metric of [NIGHT_Z, 'PTS']) {
      const { axis } = buildNightScatter(players, metric, 'z', ALL, null)
      expect(axis.zero).toBe(true)
      expect(axis.lo).toBeCloseTo(-axis.hi)
    }
    const { axis, average, format } = buildNightScatter(players, 'PTS', 'stats', ALL, null)
    expect(axis.zero).toBe(false)
    expect(format(average)).toBe('18')
  })

  it('averages only the players the filters let through', () => {
    expect(buildNightScatter(players, 'PTS', 'stats', { scope: 'started', minMinutes: 0 }, null).average).toBe(20)
  })

  it('puts the lowest number on top where low is best, but not its z-score', () => {
    const low = (values: 'stats' | 'z') => buildNightScatter(players, 'PTS', values, ALL, null, ['PTS'])
    expect(low('stats').axis.flip).toBe(true)
    expect(low('stats').rows[0].value).toBe(10)
    expect(low('z').axis.flip).toBe(false)
  })

  it('narrows to a roster group, one fantasy team or a minutes floor', () => {
    const team = players[0].fantasyTeam!.key
    expect(ids({ scope: 'rostered', minMinutes: 0 })).toEqual(['a', 'b', 'c'])
    expect(ids({ scope: 'started', minMinutes: 0 })).toEqual(['a', 'c'])
    expect(ids({ scope: 'fa', minMinutes: 0 })).toEqual(['d'])
    expect(ids({ scope: 'all', team, minMinutes: 0 })).toEqual(['a', 'b'])
    // The levels combine.
    expect(ids({ scope: 'started', team, minMinutes: 0 })).toEqual(['a'])
    expect(ids({ scope: 'all', team, minMinutes: 20 })).toEqual(['a'])
    expect(ids({ scope: 'all', minMinutes: 25 })).toEqual(['a', 'c'])
    expect(buildNightScatter(players, NIGHT_Z, 'z', { scope: 'all', minMinutes: 60 }, null).rows).toEqual([])
  })

  it('shows box score numbers or z-scores for a category, and shares a rank between equal values', () => {
    const stats = buildNightScatter(players, 'PTS', 'stats', ALL, null)
    expect(stats.rows.map(d => [d.value, d.rank])).toEqual([[30, 1], [22, 2], [10, 3], [10, 3]])
    expect(stats.average).toBe(18)
    const z = buildNightScatter(players, 'PTS', 'z', ALL, null)
    expect(z.rows[0].value).toBeCloseTo(3)
    expect(z.format(z.rows[0].value)).toBe('+3.00')
  })

  it('leaves out a percentage without attempts', () => {
    const { rows, format } = buildNightScatter(players, 'FG%', 'stats', ALL, null)
    expect(rows.map(d => d.row.line.player_id)).toEqual(['d', 'a', 'c'])
    expect(format(rows[0].value)).toBe('75.0%')
  })

  it('does not color minutes, which are volume', () => {
    const { rows, format } = buildNightScatter(players, 'minutes', 'stats', ALL, null)
    expect(rows.every(d => d.z === 0)).toBe(true)
    expect(format(rows[0].value)).toBe('30:00')
  })

  it('counts who has no such stat, only among those the filters let through', () => {
    expect(buildNightScatter(players, 'FG%', 'stats', ALL, null).missing).toBe(1)
    expect(buildNightScatter(players, 'FG%', 'stats', { scope: 'all', minMinutes: 20 }, null).missing).toBe(0)
    expect(buildNightScatter(players, 'PTS', 'stats', ALL, null).missing).toBe(0)
  })

  it('shows the same card whatever the map shows, only marking the picked stat', () => {
    const rowOf = (id: string) => players.find(row => row.line.player_id === id)!
    expect(nightCells(rowOf('a'), NIGHT_Z).map(({ k, v }) => [k, v])).toEqual([['PTS', '30'], ['10-20 FG', '50%']])
    expect(nightCells(rowOf('b'), 'FG%').at(-1)).toEqual({ k: '0-0 FG', v: '—', z: null, on: true })
    const rowsFor = (metric: string) => {
      const { rows, tipRows } = buildNightScatter(players.map(row => ({ ...row, usage: 20 })), metric, 'stats', ALL, null)
      return tipRows(rows[0]).map(({ k, v }) => ({ k, ranked: v.includes('(#1)') }))
    }
    for (const [metric, label] of [[NIGHT_Z, 'Night Z'], ['minutes', 'Minutes'], ['usage', 'USG%'], ['PTS', 'PTS']]) {
      expect(rowsFor(metric).map(({ k }) => k).slice(-3)).toEqual(['Night Z', 'Minutes', 'USG%'])
      expect(rowsFor(metric).filter(({ ranked }) => ranked).map(({ k }) => k)).toEqual([label])
    }
  })

  it('names a category by what the map shows of it', () => {
    const title = (metric: string, values: 'z' | 'stats') => buildNightScatter(players, metric, values, ALL, null).axis.title
    expect([title('PTS', 'z'), title('FG%', 'z'), title('PTS', 'stats')]).toEqual(['zPTS', 'zFG%', 'PTS'])
    expect([title(NIGHT_Z, 'z'), title('minutes', 'z'), title('usage', 'z')]).toEqual(['Night Z', 'MIN', 'USG%'])
  })

  it('puts the real number beside a category z-score, and nowhere it would repeat itself', () => {
    const first = (metric: string, values: 'z' | 'stats') => { const { rows, raw, mark } = buildNightScatter(players, metric, values, ALL, null); return [raw(rows[0]), mark(rows[0])] }
    expect(first('PTS', 'z')).toEqual(['30 PTS', expect.stringMatching(/^[+−]\d+\.\d\d · 30$/)])
    expect(first('FG%', 'z')[0]).toMatch(/^\d+% \d+-\d+$/)
    expect(first('PTS', 'stats')).toEqual([null, '30'])
    expect(first(NIGHT_Z, 'z')[0]).toBeNull()
  })

  it('says whether the fantasy team started him, and nothing for a free agent', () => {
    const lineupOf = (id: string) => nightLineupOf(players.find(row => row.line.player_id === id)!)?.label
    expect(['a', 'b', 'd'].map(lineupOf)).toEqual(['Started', 'Benched', undefined])
  })
})

describe('the player map as a poster', () => {
  const teamOne = players.find(row => row.line.player_id === 'a')!.fantasyTeam!.key

  it('counts the highlighted team against everyone on the map', () => {
    const { rows, average } = buildNightScatter(players, 'PTS', 'stats', ALL, teamOne)
    // Only starters count, as Fantasy Night ranks teams: Team One started a 30 and benched a 10, Team Two started a 10; the night's average is 18.
    expect(posterTeam(rows, average, teamOne, false)).toEqual({ key: teamOne, name: 'Team One', count: 1, average: 30, place: 1, teams: 2, better: 1, basis: 'starters' })
    // Where the lowest number is the best one, the places turn around.
    expect(posterTeam(rows, average, teamOne, true)).toMatchObject({ place: 2, better: 0 })
    // A team that started nobody on the map is counted whole.
    const benched = buildNightScatter(players.filter(row => row.line.player_id !== 'a'), 'PTS', 'stats', ALL, teamOne)
    expect(posterTeam(benched.rows, benched.average, teamOne, false)).toMatchObject({ count: 1, average: 10, basis: 'players', teams: 2 })
    expect(posterTeam(rows, average, null, false)).toBeNull()
    expect(posterTeam(rows, average, 'nobody', false)).toBeNull()
  })

  it('says what the stat is in words', () => {
    expect(describeMapStat(NIGHT_Z, 'z')).toEqual({ name: 'Night Z', about: 'All categories together, as a z-score' })
    expect(describeMapStat('REB', 'z')).toEqual({ name: 'zREB', about: 'Rebounds: z-score, then the real number' })
    expect(describeMapStat('3PM', 'stats')).toEqual({ name: '3PM', about: 'Three-pointers made' })
    expect(describeMapStat('minutes', 'z')).toEqual({ name: 'MIN', about: 'Minutes played' })
  })

  it('writes a message that says which night, which stat, whose players and who is counted', () => {
    const scatter = buildNightScatter(players, 'PTS', 'stats', ALL, teamOne)
    const message = (team: string | null) => nightMapMessage({
      dateLabel: 'Wednesday, Dec 2', stat: describeMapStat('PTS', 'stats'), scatter, who: '4 players · 10+ minutes', url: 'https://x.test/fantasy-night?date=2026-12-02',
      team: posterTeam(scatter.rows, scatter.average, team, false),
    }).split('\n')
    expect(message(teamOne)).toEqual([
      '🏀 *Fantasy Night · Player map* · Wednesday, Dec 2',
      '📊 *PTS* (Points)',
      '👥 *Team One* starters: 30 on average, 1st of 2 teams · 1 of 1 started above the night’s average (18)',
      '🔎 4 players · 10+ minutes',
      '🔗 https://x.test/fantasy-night?date=2026-12-02',
    ])
    expect(message(null)[2]).toBe('🥇 Best: *Player a* (30) · night’s average 18')
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd'])
  })
})
