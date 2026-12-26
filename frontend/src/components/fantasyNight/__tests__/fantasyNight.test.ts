import { describe, expect, it } from 'vitest'
import {
  buildFantasyNight,
  buildNightPlayerRows,
  finishedGamesOnly,
  playersStillPlaying,
  reweighNightRows,
  withPlayersInProgress,
  categoryTone,
  chipName,
  fantasyNightMessage,
  formatCategoryZ,
  formatNightZ,
  nightTone,
  sortNightPlayerRows,
  teamFilterLabel,
  toggleHiddenTeam,
  visibleTeams,
  type NightPlayerFilter,
} from '../fantasyNight'
import type { Player, Team } from '../../../types/api'
import type { SlateLine, SlateValues } from '../../../types/boxScore'

interface LineOptions {
  team?: string | null
  teamName?: string | null
  started?: boolean | null
  slot?: string | null
  fg?: string
  ft?: string
  fg3?: string
}

function line(id: string, stats: Record<string, number>, options: LineOptions = {}): SlateLine {
  const { team = 'ONE', teamName = 'Team One', started = true, slot = started ? 'PG' : 'BE', fg = '', ft = '', fg3 = '' } = options
  return {
    on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
    player_id: id, name: `Player ${id}`, position: 'G', team_abbr: 'LAL', team_logo: '', opponent_abbr: 'UTAH',
    is_home: true, game_id: '1', game_status: 'final', min: String(stats.MIN ?? 0), pts: '', reb: '', ast: '',
    stl: '', blk: '', tov: '', fg, fg3, ft, stats,
    fantasy_team: team, fantasy_team_name: teamName, lineup_slot: slot, started,
  }
}

function slate(players: SlateLine[], categories = ['PTS']): SlateValues {
  return { fantasy_players: {}, date: '2026-12-02', complete: true, games_counted: 3, categories, reverse_categories: [], players }
}

const seasonPlayer = (name: string, pts: number, gp = 10): Player => ({
  player_name: name, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
  stats: { pts: pts * gp, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp, stats: { PTS: pts * gp } },
})
// Half the league at 10 points a game, half at 20: mean 15, spread 5, so
// 30 points is +3, 20 is +1, 15 is 0 and 10 is −1.
const SEASON = Array.from({ length: 300 }, (_, i) => seasonPlayer(`s${i}`, i % 2 ? 20 : 10))

const TEAMS: Team[] = [
  { team_id: 1, team_name: 'Team One', abbrev: 'ONE' },
  { team_id: 2, team_name: 'Team Two', abbrev: 'TWO' },
  { team_id: 3, team_name: 'Team Three', abbrev: 'THR' },
  { team_id: 4, team_name: 'Team Four', abbrev: 'FOU' },
  { team_id: 5, team_name: 'Team Five', abbrev: 'FIV' },
]

const two = { team: 'TWO', teamName: 'Team Two' }
const three = { team: 'THR', teamName: 'Team Three' }
const four = { team: 'FOU', teamName: 'Team Four' }

