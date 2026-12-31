import { describe, expect, it } from 'vitest'
import type { BoxPlay, GameBoxScore } from '../../../types/boxScore'
import type { MyAppearance } from '../myPlayerGroups'
import { collectMineLivePlays, filterMineLivePlays, liveMineGameIds, minePlayGameIds, playEventTypes, playFilterGames } from '../myLivePlays'

function play(partial: Partial<BoxPlay> & Pick<BoxPlay, 'id' | 'text'>): BoxPlay {
  return {
    period: 3,
    clock: '4:12',
    team_id: '13',
    scoring: false,
    points: 0,
    away_score: 70,
    home_score: 68,
    kind: 'play',
    athlete_ids: [],
    wallclock: '',
    ...partial,
  }
}

function box(gameId: string, status: GameBoxScore['status'], plays: BoxPlay[], away = 'LAL', home = 'BOS'): GameBoxScore {
  return {
    game_id: gameId,
    status,
    status_detail: status === 'live' ? 'Q3 4:12' : 'Final',
    start_time: '2026-10-26T02:00:00Z',
    broadcast: '',
    venue: '',
    attendance: null,
    periods: ['1', '2', '3'],
    away: {
      team_id: '13', name: away, short_name: away, abbreviation: away, logo: '', color: '', record: '',
      score: 70, winner: false, linescores: [], starters: [], bench: [], did_not_play: [],
      totals: { min: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '' },
      shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
    },
    home: {
      team_id: '2', name: home, short_name: home, abbreviation: home, logo: '', color: '', record: '',
      score: 68, winner: false, linescores: [], starters: [], bench: [], did_not_play: [],
      totals: { min: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '', usg: '' },
      shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
    },
    plays,
  }
}

function appearance(playerId: string, name: string, game: GameBoxScore): MyAppearance {
  return {
    playerId,
    name,
    position: 'G',
    teamAbbr: game.away.abbreviation,
    teamLogo: '',
    opponentAbbr: game.home.abbreviation,
    isHome: false,
    game: {
      counts: true,
      odds: null,
      game_id: game.game_id,
      status: game.status,
      status_detail: game.status_detail,
      start_time: game.start_time,
      broadcast: '',
      venue: '',
      away: { team_id: game.away.team_id, name: game.away.name, short_name: game.away.short_name, abbreviation: game.away.abbreviation, logo: '', color: '', record: '', score: game.away.score, winner: false },
      home: { team_id: game.home.team_id, name: game.home.name, short_name: game.home.short_name, abbreviation: game.home.abbreviation, logo: '', color: '', record: '', score: game.home.score, winner: false },
    },
  }
}

