import { describe, expect, it } from 'vitest'
import { clusterByGame, filterMineAppearances, filterMyGroups, groupAppearances, isFantasyActiveLineup, minePlayersFromRosterDay, myAppearances, myLine, mySlateCategoryTotals, playedMinutesByGame } from '../myPlayerGroups'
import type { BoxScoreGame, GameBoxScore, SlatePlayerValue, SlateLine, SlateValues } from '../../../types/boxScore'

function slateValue(stats: Record<string, number>): SlatePlayerValue {
  return { stats } as unknown as SlatePlayerValue
}

const lakers: BoxScoreGame = {
  counts: true,
  odds: null,
  game_id: '1',
  status: 'scheduled',
  status_detail: '7:00 PM EDT',
  start_time: '2026-10-26T02:00:00Z',
  broadcast: '',
  venue: '',
  away: { team_id: '13', name: 'Lakers', short_name: 'Lakers', abbreviation: 'LAL', logo: 'lal.png', color: '', record: '', score: null, winner: false },
  home: { team_id: '26', name: 'Jazz', short_name: 'Jazz', abbreviation: 'UTAH', logo: 'uta.png', color: '', record: '', score: null, winner: false },
}

function player(name: string, pro: string, id: number) {
  return { player_name: name, pro_team: pro, positions: ['SF'], player_id: id }
}

describe('myAppearances', () => {
  it('keeps roster players whose NBA team is on the slate and maps Utah', () => {
    const rows = myAppearances(
      [player('LeBron James', 'LAL', 23), player('Lauri Markkanen', 'UTA', 24), player('Boston Guy', 'BOS', 50)],
      [lakers],
    )
    expect(rows.map(row => row.name)).toEqual(['Lauri Markkanen', 'LeBron James'])
    expect(rows[0]).toMatchObject({ teamAbbr: 'UTAH', opponentAbbr: 'LAL', isHome: true })
    expect(rows[1]).toMatchObject({ teamAbbr: 'LAL', opponentAbbr: 'UTAH', isHome: false })
  })

  it('keeps teammates under one game when another game tips at the same time', () => {
    const other = {
      ...lakers,
      game_id: '9',
      away: { ...lakers.away, abbreviation: 'MIA' },
      home: { ...lakers.home, abbreviation: 'ATL' },
    }
    const rows = myAppearances(
      [player('Onyeka Okongwu', 'ATL', 2), player('LeBron James', 'LAL', 23), player('Jalen Johnson', 'ATL', 1)],
      [lakers, other],
    )
    expect(clusterByGame(rows).map(cluster => cluster.players.map(row => row.name))).toEqual([
      ['LeBron James'],
      ['Jalen Johnson', 'Onyeka Okongwu'],
    ])
  })

  it('splits the slate into yet to play, playing, and finished', () => {
    const live = {
      ...lakers,
      game_id: '2',
      status: 'live' as const,
      start_time: '2026-10-26T01:00:00Z',
      away: { ...lakers.away, abbreviation: 'BOS', logo: '' },
      home: { ...lakers.home, abbreviation: 'NY', logo: '' },
    }
    const done = {
      ...lakers,
      game_id: '3',
      status: 'final' as const,
      start_time: '2026-10-26T00:00:00Z',
      away: { ...lakers.away, abbreviation: 'CHI', logo: '' },
      home: { ...lakers.home, abbreviation: 'MIA', logo: '' },
    }
    const rows = myAppearances(
      [player('LeBron James', 'LAL', 23), player('Boston Guy', 'BOS', 50), player('Chicago Guy', 'CHI', 7)],
      [lakers, live, done],
    )
    const groups = groupAppearances(rows)
    expect(groups.upcoming.map(row => row.name)).toEqual(['LeBron James'])
    expect(groups.live.map(row => row.name)).toEqual(['Boston Guy'])
    expect(groups.done.map(row => row.name)).toEqual(['Chicago Guy'])
  })
})

describe('playedMinutesByGame', () => {
  function line(id: string, gameId: string, min: number): SlateLine {
    return {
      on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
      player_id: id, name: id, position: 'G', team_abbr: 'LAL', team_logo: '', opponent_abbr: 'BOS',
      is_home: true, game_id: gameId, game_status: 'final', min: String(min), pts: '', reb: '', ast: '',
      stl: '', blk: '', tov: '', fg: '', fg3: '', ft: '', stats: { MIN: min }, fantasy_team: null,
      fantasy_team_name: null, lineup_slot: null, started: null,
    }
  }

  it('counts exact seconds and confirmed appearances rounded down to zero minutes', () => {
    const values: SlateValues = {
      fantasy_players: {},
      date: 'x', complete: true, games_counted: 1, categories: [], reverse_categories: [],
      players: [
        line('1', 'g', 20),
        line('2', 'g', 0),
        line('3', 'g2', 5),
        { ...line('4', 'g', 0), min: '0:01' },
        { ...line('5', 'g', 0), played_seconds: 1.5 },
        { ...line('6', 'g', 0), min: '0:00.8' },
        { ...line('7', 'g', 0), played_seconds: 0.9 },
        { ...line('8', 'g', 20), game_status: 'live' },
        line('9', 'g3', 0),
      ],
    }
    const map = playedMinutesByGame(values)
    expect(map.get('g')).toEqual(new Set(['1', '4', '5']))
    expect(map.get('g2')).toEqual(new Set(['3']))
    expect(map.get('g3')).toEqual(new Set())
  })
})

