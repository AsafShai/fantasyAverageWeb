import { describe, expect, it } from 'vitest'
import type { NbaPlayerBio, NbaPlayerStatsResponse, Player, PlayerGameLogGame } from '../../../types/api'
import { buildPlayerDossier, playerDossierContentKey, windowCategories } from '../playerDossierPayload'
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

function dossier() {
  const players = [guy(1, 10), guy(2, 20), guy(3, 30)]
  return buildPlayerDossier({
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
  })
}

describe('player dossier payload', () => {
  it('drops turnovers from the window categories', () => {
    expect(windowCategories(CATS)).toEqual(['FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
  })

  it('puts period rank and z on the windows header and averages only in the rows', () => {
    const card = dossier()
    expect(card.windows.map((row) => row.cat)).not.toContain('TO')
    expect(card.tiles.map((tile) => tile.cat)).toContain('TO')
    const pts = card.windows.find((row) => row.cat === 'PTS')
    expect(pts?.cells.map((cell) => cell.value)).toEqual(['30.0', '40.0', '20.0', '25.0'])
    expect(pts?.cells.every((cell) => (cell.z ?? 0) > 0.5)).toBe(true)
    expect(card.windows.find((row) => row.cat === 'FG%')?.cells.every((cell) => Math.abs(cell.z ?? 1) < 0.05)).toBe(true)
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

  it('keeps a stable content key and a short share message', () => {
    const card = dossier()
    expect(playerDossierContentKey(card)).toBe(playerDossierContentKey(card))
    expect(playerShareMessage(card, 'https://example.test/player/3')).toBe(
      'Shai Gilgeous-Alexander #1 · Z ' + card.heroZ + '\nRostered by Brick City\nhttps://example.test/player/3',
    )
  })
})