describe('collectMineLivePlays', () => {
  const lal = box('100', 'live', [
    play({ id: 'a1', clock: '5:00', text: 'Austin Reaves misses jumper', athlete_ids: ['1'] }),
    play({ id: 'a2', clock: '4:40', text: 'Austin Reaves shooting foul', athlete_ids: ['1'] }),
    play({ id: 'a3', clock: '4:12', text: 'Austin Reaves makes layup', scoring: true, points: 2, kind: 'score', athlete_ids: ['1'] }),
    play({ id: 'a4', clock: '4:00', text: 'LeBron James makes dunk', scoring: true, points: 2, kind: 'score', athlete_ids: ['23'] }),
  ])
  const bos = box('200', 'live', [
    play({ id: 'b1', period: 3, clock: '4:20', text: 'Jayson Tatum enters the game for Bench Guy', kind: 'sub', athlete_ids: ['9', '2'] }),
    play({ id: 'b2', period: 4, clock: '11:50', text: 'Jayson Tatum steal', athlete_ids: ['9'] }),
  ], 'MIA', 'BOS')
  const done = box('300', 'final', [
    play({ id: 'c1', text: 'Austin Reaves makes layup', scoring: true, points: 2, kind: 'score', athlete_ids: ['1'] }),
  ])
  const mine = [
    appearance('1', 'Austin Reaves', lal),
    appearance('9', 'Jayson Tatum', bos),
  ]

  it('merges plays from two live games newest first by when they happened and keeps misses, fouls, and subs', () => {
    const rows = collectMineLivePlays([lal, bos, done], mine)
    expect(rows.map(row => row.play.text)).toEqual([
      'Jayson Tatum steal',
      'Austin Reaves makes layup',
      'Jayson Tatum enters the game for Bench Guy',
      'Austin Reaves shooting foul',
      'Austin Reaves misses jumper',
    ])
    expect(rows.map(row => row.matchup)).toEqual(['MIA @ BOS', 'LAL @ BOS', 'MIA @ BOS', 'LAL @ BOS', 'LAL @ BOS'])
    expect(rows.some(row => row.game.game_id === '300')).toBe(false)
  })

  it('orders plays by wallclock across games instead of grouping by quarter', () => {
    const early = box('100', 'final', [
      play({ id: 'e1', period: 4, clock: '1:00', text: 'Austin Reaves misses jumper', athlete_ids: ['1'], wallclock: '2026-10-26T03:10:00Z' }),
    ])
    early.start_time = '2026-10-26T01:00:00Z'
    const late = box('200', 'final', [
      play({ id: 'l1', period: 1, clock: '11:00', text: 'Jayson Tatum steal', athlete_ids: ['9'], wallclock: '2026-10-26T04:05:00Z' }),
    ], 'MIA', 'BOS')
    late.start_time = '2026-10-26T03:30:00Z'
    const rows = collectMineLivePlays([late, early], [
      appearance('1', 'Austin Reaves', early),
      appearance('9', 'Jayson Tatum', late),
    ])
    expect(rows.map(row => row.play.text)).toEqual([
      'Jayson Tatum steal',
      'Austin Reaves misses jumper',
    ])
  })

  it('includes finished games so a past day still has a feed', () => {
    const finishedMine = [appearance('1', 'Austin Reaves', done)]
    const rows = collectMineLivePlays([done], finishedMine)
    expect(rows.map(row => row.play.text)).toEqual(['Austin Reaves makes layup'])
    expect(minePlayGameIds(finishedMine)).toEqual(['300'])
    expect(liveMineGameIds(finishedMine)).toEqual([])
  })

  it('filters to chosen event types and players', () => {
    const rows = collectMineLivePlays([lal, bos], mine)
    expect(filterMineLivePlays(rows, new Set(['make']), null).map(row => row.play.text)).toEqual(['Austin Reaves makes layup'])
    expect(filterMineLivePlays(rows, null, new Set(['9'])).map(row => row.play.text)).toEqual([
      'Jayson Tatum steal',
      'Jayson Tatum enters the game for Bench Guy',
    ])
    expect(filterMineLivePlays(rows, new Set(['miss', 'sub']), new Set(['1', '9'])).map(row => row.play.text)).toEqual([
      'Jayson Tatum enters the game for Bench Guy',
      'Austin Reaves misses jumper',
    ])
  })

  it('lists only games and players that appear in the feed', () => {
    const rows = collectMineLivePlays([lal, bos], [
      ...mine,
      appearance('77', 'Bench Rider', lal),
    ])
    expect(playFilterGames(rows, [
      ...mine,
      appearance('77', 'Bench Rider', lal),
    ]).map(game => ({
      id: game.id,
      players: game.players.map(player => player.name),
    }))).toEqual([
      { id: '100', players: ['Austin Reaves'] },
      { id: '200', players: ['Jayson Tatum'] },
    ])
  })

  it('classifies makes, misses, fouls, steals, and subs', () => {
    expect(playEventTypes(play({ id: '1', text: 'Austin Reaves makes layup', scoring: true, kind: 'score' }))).toEqual(['make'])
    expect(playEventTypes(play({ id: '2', text: 'Austin Reaves misses jumper' }))).toEqual(['miss'])
    expect(playEventTypes(play({ id: '3', text: 'Austin Reaves shooting foul' }))).toEqual(['foul'])
    expect(playEventTypes(play({ id: '4', text: 'Austin Reaves steal' }))).toEqual(['steal'])
    expect(playEventTypes(play({ id: '5', text: 'Austin Reaves enters the game for Bench Guy', kind: 'sub' }))).toEqual(['sub'])
    expect(playEventTypes(play({ id: '6', text: 'Bench Guy lost ball turnover (Austin Reaves steals)' }))).toEqual(['steal', 'turnover'])
  })

  it('lists live and finished game ids that include a rostered player', () => {
    expect(liveMineGameIds(mine)).toEqual(['100', '200'])
    expect(minePlayGameIds([...mine, appearance('1', 'Austin Reaves', done)])).toEqual(['100', '200', '300'])
    expect(liveMineGameIds([appearance('1', 'Austin Reaves', done)])).toEqual([])
  })
})
