import { describe, expect, it } from 'vitest'
import type { NbaPlayerBio, NbaPlayerStatsResponse, Player, PlayerGameLogGame } from '../../../types/api'
import { buildPlayerDossier, playerDossierContentKey, shortGameDay, windowCategories, type BuildPlayerDossierInput } from '../playerDossierPayload'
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
    minutes: 34, gp: 10,
  }
  return { player_id: 3, has_data: true, totals: { ...averages, pts: pts * 10 }, averages }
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

  it('charts every stat as his running average over the season, with the league average as the baseline', () => {
    const older = { ...game, game_id: 'g0', game_date: '2026-11-10', pts: 10, reb: 4, minutes: 30, usg: 28, fgm: 4, fga: 16, ftm: 0, fta: 0 }
    const sat = { ...game, game_id: 'gx', game_date: '2026-11-15', minutes: 0, usg: null }
    const lastYear = { ...game, game_id: 'gp', game_date: '2025-12-01', season: '2025', pts: 99, usg: 50 }
    const many = Array.from({ length: 20 }, (_, i) => ({ ...game, game_id: `m${i}`, game_date: `2026-10-${String(i + 1).padStart(2, '0')}`, pts: 20 }))
    const card = buildPlayerDossier({ ...input(), games: [lastYear, older, sat, { ...game, usg: 34 }] })
    // FT%: his first game had no free throws, so its running rate has one point: not a trend.
    expect(card.trends.map((row) => row.cat)).toEqual(['FG%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS', 'MIN', 'USG'])
    const by = Object.fromEntries(card.trends.map((row) => [row.cat, row]))
    // Each point is his average through that game; the night he sat is left out.
    expect(by.PTS.values).toEqual([10, 25])                     // 10, then (10 + 40) / 2
    expect(by.PTS.recent).toBe('25.0')                          // the last point is the season average
    expect(by.PTS.level).toBe(25)
    expect(by.PTS.league).toBeCloseTo(20, 6)                    // the pool scores 10 / 20 / 30 a game
    expect(by.PTS.delta).toBeCloseTo(5, 6)
    expect(by.PTS.z).toBeGreaterThan(0.5)                       // his season z: 30 a game in a 10 / 20 / 30 pool
    expect([by.MIN.z, by.USG.z]).toEqual([null, null])
    expect(by.REB.values).toEqual([4, 5])
    expect(by.REB.league).toBeCloseTo(5, 6)
    // A percentage: makes over attempts so far, never a mean of nightly rates.
    expect(by['FG%'].values[0]).toBeCloseTo(25, 6)              // 4 of 16
    expect(by['FG%'].values[1]).toBeCloseTo(45, 6)              // 18 of 40, not the mean of 25 and 58.3
    expect(by['FG%'].recent).toBe('45.0%')
    expect(by['FG%'].league).toBeCloseTo(50, 6)
    expect(by['FG%'].delta).toBeCloseTo(-5, 6)                  // in points
    expect(by['FG%'].percent).toBe(true)
    expect(Math.abs(by['FG%'].z ?? 1)).toBeLessThan(0.05)
    expect(by.MIN.values).toEqual([30, 33])
    expect(by.MIN.league).toBeCloseTo(30, 6)
    expect(by.USG.values).toEqual([28, 31])
    expect(by.USG.league).toBe(20)
    expect([card.seasonGames, card.seasonRange]).toEqual([2, 'Nov 10 – Nov 20'])   // last season's game is not this season's
    // The whole season, not only the 15 games of the chart above; a steady 20 a game is a flat line.
    const full = buildPlayerDossier({ ...input(), games: [...many, game] })
    expect(full.games).toHaveLength(15)
    const pts = full.trends.find((row) => row.cat === 'PTS')?.values ?? []
    expect(pts).toHaveLength(21)
    expect(pts.slice(0, 20).every((value) => value === 20)).toBe(true)
    expect(pts[20]).toBeCloseTo((20 * 20 + 40) / 21, 6)         // one 40-point night barely moves it
    expect(full.trends.find((row) => row.cat === 'FT%')?.values).toHaveLength(21)
    expect([full.seasonGames, full.seasonRange]).toEqual([21, 'Oct 1 – Nov 20'])
    const one = buildPlayerDossier({ ...input(), games: [game] })
    expect(one.trends).toEqual([])                              // one game is not a trend
    expect(playerDossierContentKey(card)).not.toBe(playerDossierContentKey(one))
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

  it('keeps a stable content key and a short share message', () => {
    const card = dossier()
    expect(playerDossierContentKey(card)).toBe(playerDossierContentKey(card))
    expect(playerShareMessage(card, 'https://example.test/player/3')).toBe(
      'Shai Gilgeous-Alexander #1 · Z ' + card.heroZ + '\nRostered by Brick City\nhttps://example.test/player/3',
    )
  })
})