describe('minePlayersFromRosterDay', () => {
  it('omits players with no_game', () => {
    const rows = minePlayersFromRosterDay([
      { player_id: 1, player_name: 'A', positions: ['G'], pro_team: 'LAL', lineup_slot: 'PG', opponent: 'UTA', status: 'played', stats: null, added: false, dropped: false },
      { player_id: 2, player_name: 'B', positions: ['G'], pro_team: 'BOS', lineup_slot: 'BE', opponent: null, status: 'no_game', stats: null, added: false, dropped: false },
    ])
    expect(rows.map(r => r.player_name)).toEqual(['A'])
  })
})

describe('filterMineAppearances', () => {
  it('can drop rostered players who did not play on a final slate when playedByGame is passed', () => {
    const done = {
      ...lakers,
      game_id: '3',
      status: 'final' as const,
      away: { ...lakers.away, abbreviation: 'CHI' },
      home: { ...lakers.home, abbreviation: 'MIA' },
    }
    const rows = myAppearances([player('Chicago Guy', 'CHI', 7), player('Bench Guy', 'CHI', 8)], [done])
    const filtered = filterMineAppearances(rows, new Set(), new Map([['3', new Set(['7'])]]))
    expect(filtered.map(row => row.name)).toEqual(['Chicago Guy'])
  })
})

describe('myLine', () => {
  const box = {
    away: {
      starters: [{ player_id: '1', name: 'Austin Reaves' }],
      bench: [],
      did_not_play: [{ player_id: '9', name: 'Sit Out', jersey: '0', reason: "Coach's Decision" }],
    },
    home: { starters: [], bench: [], did_not_play: [] },
  } as unknown as GameBoxScore

  it('finds a played line, a did-not-play, and anyone left off the sheet', () => {
    expect(myLine(box, '1').kind).toBe('played')
    expect(myLine(box, '9')).toEqual({ kind: 'dnp', reason: "Coach's Decision", jersey: '0' })
    expect(myLine(box, '50')).toEqual({ kind: 'out' })
  })
})

describe('mySlateCategoryTotals', () => {
  it('sums and averages stats for players who played, weighting shooting percentages by attempts in both views', () => {
    const rows = myAppearances([
      player('LeBron James', 'LAL', 23), player('Buddy', 'LAL', 24),
      player('Brief appearance', 'LAL', 25), player('Did not play', 'LAL', 26),
    ], [lakers])
    const values = new Map<string, SlatePlayerValue>([
      ['23', slateValue({ MIN: 30, PTS: 20, REB: 5, FGM: 8, FGA: 16, FTM: 4, FTA: 5 })],
      ['24', slateValue({ MIN: 20, PTS: 10, REB: 3, FGM: 6, FGA: 8, FTM: 1, FTA: 1 })],
      ['25', { ...slateValue({ MIN: 0, PTS: 0 }), played_seconds: 6 }],
      ['26', slateValue({ MIN: 0, PTS: 0 })],
    ])
    const totals = mySlateCategoryTotals(rows, values, ['PTS', 'REB', 'FG%', 'FT%'])
    expect(totals).toMatchObject({ players: 3, categories: { PTS: 30, REB: 8 }, averages: { PTS: 10, REB: 8 / 3 } })
    expect(totals?.categories['FG%']).toBeCloseTo(14 / 24)
    expect(totals?.categories['FT%']).toBeCloseTo(5 / 6)
    expect(totals?.averages['FG%']).toBe(totals?.categories['FG%'])
    expect(totals?.averages['FT%']).toBe(totals?.categories['FT%'])
    expect(totals?.shooting['FG%']).toEqual({ made: 14, att: 24 })
    expect(totals?.shooting['FT%']).toEqual({ made: 5, att: 6 })
  })

  it('leaves a shooting average unavailable with no attempts', () => {
    const rows = myAppearances([player('No shots', 'LAL', 23)], [lakers])
    const values = new Map([['23', slateValue({ MIN: 30, FGM: 0, FGA: 0, PTS: 0 })]])
    expect(mySlateCategoryTotals(rows, values, ['PTS', 'FG%'])).toMatchObject({
      players: 1, averages: { PTS: 0, 'FG%': null }, shooting: { 'FG%': { made: 0, att: 0 } },
    })
  })
})

describe('active lineup filter', () => {
  const fantasy = {
    '23': { fantasy_team: 'DOR', fantasy_team_name: null, started: true, lineup_slot: 'PG' },
    '24': { fantasy_team: 'DOR', fantasy_team_name: null, started: false, lineup_slot: 'BE' },
  }

  it('treats only started slots as active', () => {
    expect(isFantasyActiveLineup('23', fantasy)).toBe(true)
    expect(isFantasyActiveLineup('24', fantasy)).toBe(false)
    expect(isFantasyActiveLineup('99', fantasy)).toBe(false)
  })

  it('filters grouped appearances', () => {
    const rows = myAppearances([player('LeBron James', 'LAL', 23), player('Lauri Markkanen', 'UTA', 24)], [lakers])
    const groups = groupAppearances(rows)
    const active = filterMyGroups(groups, row => isFantasyActiveLineup(row.playerId, fantasy))
    expect(active.upcoming.map(row => row.name)).toEqual(['LeBron James'])
  })
})