describe('Fantasy Night player rows', () => {
  const noOwner = { team: null, teamName: null, started: null, slot: null }

  it('includes live and sub-minute players, shares weighted scoring, and uses that night’s roster', () => {
    const values: SlateValues = {
      ...slate([
        line('starter', { MIN: 30, PTS: 30 }),
        { ...line('bench', { MIN: 0, PTS: 2 }, noOwner), played_seconds: 1 },
        { ...line('fa', { MIN: 17, PTS: 20 }, noOwner), game_status: 'live', usg: '19.5%' },
        { ...line('dnp', { MIN: 0, PTS: 0 }), played_seconds: 0 },
      ]),
      fantasy_players: { bench: { fantasy_team_name: null, fantasy_team: 'TWO', lineup_slot: 'BE', started: false } },
    }
    const weights = { PTS: 1.5 }
    const rows = buildNightPlayerRows(values, SEASON, TEAMS, weights)
    expect(rows.map(({ line: row }) => row.player_id)).toEqual(['starter', 'bench', 'fa'])
    expect(rows[0].z).toBe(buildFantasyNight(values, SEASON, TEAMS, weights).teams[0].starters[0].z)
    expect(rows[0].explanation?.categories[0].z).toBeCloseTo(3)
    expect(rows[0].z).toBeCloseTo(4.5)
    expect(rows[1]).toMatchObject({ seconds: 1, lineup: 'bench', fantasyTeam: { name: 'Team Two' } })
    expect(rows[2]).toMatchObject({ ownership: 'fa', usage: 19.5, line: { game_status: 'live' } })
    const sorted = (filter: NightPlayerFilter) =>
      sortNightPlayerRows(rows, filter, { key: 'nightZ', dir: 'desc' }).map(row => row.line.player_id)
    expect(sorted('all')).toEqual(['starter', 'fa', 'bench'])
    expect(sorted('rostered')).toEqual(['starter', 'bench'])
    expect(sorted('starters')).toEqual(['starter'])
    expect(sorted('fa')).toEqual(['fa'])
  })

  it('gives the even Night Z back for a share image made from weighted rows', () => {
    const values = slate([line('a', { MIN: 30, PTS: 30 }), line('b', { MIN: 20, PTS: 5 })])
    const even = buildNightPlayerRows(values, SEASON, TEAMS)
    const weighted = buildNightPlayerRows(values, SEASON, TEAMS, { PTS: 1.5 })
    expect(weighted[0].z).toBeCloseTo(even[0].z * 1.5)
    expect(reweighNightRows(weighted).map(row => row.z)).toEqual(even.map(row => row.z))
  })

  it('sorts unrounded percentages and keeps missing values last in both directions', () => {
    const rows = buildNightPlayerRows(slate([
      { ...line('a', { MIN: 10, PTS: 20 }, { fg: '49-100' }), usg: '0.0%' },
      { ...line('b', { MIN: 20, PTS: 10 }, { fg: '48-97' }), usg: '12.8%' },
      line('c', { MIN: 30, PTS: 30 }, { fg: '0-0' }),
    ], ['FG%', 'PTS']), SEASON, TEAMS)
    const sorted = (key: string, dir: 'asc' | 'desc') =>
      sortNightPlayerRows(rows, 'all', { key, dir }).map(row => row.line.player_id)
    expect(rows.slice(0, 2).map(row => row.stats[0].value)).toEqual(['49%', '49%'])
    expect(sorted('FG%', 'desc')).toEqual(['b', 'a', 'c'])
    expect(sorted('FG%', 'asc')).toEqual(['a', 'b', 'c'])
    expect(sorted('usage', 'desc')).toEqual(['b', 'a', 'c'])
    expect(sorted('usage', 'asc')).toEqual(['a', 'b', 'c'])
    expect(sorted('minutes', 'desc')).toEqual(['c', 'b', 'a'])
  })

  it.each(['FG%', 'FT%'])('breaks equal %s rates by category Z before overall rank', category => {
    const season = SEASON.map((player, index) => {
      const attempts = 10 * player.stats.gp
      const made = (index % 2 ? 6 : 4) * player.stats.gp
      return {
        ...player,
        stats: { ...player.stats, fgm: made, fga: attempts, ftm: made, fta: attempts, fg_percentage: made / attempts, ft_percentage: made / attempts },
      }
    })
    const shootingLine = (id: string, pts: number, made: number, attempts: number) => line(id, {
      MIN: 30, PTS: pts, FGM: made, FGA: attempts, FTM: made, FTA: attempts, [category]: attempts ? made / attempts : 0,
    }, { fg: `${made}-${attempts}`, ft: `${made}-${attempts}` })
    const rows = buildNightPlayerRows(slate([
      shootingLine('one', 50, 1, 1),
      shootingLine('four', 10, 4, 4),
      shootingLine('four-low-rank', 6, 4, 4),
      shootingLine('lower-rate', 20, 8, 9),
      shootingLine('no-attempts', 40, 0, 0),
    ], [category, 'PTS']), season, TEAMS, { [category]: 0 })
    const sortedIds = (dir: 'asc' | 'desc') =>
      sortNightPlayerRows(rows, 'all', { key: category, dir }).map(row => row.line.player_id)
    expect(sortedIds('desc')).toEqual(['four', 'four-low-rank', 'one', 'lower-rate', 'no-attempts'])
    expect(sortedIds('asc')).toEqual(['lower-rate', 'four', 'four-low-rank', 'one', 'no-attempts'])
  })

  it('sorts by the displayed category Z instead of the raw stat and leaves ranks unchanged', () => {
    const season = SEASON.map((player, index) => ({
      ...player,
      stats: { ...player.stats, stats: { ...player.stats.stats, TO: (index % 2 ? 3 : 1) * player.stats.gp } },
    }))
    const values = {
      ...slate([
        line('low', { MIN: 30, TO: 0 }),
        line('high', { MIN: 30, TO: 4 }),
        line('missing', { MIN: 30 }),
      ], ['TO']),
      reverse_categories: ['TO'],
    }
    const rows = buildNightPlayerRows(values, season, TEAMS)
    const sort = { key: 'TO', dir: 'desc' } as const
    const order = (sorted: ReturnType<typeof sortNightPlayerRows>) => sorted.map(row => row.line.player_id)
    const raw = sortNightPlayerRows(rows, 'all', sort, 'stats')
    const z = sortNightPlayerRows(rows, 'all', sort, 'z')
    expect(order(raw)).toEqual(['high', 'low', 'missing'])
    expect(order(z)).toEqual(['low', 'high', 'missing'])
    expect(z[0].rank).toBe(raw[1].rank)
    expect(sortNightPlayerRows(rows, 'all', { ...sort, dir: 'asc' }, 'z').at(-1)?.line.player_id).toBe('missing')
  })

  it('does not present missing roster data as free agents', () => {
    const values = { ...slate([line('a', { MIN: 10, PTS: 20 }, noOwner)]), fantasy_players: {} }
    const rows = buildNightPlayerRows(values, SEASON, TEAMS)
    expect(rows[0]).toMatchObject({ ownership: 'unknown', fantasyTeam: null })
    expect(sortNightPlayerRows(rows, 'rostered', { key: 'nightZ', dir: 'desc' })).toEqual([])
    expect(sortNightPlayerRows(rows, 'fa', { key: 'nightZ', dir: 'desc' })).toEqual([])
  })
})

