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

  it('puts period rank and z on the windows header and averages only in the rows', () => {
    const card = dossier()
    expect(card.windows.map((row) => row.cat)).not.toContain('TO')
    expect(card.tiles.map((tile) => tile.cat)).toEqual(card.windows.map((row) => row.cat))
    const pts = card.windows.find((row) => row.cat === 'PTS')
    expect(pts?.cells.map((cell) => cell.value)).toEqual(['30.0', '25.0', '20.0', '40.0'])
    expect(pts?.cells.every((cell) => (cell.z ?? 0) > 0.5)).toBe(true)
    expect(card.windows.find((row) => row.cat === 'FG%')?.cells.every((cell) => Math.abs(cell.z ?? 1) < 0.05)).toBe(true)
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

  it('charts every category against the league, and minutes and usage, over the same games', () => {
    const older = { ...game, game_id: 'g0', game_date: '2026-11-10', pts: 10, reb: 4, minutes: 30, usg: 28 }
    const lastYear = { ...game, game_id: 'gp', game_date: '2025-12-01', season: '2025', pts: 0, usg: 10 }
    const sat = { ...game, game_id: 'gx', game_date: '2026-11-15', minutes: 0, usg: null }
    const card = buildPlayerDossier({ ...input(), games: [lastYear, older, sat, { ...game, usg: 34 }] })
    expect(card.trends.map((row) => [row.cat, row.kind])).toEqual([
      ['FG%', 'league'], ['FT%', 'league'], ['3PM', 'league'], ['REB', 'league'], ['AST', 'league'],
      ['STL', 'league'], ['BLK', 'league'], ['PTS', 'league'], ['MIN', 'own'], ['USG', 'own'],
    ])
    const by = Object.fromEntries(card.trends.map((row) => [row.cat, row]))
    // Three charted games, oldest first; the night he sat is left out.
    expect(by.PTS.values).toHaveLength(3)
    expect(by.PTS.recent).toBe('16.7')                          // (0 + 10 + 40) / 3, plain
    // Each point is his run ending there, scored against the season pool (10 / 20 / 30 a game).
    expect(by.PTS.values[0]).toBeLessThan(0)                    // 0 points: under the league
    expect(by.PTS.values[1]).toBeLessThan(0)                    // 10: last season's game does not roll into this one
    expect(by.PTS.values[2]).toBeGreaterThan(by.PTS.values[1])  // (10 + 40) / 2 = 25
    expect(by.PTS.values[2]).toBeGreaterThan(0)
    expect(by.PTS.seasonLevel).toBeGreaterThan(0)               // 30 a game on the season
    expect(by.PTS.delta).toBeCloseTo(by.PTS.level - (by.PTS.seasonLevel ?? 0), 6)
    expect(by['FG%'].recent).toBe('58.3%')                      // makes over attempts across the run
    expect(by.MIN.values).toEqual([36, 30, 36])
    expect(by.MIN.seasonLevel).toBe(34)
    expect(by.USG.values).toEqual([10, 28, 34])
    expect(by.USG.seasonLevel).toBe(31)                         // this season's games only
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
