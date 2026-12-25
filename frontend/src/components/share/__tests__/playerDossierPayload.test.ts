import { describe, expect, it } from 'vitest'
import type { NbaPlayerBio, NbaPlayerStatsResponse, Player, PlayerGameLogGame } from '../../../types/api'
import { buildPlayerDossier, playerDossierContentKey, shortGameDay, trendLegs, windowCategories, type BuildPlayerDossierInput } from '../playerDossierPayload'
import { playerShareMessage } from '../playerShareMessage'

const CATS = ['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'TO', 'PTS']

function guy(id: number, pts: number): Player {
  const gp = 10
  return {
    player_id: id,
    player_name: `Player ${id}`,
    pro_team: 'OKC',
    positions: id === 3 ? ['PG', 'SG'] : ['PG'],
    team_id: 1,
    status: id === 3 ? 'ONTEAM' : 'FREEAGENT',
    fantasy_team_name: id === 3 ? 'Brick City' : null,
    stats: {
      pts: pts * gp, reb: 5 * gp, ast: 5 * gp, stl: gp, blk: gp, three_pm: gp,
      fg_percentage: 0.5, ft_percentage: 0.8,
      fgm: 8 * gp, fga: 16 * gp, ftm: 4 * gp, fta: 5 * gp,
      minutes: 30 * gp, gp,
    },
  }
}

function line(pts: number): NbaPlayerStatsResponse {
  const averages = {
    pts, reb: 5, ast: 5, stl: 1, blk: 1, three_pm: 1,
    fg_percentage: 0.5, ft_percentage: 0.8,
    fgm: 8, fga: 16, ftm: 4, fta: 5,
    minutes: 34, gp: 10, usg_pct: null, stats: null,
  }
  return { player_id: 3, has_data: true, actual_start: null, actual_end: null, totals: { ...averages, pts: pts * 10 }, averages }
}

const bio: NbaPlayerBio = {
  id: '3',
  display_name: 'Shai Gilgeous-Alexander',
  team: 'Oklahoma City Thunder',
  team_abbr: 'OKC',
  conference: 'West',
  division: 'Northwest',
  position: 'Guard',
  photo_url: null,
  height: '6\' 6"',
  nationality: 'Canada',
  age: 27,
  jersey_number: '2',
}

const game: PlayerGameLogGame = {
  usg: null, fantasy: null, stats: {},
  game_id: 'g1', season: '2026', game_date: '2026-11-20', opponent: 'DEN', is_home: true,
  team_pts: 120, opp_pts: 110, minutes: 36, pts: 40, reb: 6, ast: 8, stl: 2, blk: 1, tov: 2,
  fg3m: 2, fg3a: 5, fgm: 14, fga: 24, ftm: 10, fta: 11, plus_minus: 12,
}

function input(): BuildPlayerDossierInput {
  const players = [guy(1, 10), guy(2, 20), guy(3, 30)]
  return {
    playerId: '3',
    bio,
    fantasy: players[2],
    periods: [
      { key: 'season', stats: line(30), players, categories: CATS, reverseCategories: ['TO'] },
      { key: 'last_7', stats: line(40), players, categories: null, reverseCategories: null },
      { key: 'last_15', stats: line(20), players, categories: null, reverseCategories: null },
      { key: 'last_30', stats: line(25), players, categories: null, reverseCategories: null },
    ],
    games: [game],
  }
}

function dossier() {
  return buildPlayerDossier(input())
}

describe('player dossier payload', () => {
  it('drops turnovers from the window categories', () => {
    expect(windowCategories(CATS)).toEqual(['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
  })

  it('puts rank and z on every window, longest first, with each stat average in the rows', () => {
    const card = dossier()
    expect(card.windows.map((row) => row.cat)).toEqual(['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
    const fg = card.windows.find((row) => row.cat === 'FG%')
    expect(fg?.cells.every((cell) => cell.detail === '8.0/16.0')).toBe(true)
    expect(card.windows.find((row) => row.cat === 'FT%')?.cells[0].detail).toBe('4.0/5.0')
    expect(card.windows.find((row) => row.cat === 'PTS')?.cells[0].detail ?? null).toBeNull()
    const pts = card.windows.find((row) => row.cat === 'PTS')
    expect(pts?.cells.map((cell) => cell.value)).toEqual(['30.0', '25.0', '20.0', '40.0'])   // season, 30, 15, 7
    expect(pts?.cells.every((cell) => (cell.z ?? 0) > 0.5)).toBe(true)
    expect(card.periods.map((period) => period.key)).toEqual(['season', 'last_30', 'last_15', 'last_7'])
    expect(card.periods.map((period) => period.rank)).toEqual([1, 1, 1, 1])
    expect(card.periods[0].totalZ).not.toBeNull()
    expect(card.teamLine).toBe('Oklahoma City Thunder (OKC) · PG/SG · #2')
    expect(card.heroRank).toBe('#1')
    expect(card.rosterLabel).toBe('Rostered by Brick City')
  })

  it('counts ranks, totals and game z by the weights it is given, and keeps each stat z', () => {
    const even = dossier()
    const pointsOnly = { 'FG%': 0, 'FT%': 0, '3PM': 0, REB: 0, AST: 0, STL: 0, BLK: 0, TO: 0, PTS: 2 }
    const weighted = buildPlayerDossier({ ...input(), weights: pointsOnly })
    expect(even.weights).toBeUndefined()
    expect(weighted.weights).toEqual(pointsOnly)
    // Points are all that tells these players apart, so doubling them doubles the total.
    expect(weighted.heroZValue).toBeCloseTo((even.heroZValue ?? 0) * 2)
    expect(weighted.games[0].z).not.toBeCloseTo(even.games[0].z)
    expect(weighted.windows).toEqual(even.windows)
    expect(playerDossierContentKey(weighted)).not.toBe(playerDossierContentKey(even))
  })

  it('scores the last games as z and lists every category on a stint', () => {
    const card = dossier()
    expect(card.games).toHaveLength(1)
    expect(card.games[0].z).toBeGreaterThan(0)
  })

  it('dates every game and names its opponent', () => {
    const away = { ...game, game_id: 'g0', game_date: '2026-11-02T00:00:00', opponent: 'BOS', is_home: false }
    const sat = { ...game, game_id: 'gx', game_date: '2026-11-25', minutes: 0 }
    const card = buildPlayerDossier({ ...input(), games: [game, sat, away] })
    expect(card.games.map((g) => [g.label, g.matchup])).toEqual([['Nov 2', '@BOS'], ['Nov 20', 'vs DEN']])
    expect(card.gamesRange).toBe('Nov 2 – Nov 20')
    expect(card.asOf).toBe('Nov 20')
    expect(shortGameDay('2026-01-09')).toBe('Jan 9')
    expect(shortGameDay('soon')).toBe('soon')
    const none = buildPlayerDossier({ ...input(), games: null })
    expect([none.gamesRange, none.asOf]).toEqual(['', ''])
  })

  it('charts every stat as a 5-game moving average over the season, with the league average as the baseline', () => {
    const lastYear = { ...game, game_id: 'gp', game_date: '2025-12-01', season: '2025', pts: 99, usg: 50 }
    const sat = { ...game, game_id: 'gx', game_date: '2026-10-04', minutes: 0, usg: null }
    // Seven games this season: 10, 20, 30, 40, 50, 60 and 70 points, on 10 / 20 shooting but for a 2-of-20 fifth night.
    const run = [10, 20, 30, 40, 50, 60, 70].map((pts, i) => ({
      ...game, game_id: `r${i}`, game_date: `2026-10-${String(i * 2 + 1).padStart(2, '0')}`, pts, reb: i, minutes: 30 + i, usg: 20 + i,
      fgm: i === 4 ? 2 : 10, fga: 20, ftm: 0, fta: 0,
    }))
    const card = buildPlayerDossier({ ...input(), games: [lastYear, ...run, sat] })
    // FT%: not a free throw all season, so nothing to chart.
    expect(card.trends.map((row) => row.cat)).toEqual(['FG%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS', 'MIN', 'USG'])
    const by = Object.fromEntries(card.trends.map((row) => [row.cat, row]))
    // A point a game: his first games average what he has played so far, then the five games ending there.
    expect(by.PTS.values).toEqual([10, 15, 20, 25, 30, 40, 50])
    expect(by.REB.values).toEqual([0, 0.5, 1, 1.5, 2, 3, 4])
    expect(by.MIN.values).toEqual([30, 30.5, 31, 31.5, 32, 33, 34])
    expect(by.USG.values).toEqual([20, 20.5, 21, 21.5, 22, 23, 24])
    // The big number stays the season average, not the last five.
    expect(by.PTS.recent).toBe('40.0')
    expect(by.PTS.level).toBe(40)
    expect(by.PTS.league).toBeCloseTo(20, 6)                    // the pool scores 10 / 20 / 30 a game
    expect(by.PTS.delta).toBeCloseTo(20, 6)
    expect(by.PTS.z).toBeGreaterThan(0.5)
    expect([by.MIN.z, by.USG.z]).toEqual([null, null])
    expect(by.MIN.league).toBeCloseTo(30, 6)
    expect(by.USG.league).toBe(20)
    // A percentage: makes over attempts across the five games, never a mean of nightly rates.
    expect(by['FG%'].values).toHaveLength(7)
    by['FG%'].values.slice(0, 4).forEach((value) => expect(value).toBeCloseTo(50, 6))
    by['FG%'].values.slice(4).forEach((value) => expect(value).toBeCloseTo(42, 6))   // 42 of 100 in every run that holds the cold night
    expect(by['FG%'].recent).toBe('44.3%')                      // 62 of 140 on the season
    expect(by['FG%'].league).toBeCloseTo(50, 6)
    expect(by['FG%'].delta).toBeCloseTo(-5.71, 1)               // in points
    expect(by['FG%'].percent).toBe(true)
    expect([card.seasonGames, card.seasonRange]).toEqual([7, 'Oct 1 – Oct 13'])   // last season's game is not this season's
    // A game with nothing to measure holds the last value, so every stat has a point a game.
    const gaps = run.map((g, i) => ({ ...g, ftm: i === 2 ? 3 : 0, fta: i === 2 ? 4 : 0, usg: i === 0 || i === 3 ? null : g.usg }))
    const held = Object.fromEntries(buildPlayerDossier({ ...input(), games: gaps }).trends.map((row) => [row.cat, row]))
    expect(held['FT%'].values).toHaveLength(7)
    held['FT%'].values.forEach((value) => expect(value).toBeCloseTo(75, 6))   // 3 of 4 in every run that holds that night, and held around it
    expect(held.USG.values[0]).toBe(21)                                      // his first night takes his first measured one
    expect(held.USG.values.slice(1, 4)).toEqual([21, 21.5, 21.5])            // a night with no usage holds the last value
    expect(held.USG.values[6]).toBeCloseTo(23.6, 6)                          // 21, 22, 24, 25 and 26: his last five measured
    expect(held.USG.recent).toBe('23.6')                                     // the season average counts measured nights only
    // One game is one point, and one point is not a trend; two make a line.
    expect(buildPlayerDossier({ ...input(), games: run.slice(0, 1) }).trends).toEqual([])
    expect(buildPlayerDossier({ ...input(), games: run.slice(0, 2) }).trends.find((row) => row.cat === 'PTS')?.values).toEqual([10, 15])
    const six = buildPlayerDossier({ ...input(), games: run.slice(0, 6) })
    expect(six.trends.find((row) => row.cat === 'PTS')?.values).toEqual([10, 15, 20, 25, 30, 40])
    // The points line up with the games, so the band under them can too.
    expect(six.owners).toHaveLength(6)
    expect(playerDossierContentKey(card)).not.toBe(playerDossierContentKey(six))
  })

  it('splits a trend line into rising and falling legs, ignoring wobbles', () => {
    const dirs = (values: number[]) => trendLegs(values).map((leg) => [leg.from, leg.to, leg.dir])
    // A climb with small dips is one green leg, not a flicker of green and red.
    expect(dirs([10, 12, 11.5, 14, 13.6, 16, 15.5, 20])).toEqual([[0, 7, 1]])
    // A real turn is dated at the peak, not where it was confirmed.
    expect(dirs([10, 14, 18, 20, 19.5, 17, 13, 12])).toEqual([[0, 3, 1], [3, 7, -1]])
    // Down, up, down: three legs, each starting where the last one ended.
    expect(dirs([20, 15, 10, 12, 16, 21, 19, 14])).toEqual([[0, 2, -1], [2, 5, 1], [5, 7, -1]])
    // It opens by wobbling, then falls: the first leg ends on the high it fell from.
    expect(dirs([10, 10.5, 10.2, 6, 4])).toEqual([[0, 1, 1], [1, 4, -1]])
    // A late dip too small to be a turn stays in the rising leg.
    expect(dirs([10, 20, 30, 29])).toEqual([[0, 3, 1]])
    expect(dirs([5, 5, 5])).toEqual([[0, 2, 0]])
    expect(dirs([3, 4])).toEqual([[0, 1, 1]])
    expect(dirs([7])).toEqual([])
    // Every point belongs to a leg, end to end.
    const legs = trendLegs([3, 9, 2, 8, 1, 7, 7, 6, 12])
    expect(legs[0].from).toBe(0)
    expect(legs[legs.length - 1].to).toBe(8)
    legs.slice(1).forEach((leg, index) => expect(leg.from).toBe(legs[index].to))
  })

  it('records the fantasy team that held him at every game', () => {
    const held = (abbr: string | null, name: string | null) => (abbr ? { fantasy_team: abbr, fantasy_team_name: name, lineup_slot: 'PF', started: true } : null)
    const log = [['2026-10-21', 'LA', 'DORELIT'], ['2026-10-28', 'HHT', 'Trust the process'], ['2026-11-02', null, null], ['2026-11-09', 'LA', 'DORELIT']]
      .map(([day, abbr, name], i) => ({ ...game, game_id: `o${i}`, game_date: day as string, fantasy: held(abbr, name) }))
    const card = buildPlayerDossier({ ...input(), games: log })
    expect(card.owners).toEqual(['LA', 'HHT', null, 'LA'])
    expect(card.ownerTeams).toEqual([{ abbr: 'LA', name: 'DORELIT' }, { abbr: 'HHT', name: 'Trust the process' }])   // in the order he reached them
    expect(card.games.map((g) => g.owner)).toEqual(['LA', 'HHT', null, 'LA'])
    // Where his team had him that night: its lineup, its bench or its injured list; nothing as a free agent.
    const slots = log.map((g, i) => (g.fantasy ? { ...g, fantasy: { ...g.fantasy, started: i !== 1, lineup_slot: i === 3 ? 'IR' : i === 1 ? 'BE' : 'PF' } } : g))
    expect(buildPlayerDossier({ ...input(), games: slots }).games.map((g) => g.lineup)).toEqual(['started', 'bench', null, 'ir'])
    const moved = buildPlayerDossier({ ...input(), games: log.map((g, i) => (i === 3 ? { ...g, fantasy: held('MT', 'Machlins team') } : g)) })
    expect(playerDossierContentKey(moved)).not.toBe(playerDossierContentKey(card))
    expect(dossier().ownerTeams).toEqual([])                    // a log with no roster data: nothing to draw
  })

  it('keeps a suffix with the surname', () => {
    const named = (display_name: string) => {
      const card = buildPlayerDossier({ ...input(), bio: { ...bio, display_name } })
      return [card.nameLead, card.nameTail]
    }
    expect(named('Kelly Oubre Jr.')).toEqual(['Kelly', 'Oubre Jr.'])
    expect(named('Jaime Jaquez Jr.')).toEqual(['Jaime', 'Jaquez Jr.'])
    expect(named('Robert Williams III')).toEqual(['Robert', 'Williams III'])
    expect(named('Shai Gilgeous-Alexander')).toEqual(['Shai', 'Gilgeous-Alexander'])
    expect(named('Karl-Anthony Towns')).toEqual(['Karl-Anthony', 'Towns'])
    expect(named('Nene')).toEqual(['Nene', ''])
  })

  it('counts the games played in every window', () => {
    const base = input()
    const periods = base.periods.map((period) => (
      period.key === 'last_7' ? { ...period, stats: { ...line(40), averages: { ...line(40).averages, gp: 3 } } }
        : period.key === 'last_30' ? { ...period, stats: null }
          : period
    ))
    const card = buildPlayerDossier({ ...base, periods })
    expect(card.periods.map((period) => period.gp)).toEqual([10, null, 10, 3])
    expect(playerDossierContentKey(card)).not.toBe(playerDossierContentKey(dossier()))
  })

  it('splits the hero rank into its pool and position ranks', () => {
    const card = dossier()
    expect(card.heroPool).toBe('of 3')
    expect(card.positionRanks.length).toBeGreaterThan(0)
    expect(card.positionRanks.every((rank) => /^#\d+ [A-Z]+$/.test(rank))).toBe(true)
    expect(card.heroZValue).toBeGreaterThan(0)
  })

  it('has a short share message', () => {
    const card = dossier()
    expect(playerShareMessage(card, 'https://example.test/player/3')).toBe(
      'Shai Gilgeous-Alexander #1 · Z ' + card.heroZ + '\nRostered by Brick City\nhttps://example.test/player/3',
    )
  })
})