describe('buildFantasyNight', () => {
  const night = buildFantasyNight(slate([
    line('a', { MIN: 30, PTS: 30 }),
    line('b', { MIN: 30, PTS: 10 }),
    line('c', { MIN: 20, PTS: 20 }, { started: false }),
    line('d', { MIN: 25, PTS: 15 }, two),
    line('e', { MIN: 25, PTS: 15 }, { ...three }),
    line('f', { MIN: 25, PTS: 25 }, { ...three }),
    line('g', { MIN: 25, PTS: 30 }, { ...four, started: false }),
    line('h', { MIN: 0, PTS: 0 }, { ...four }),
    line('fa', { MIN: 30, PTS: 40 }, { team: null, teamName: null, started: null }),
  ]), SEASON, TEAMS)

  it('ranks teams by the mean Night Z of their starters, ties sharing a rank', () => {
    expect(night.teams.map(team => [team.name, team.rank, team.tied, team.avg])).toEqual([
      ['Team One', 1, true, 1],
      ['Team Three', 1, true, 1],
      ['Team Two', 3, false, 0],
      ['Team Four', null, false, null],
    ])
    // Equal averages: the team that started more players comes first.
    expect(night.teams[0].starters).toHaveLength(2)
  })

  it('ranks on the exact average: two teams that round alike are not tied', () => {
    // +3.03 against +3.026: both show "+3.03", but the first leads. Ranking on
    // the rounded number called them tied and put the larger team first.
    const close = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 30.15 }),
      line('e', { MIN: 30, PTS: 30.13 }, three),
      line('f', { MIN: 30, PTS: 30.13 }, three),
    ]), SEASON, TEAMS)
    expect(close.teams.map(team => [team.name, team.rank, team.tied, team.avg])).toEqual([
      ['Team One', 1, false, 3.03],
      ['Team Three', 2, false, 3.03],
    ])
  })

  it('marks the lowest rank, and only when it is not also the best', () => {
    expect(night.teams.map(team => team.last)).toEqual([false, false, true, false])
  })

  it('keeps the bench out of the average and gives it its own', () => {
    const one = night.teams[0]
    expect(one.starters.map(p => p.line.player_id)).toEqual(['a', 'b'])
    expect(one.bench.map(p => p.line.player_id)).toEqual(['c'])
    expect(one.benchAvg).toBe(1)
  })

  it('combines only starters, weighting shooting percentages by attempts in both views', () => {
    const board = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 11, FGM: 1, FGA: 1, FTM: 0, FTA: 0 }),
      line('b', { MIN: 30, PTS: 24, FGM: 4, FGA: 9, FTM: 0, FTA: 0 }),
      line('bench', { MIN: 30, PTS: 40, FGM: 10, FGA: 10, FTM: 8, FTA: 8 }, { started: false }),
      line('dnp', { MIN: 0, PTS: 0 }),
    ], ['PTS', 'FG%', 'FT%']), SEASON, TEAMS, { PTS: 0 })

    expect(board.teams[0].starterTotals).toEqual({
      players: 2,
      categories: { PTS: 35, 'FG%': 0.5, 'FT%': 0 },
      averages: { PTS: 17.5, 'FG%': 0.5, 'FT%': null },
      shooting: { 'FG%': { made: 5, att: 10 }, 'FT%': { made: 0, att: 0 } },
    })
  })

  it('puts a team whose only players were on the bench last, unranked', () => {
    const benchOnly = night.teams[3]
    expect(benchOnly.starters).toEqual([])
    expect(benchOnly.starterTotals).toBeNull()
    expect(benchOnly.bench.map(p => [p.line.player_id, p.z, p.lineup])).toEqual([['g', 3, 'bench']])
  })

  it('leaves out free agents and players who did not log a minute', () => {
    expect(night.playerCount).toBe(7)
    expect(night.rankedCount).toBe(3)
    const ids = night.teams.flatMap(team => [...team.starters, ...team.bench]).map(p => p.line.player_id)
    expect(ids).not.toContain('fa')
    expect(ids).not.toContain('h')
  })

  it('lists the league teams with no player on the floor', () => {
    expect(night.idle.map(team => team.name)).toEqual(['Team Five'])
    expect(night.allTeams.map(team => team.key)).toEqual(['t1', 't2', 't3', 't4', 't5'])
  })

  it('matches a team by name when the list has no short code, and keeps a team the list does not know', () => {
    const out = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 30 }, { team: 'XX', teamName: 'Team Two' }),
      line('b', { MIN: 30, PTS: 20 }, { team: 'NEW', teamName: 'New Team' }),
    ]), SEASON, [{ team_id: 2, team_name: 'Team Two' }])
    expect(out.teams.map(team => [team.key, team.name, team.teamId])).toEqual([
      ['t2', 'Team Two', 2],
      ['aNEW', 'New Team', null],
    ])
    expect(out.allTeams.map(team => team.key)).toEqual(['t2', 'aNEW'])
  })

  it('labels IR and an unknown slot, both outside the average', () => {
    const out = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 20 }),
      line('b', { MIN: 10, PTS: 10 }, { started: false, slot: 'IR' }),
      line('c', { MIN: 10, PTS: 10 }, { started: null, slot: null }),
    ]), SEASON, TEAMS)
    expect(out.teams[0].bench.map(p => p.lineup).sort()).toEqual(['ir', 'unknown'])
    expect(out.teams[0].avg).toBe(1)
  })
})

describe('stat cells', () => {
  it('shows every category in the app order, shooting as % with makes-attempts and the category Z', () => {
    const night = buildFantasyNight(
      slate([line('a', { MIN: 30, PTS: 24, REB: 0, '3PM': 3, 'FG%': 0.5, FGM: 8, FGA: 16, 'FT%': 0, FTM: 0, FTA: 0 }, { fg: '8-16', ft: '0-0', fg3: '3-7' })],
        ['PTS', 'REB', '3PM', 'FT%', 'FG%']),
      SEASON,
      TEAMS,
    )
    const cells = night.teams[0].starters[0].stats
    expect(night.categories).toEqual(['FG%', 'FT%', '3PM', 'REB', 'PTS'])
    expect(cells.map(c => [c.label, c.value, c.sub, c.empty])).toEqual([
      ['FG%', '50%', '8-16', false],
      ['FT%', '—', '0-0', true],
      ['3PM', '3', '3-7', false],
      ['REB', '0', null, true],
      ['PTS', '24', null, false],
    ])
    const mean = cells.reduce((sum, c) => sum + (c.z ?? 0), 0) / cells.length
    expect(mean).toBeCloseTo(night.teams[0].starters[0].z, 10)
  })
})

describe('category weights', () => {
  // Half the league at 10 points and 4 boards a game, half at 20 and 8:
  // points are mean 15, spread 5; boards mean 6, spread 2.
  const seasonTwo = (name: string, high: boolean, gp = 10): Player => {
    const pts = high ? 20 : 10
    const reb = high ? 8 : 4
    return {
      player_name: name, pro_team: 'LAL', positions: ['G'], team_id: 0, status: 'FREEAGENT',
      stats: { pts: pts * gp, reb: reb * gp, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 30 * gp, gp, stats: { PTS: pts * gp, REB: reb * gp } },
    }
  }
  const season = Array.from({ length: 300 }, (_, i) => seasonTwo(`s${i}`, i % 2 === 1))
  // a: PTS +3, REB 0. d: PTS 0, REB +2.
  const values = slate([
    line('a', { MIN: 30, PTS: 30, REB: 6 }),
    line('d', { MIN: 30, PTS: 15, REB: 10 }, two),
  ], ['PTS', 'REB'])

  const avgs = (weights?: Record<string, number>) =>
    buildFantasyNight(values, season, TEAMS, weights).teams.map(team => [team.name, team.rank, team.avg])

  it('scores each category Z times its weight, over the category count', () => {
    expect(avgs()).toEqual([['Team One', 1, 1.5], ['Team Two', 2, 1]])
    expect(avgs({ PTS: 1, REB: 1 })).toEqual(avgs())
    expect(avgs({ PTS: 0, REB: 1 })).toEqual([['Team Two', 1, 1], ['Team One', 2, 0]])
    expect(avgs({ PTS: 1, REB: 2 })).toEqual([['Team Two', 1, 2], ['Team One', 2, 1.5]])
  })

  it('counts a category the weights leave out at 1', () => {
    expect(avgs({ REB: 2 })).toEqual(avgs({ PTS: 1, REB: 2 }))
  })

  it('breaks a team average down by category: the starters\' mean Z, before the weight', () => {
    const board = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 30, REB: 6 }),
      line('b', { MIN: 30, PTS: 20, REB: 10 }),
      line('c', { MIN: 30, PTS: 10, REB: 2 }, { started: false }),
      line('g', { MIN: 30, PTS: 30, REB: 6 }, { ...four, started: false }),
    ], ['PTS', 'REB']), season, TEAMS, { PTS: 0, REB: 1.5 })
    expect(board.teams[0].stats).toEqual([
      { category: 'REB', label: 'REB', z: 1, weight: 1.5, lowerIsBetter: false },
      { category: 'PTS', label: 'PTS', z: 2, weight: 0, lowerIsBetter: false },
    ])
    // No starter: nothing to average.
    expect(board.teams[1].stats.map(stat => stat.z)).toEqual([null, null])
  })

  it('keeps each stat cell on its own Z and carries its weight', () => {
    const player = buildFantasyNight(values, season, TEAMS, { PTS: 0, REB: 1.5 }).teams[1].starters[0]
    expect(player.stats.map(c => [c.category, c.z, c.weight])).toEqual([['REB', 0, 1.5], ['PTS', 3, 0]])
    expect(player.z).toBe(0)
  })
})

describe('visibleTeams', () => {
  const night = buildFantasyNight(slate([
    line('a', { MIN: 30, PTS: 30 }),
    line('d', { MIN: 25, PTS: 20 }, two),
    line('g', { MIN: 25, PTS: 30 }, { ...four, started: false }),
  ]), SEASON, TEAMS)

  it('drops the teams the filter unticked', () => {
    expect(visibleTeams(night, ['t1'], false).map(team => team.key)).toEqual(['t2', 't4'])
  })

  it('drops bench-only teams when only starters show', () => {
    expect(visibleTeams(night, [], true).map(team => team.key)).toEqual(['t1', 't2'])
  })
})

describe('team filter', () => {
  const options = [
    { key: 't1', name: 'Team One', teamId: 1 },
    { key: 't2', name: 'Team Two', teamId: 2 },
    { key: 't3', name: 'Team Three', teamId: 3 },
  ]

  it('names what is ticked', () => {
    expect(teamFilterLabel(options, [])).toBe('All teams')
    expect(teamFilterLabel(options, ['t1'])).toBe('2 of 3 teams')
    expect(teamFilterLabel(options, ['t1', 't3'])).toBe('Team Two')
    expect(teamFilterLabel(options, ['t1', 't2', 't3'])).toBe('No teams')
    // A key left over from another season does not count.
    expect(teamFilterLabel(options, ['t9'])).toBe('All teams')
  })

  it('ticks and unticks one team', () => {
    expect(toggleHiddenTeam([], 't2')).toEqual(['t2'])
    expect(toggleHiddenTeam(['t1', 't2'], 't1')).toEqual(['t2'])
  })
})

describe('formatting', () => {
  it('signs Night Z with a true minus and no negative zero', () => {
    expect(formatNightZ(1.234)).toBe('+1.23')
    expect(formatNightZ(-0.4)).toBe('−0.40')
    expect(formatNightZ(-0.001)).toBe('0.00')
  })

  it('drops to one decimal from ±10 in a category cell', () => {
    expect(formatCategoryZ(9.851)).toBe('+9.85')
    expect(formatCategoryZ(-12.34)).toBe('−12.3')
  })

  it('steps Night Z and category Z the way the page colours them', () => {
    expect([2, 0.5, 0.49, -0.49, -0.5, -2].map(nightTone)).toEqual(['great', 'good', 'even', 'even', 'poor', 'awful'])
    expect([2, 0.5, 0.2, -0.5, -2, null].map(categoryTone)).toEqual(['great', 'up', 'flat', 'down', 'awful', 'flat'])
  })

  it('shortens a name for a poster chip', () => {
    expect(chipName('Nikola Jokić')).toBe('N. Jokić')
    expect(chipName('Jaren Jackson Jr.')).toBe('J. Jackson Jr.')
    expect(chipName('Shai Gilgeous-Alexander')).toBe('S. Gilgeous-Alexander')
    expect(chipName('Nene')).toBe('Nene')
  })

  it('writes the share message: best and worst starters and the link', () => {
    const night = buildFantasyNight(slate([
      line('a', { MIN: 30, PTS: 30 }),
      line('d', { MIN: 25, PTS: 10 }, two),
    ]), SEASON, TEAMS)
    expect(fantasyNightMessage('Wednesday, Dec 2', night.teams, 'https://x.test/fantasy-night?date=2026-12-02')).toBe([
      '🏀 *Fantasy Night* · Wednesday, Dec 2',
      '🏆 Best starters: *Team One* (+3.00)',
      '🧊 Worst starters: *Team Two* (−1.00)',
      '🔗 https://x.test/fantasy-night?date=2026-12-02',
    ].join('\n'))
  })
})

describe('games in progress', () => {
  const live = (id: string, stats: Record<string, number>, options: LineOptions = {}) => ({ ...line(id, stats, options), game_status: 'live' as const })
  const values = slate([
    line('a', { MIN: 30, PTS: 30 }),
    live('b', { MIN: 20, PTS: 10 }),
    live('c', { MIN: 0, PTS: 0 }),
    live('fa', { MIN: 25, PTS: 12 }, { team: null, teamName: null, started: null }),
  ])

  it('leaves out the lines of games that have not finished', () => {
    expect(finishedGamesOnly(values).players.map(p => p.player_id)).toEqual(['a'])
    const board = buildFantasyNight(finishedGamesOnly(values), SEASON, TEAMS)
    expect(board.teams[0].starters.map(p => p.line.player_id)).toEqual(['a'])
  })

  it('counts the rostered players on the floor in those games', () => {
    expect(playersStillPlaying(values)).toBe(1)
  })

  it('puts the players still in a game back on show, out of the average and the ranks', () => {
    const all = slate([
      line('a', { MIN: 30, PTS: 30 }),
      live('b', { MIN: 20, PTS: 10 }),
      live('d', { MIN: 20, PTS: 20 }, two),
    ])
    const counted = buildFantasyNight(finishedGamesOnly(all), SEASON, TEAMS)
    const board = withPlayersInProgress(counted, buildFantasyNight(all, SEASON, TEAMS))
    const [one, second] = board.teams
    expect(one).toMatchObject({ key: counted.teams[0].key, rank: 1, avg: counted.teams[0].avg })
    expect(one.starters.map(p => p.line.player_id)).toEqual(['a'])
    expect(one.playing?.map(p => p.line.player_id)).toEqual(['b'])
    // Team Two has only a live player: on the list, unranked, and no longer idle.
    expect(second).toMatchObject({ name: 'Team Two', rank: null, avg: null, starters: [], bench: [] })
    expect(second.playing?.map(p => p.line.player_id)).toEqual(['d'])
    expect(board.idle.map(team => team.name)).not.toContain('Team Two')
    expect(board.rankedCount).toBe(counted.rankedCount)
  })

  it('leaves a night with every game over as it is', () => {
    const night = buildFantasyNight(finishedGamesOnly(values), SEASON, TEAMS)
    expect(withPlayersInProgress(night, night)).toBe(night)
  })
})
