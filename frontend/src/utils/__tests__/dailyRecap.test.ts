import { describe, expect, it } from 'vitest'
import type { RankingStats, SurpriseRow, TeamRankChange } from '../../types/api'
import type { SlatePlayerValue } from '../../types/boxScore'
import {
  buildDailyRecap,
  dailyRecapMessage,
  isOffNight,
  pickLines,
  pickMoves,
  pickNightTeams,
  pickPickup,
  pickStartBench,
  pickSurprises,
  recapNightNote,
  RECAP_SURPRISE_BAR,
  recapNightLabel,
} from '../dailyRecap'

function team(id: number, name: string, total: number, ranks: Record<string, number>): RankingStats {
  return {
    rank: null, stats: null,
    team: { abbrev: null, team_id: id, team_name: name },
    fg_percentage: 0, ft_percentage: 0, three_pm: 0, ast: 0, reb: 0, stl: 0, blk: 0, pts: 0,
    gp: 8, total_points: total, category_ranks: ranks,
  }
}

function move(id: number, name: string, total: number | null, rank: number | null = null): TeamRankChange {
  return { stat_deltas: {}, team_id: id, team_name: name, total_delta: total, rank_delta: rank, gp_delta: 1, categories: {} }
}

function player(partial: Partial<SlatePlayerValue> & Pick<SlatePlayerValue, 'name' | 'z'>): SlatePlayerValue {
  return {
    on_court: false, usg: '', oreb: '', dreb: '', pf: '', plus_minus: '',
    player_id: partial.player_id ?? partial.name,
    name: partial.name,
    position: 'SF',
    team_abbr: partial.team_abbr ?? 'LAL',
    team_logo: '',
    opponent_abbr: partial.opponent_abbr ?? 'BOS',
    is_home: partial.is_home ?? true,
    game_id: 'g',
    game_status: 'final',
    min: partial.min ?? '30',
    pts: partial.pts ?? '20',
    reb: partial.reb ?? '5',
    ast: partial.ast ?? '4',
    stl: partial.stl ?? '0',
    blk: partial.blk ?? '0',
    tov: '2',
    fg: '8-16',
    fg3: '2-5',
    ft: '2-2',
    stats: { MIN: 30, ...partial.stats },
    fantasy_team: 'fantasy_team' in partial ? partial.fantasy_team! : 'ABC',
    fantasy_team_name: 'fantasy_team_name' in partial ? partial.fantasy_team_name! : 'Alpha',
    lineup_slot: 'lineup_slot' in partial ? partial.lineup_slot! : 'SF',
    started: 'started' in partial ? partial.started! : true,
    z: partial.z,
  }
}

function surprise(name: string, score: number): SurpriseRow {
  return {
    fantasy_team_id: null, fantasy_team_name: null,
    game_date: '2026-11-18',
    player_id: name.length,
    player_name: name,
    team_abbr: 'LAL',
    opponent_abbr: 'BOS',
    is_home: true,
    minutes: 30,
    pts: 20, reb: 5, ast: 4, fg3m: 2, stl: 0, blk: 0, fgm: 8, fga: 16, ftm: 2, fta: 2,
    score,
    metric_z: null,
    metric_err: null,
    has_estimate: true,
    fantasy_team: 'ABC',
    lineup_slot: 'SF',
    started: true,
    reasons: [],
    verdict: score >= 0 ? 'good' : 'bad',
  }
}

describe('pickNightTeams', () => {
  const starter = (name: string, teamId: string, teamName: string, z: number, started = true) =>
    player({ name, z, fantasy_team: teamId, fantasy_team_name: teamName, started })

  it('averages the starters and ignores a team that did not start anyone', () => {
    const { best, worst } = pickNightTeams([
      starter('A1', 'ALP', 'Alpha', 2),
      starter('A2', 'ALP', 'Alpha', 0),
      starter('Bench', 'ALP', 'Alpha', 9, false),
      starter('Z1', 'ZUL', 'Zulu', -1),
      starter('Z2', 'ZUL', 'Zulu', -1),
      starter('Only bench', 'BEN', 'Bench Club', 5, false),
    ])
    expect(best).toMatchObject({
      name: 'Alpha',
      averageZ: 1,
      starters: [{ name: 'A1', z: 2 }, { name: 'A2', z: 0 }],
    })
    expect(worst).toMatchObject({ name: 'Zulu', averageZ: -1, starters: [{ name: 'Z1' }, { name: 'Z2' }] })
  })

  it('breaks an exact tie as the Fantasy Night page does: more starters first', () => {
    const { best, worst } = pickNightTeams([
      starter('A1', 'ALP', 'Alpha', 2),
      starter('A2', 'ALP', 'Alpha', 0),
      starter('Z1', 'ZUL', 'Zulu', 1),
      starter('Z2', 'ZUL', 'Zulu', 1),
      starter('Z3', 'ZUL', 'Zulu', 1),
    ])
    expect(best?.name).toBe('Zulu')
    expect(worst?.name).toBe('Alpha')
  })

  it('averages the starters in each category, in the app order, bench left out', () => {
    const { best, worst } = pickNightTeams([
      { ...starter('A1', 'ALP', 'Alpha', 2), categoryZ: { PTS: 3, REB: 1 } },
      { ...starter('A2', 'ALP', 'Alpha', 0), categoryZ: { PTS: -1, REB: 0 } },
      { ...starter('Bench', 'ALP', 'Alpha', 9, false), categoryZ: { PTS: 9, REB: 9 } },
      starter('Z1', 'ZUL', 'Zulu', -1),
    ])
    expect(best?.categories).toEqual([{ label: 'REB', value: '+0.50' }, { label: 'PTS', value: '+1.00' }])
    expect(worst?.categories).toEqual([])
  })

  it('leaves worst empty when only one team started', () => {
    const { best, worst } = pickNightTeams([starter('A1', 'ALP', 'Alpha', 1)])
    expect(best?.name).toBe('Alpha')
    expect(worst).toBeNull()
  })

  it('breaks a tied average on the team name', () => {
    const { best, worst } = pickNightTeams([
      starter('A', 'ZUL', 'Zulu', 1),
      starter('B', 'ALP', 'Alpha', 1),
    ])
    expect(best?.name).toBe('Alpha')
    expect(worst?.name).toBe('Zulu')
  })
})

describe('pickMoves', () => {
  it('keeps the biggest gain and the biggest loss, and ignores a zero', () => {
    const { rise, fall } = pickMoves([
      move(1, 'Up a little', 4, 1),
      move(2, 'Up a lot', 4, 3),
      move(3, 'Flat', 0, 0),
      move(4, 'Down', -3, -2),
      move(5, 'Down less', -2, -1),
      move(6, 'Up less', 3, 5),
    ])
    expect(rise[0]).toMatchObject({ name: 'Up a lot', totalDelta: 4, rankDelta: 3 })
    expect(fall).toMatchObject([{ name: 'Down', totalDelta: -3, rankDelta: -2 }])
  })

  it('keeps every team tied on the points, the one that moved more places first, then by name', () => {
    const { rise, fall } = pickMoves([
      move(1, 'Up a little', 4, 1),
      move(2, 'Up a lot', 4, 3),
      move(3, 'Zed', -1, 0),
      move(4, 'Dropped', -1, -1),
      move(5, 'Abe', -1, 0),
      move(6, 'Up less', 3, 5),
    ])
    expect(rise.map(team => team.name)).toEqual(['Up a lot', 'Up a little'])
    expect(fall.map(team => team.name)).toEqual(['Dropped', 'Abe', 'Zed'])
  })

  it('is empty when nobody gained or nobody lost', () => {
    expect(pickMoves([move(1, 'Only up', 2, 1)])).toEqual({
      rise: [{ teamId: 1, name: 'Only up', totalDelta: 2, rankDelta: 1, categories: [] }],
      fall: [],
    })
    expect(pickMoves([move(1, 'Flat', 0)])).toEqual({ rise: [], fall: [] })
  })
})

describe('pickLines', () => {
  it('takes the top 3 lines and the top 3 free agents, even outside the overall top 3', () => {
    const { lines, freeAgents } = pickLines([
      player({ name: 'Fourth', z: 1, fantasy_team: null, fantasy_team_name: null }),
      player({ name: 'Star', z: 4 }),
      player({ name: 'Agent', z: 2.5, fantasy_team: null, fantasy_team_name: null }),
      player({ name: 'Second', z: 3, started: false, lineup_slot: 'BN' }),
      player({ name: 'Third', z: 2 }),
    ])
    expect(lines.map(line => line.name)).toEqual(['Star', 'Second', 'Agent'])
    expect(lines.map(line => line.lineup)).toEqual(['started', 'bench', null])
    expect(freeAgents.map(line => line.name)).toEqual(['Agent', 'Fourth'])
  })

  it('gives the box line without turnovers, which the league does not score', () => {
    const { lines } = pickLines([player({ name: 'Star', z: 4 })])
    expect(lines[0].stats.map(stat => stat.label)).toEqual(['MIN', 'FG', '3PT', 'FT', 'REB', 'AST', 'STL', 'BLK', 'PTS'])
  })
})

describe('pickStartBench', () => {
  it('picks the worst starter who played and the best player who was benched', () => {
    const { started, benched } = pickStartBench([
      player({ name: 'Sat star', z: 3.2, started: false, lineup_slot: 'BN' }),
      player({ name: 'Cold start', z: -1.4, started: true }),
      player({ name: 'Fine start', z: 0.4, started: true }),
      player({ name: 'Did not play', z: -5, started: true, stats: { MIN: 0 } }),
      player({ name: 'Injured star', z: 4, started: false, lineup_slot: 'IR' }),
      player({ name: 'Unknown slot', z: 5, started: null, lineup_slot: null }),
      player({ name: 'Free agent', z: 6, fantasy_team: null, fantasy_team_name: null, started: null, lineup_slot: null }),
      player({ name: 'Other bench', z: 1.1, started: false, lineup_slot: 'BN' }),
    ])
    expect(started?.name).toBe('Cold start')
    expect(benched?.name).toBe('Sat star')
  })
})

describe('pickSurprises', () => {
  it("counts from the poster's own bar of 2, a little under the page's", () => {
    const good = [2.4, 2.0, 1.99].map((score, i) => surprise(`Boom ${i}`, score))
    const bad = [-2.7, -2.1, -2.0, -1.99].map((score, i) => surprise(`Bust ${i}`, score))
    const { boom, bust } = pickSurprises(good, bad, RECAP_SURPRISE_BAR)
    expect(boom.shown.map(row => row.score)).toEqual([2.4, 2.0])
    expect(bust.shown.map(row => row.score)).toEqual([-2.7, -2.1, -2.0])
  })

  it('uses the bars it is given and keeps the first five', () => {
    const good = [3.4, 2.8, 2.6, 2.4, 2.2, 2.1, 1.2].map((score, i) => surprise(`Boom ${i}`, score))
    const bad = [-4, -2.2, -2.1, -1].map((score, i) => surprise(`Bust ${i}`, score))
    const { boom, bust } = pickSurprises(good, bad, { good: 2.1, bad: 2.2 })
    expect(boom.total).toBe(6)
    expect(boom.shown.map(row => row.name)).toEqual(['Boom 0', 'Boom 1', 'Boom 2', 'Boom 3', 'Boom 4'])
    // The sixth is past the bar too: kept by name and score for the short list, the one under the bar is not.
    expect(boom.more.map(row => [row.name, row.score])).toEqual([['Boom 5', 2.1]])
    expect(bust.more).toEqual([])
    expect(bust.total).toBe(2)
    expect(bust.shown.map(row => row.score)).toEqual([-4, -2.2])
    expect(boom.shown[0].lineup).toBe('started')
    const benched = surprise('Sat', -4)
    benched.started = false
    benched.lineup_slot = 'BN'
    expect(pickSurprises([], [benched], { good: 2.1, bad: 2.2 }).bust.shown[0].lineup).toBe('bench')
    expect(boom.shown[0].stats).toEqual([
      { label: 'MIN', value: '30' },
      { label: 'FG', value: '8-16' },
      { label: 'FT', value: '2-2' },
      { label: '3PM', value: '2' },
      { label: 'REB', value: '5' },
      { label: 'AST', value: '4' },
      { label: 'STL', value: '0' },
      { label: 'BLK', value: '0' },
      { label: 'PTS', value: '20' },
    ])
  })

  it('marks the stats that drove the surprise, as the Boom or Bust page does', () => {
    const row = surprise('Driver', 3)
    // The page's own reasons: points far over his norm, shooting clearly over, steals under, minutes never marked.
    row.reasons = [
      { stat: 'PTS', value: 20, avg: 9, z: 2.6 },
      { stat: 'FG_PCT', value: 0.5, avg: 0.4, z: 1.1 },
      { stat: 'REB', value: 5, avg: 3, z: 1.7 },
      { stat: 'STL', value: 0, avg: 1.5, z: -1.4 },
      { stat: 'AST', value: 4, avg: 5, z: -0.8 },
      { stat: 'MIN', value: 30, avg: 20, z: 2.9 },
    ]
    const marks = Object.fromEntries(pickSurprises([row], [], RECAP_SURPRISE_BAR).boom.shown[0].stats.map(stat => [stat.label, stat.mark]))
    expect(marks.PTS).toEqual({ sign: 'good', level: 3 })       // 2.25 and over: extreme
    expect(marks.REB).toEqual({ sign: 'good', level: 2 })       // 1.5 and over: strong
    expect(marks.FG).toEqual({ sign: 'good', level: 1 })
    expect(marks.STL).toEqual({ sign: 'bad', level: 3 })        // the bad side is compressed: 1.3 is already extreme
    expect(marks.AST).toEqual({ sign: 'bad', level: 1 })        // a weak stat is marked red even in a boom row
    expect([marks.MIN, marks.FT, marks['3PM'], marks.BLK]).toEqual([undefined, undefined, undefined, undefined])
  })
})

describe('recapNightLabel', () => {
  it('uses the standings night, and notes a different player night', () => {
    expect(recapNightLabel('2026-11-18', '2026-11-18', '2026-11-18')).toEqual({
      headline: 'Nov 18, 2026',
      linesNote: null,
    })
    expect(recapNightLabel('2026-11-17', '2026-11-18', '2026-11-17').linesNote).toBe('Nov 17, 2026')
    expect(recapNightLabel(null, null, null).headline).toBe('Last night')
  })
})

describe('recapNightNote', () => {
  it('counts the games, and the teams only when some sat the night out', () => {
    expect(recapNightNote(5, 12, 12)).toEqual({ note: '5 games', teamsLeftOut: false })
    expect(recapNightNote(1, 11, 12)).toEqual({ note: '1 game · 11 of 12 fantasy teams played', teamsLeftOut: true })
  })

  it('says nothing it does not know', () => {
    expect(recapNightNote(undefined, 11, undefined)).toEqual({ note: null, teamsLeftOut: false })
    expect(recapNightNote(0, 0, 12)).toEqual({ note: null, teamsLeftOut: false })
  })
})

describe('pickPickup', () => {
  const teams = [{ team_id: 1, name: 'Alpha', abbrev: 'ABC' }, { team_id: 2, name: 'Beta', abbrev: 'XYZ' }]
  const NIGHT = '2026-12-02'
  // 20:00 UTC is 3 pm in New York, the same league day.
  const add = (id: number | string, day: string, over: Partial<{ team: number; kind: 'add' | 'waiver' | 'trade' | 'drop'; time: string }> = {}) => ({
    id: `m-${id}-${day}-${over.team ?? 1}`, kind: over.kind ?? 'add' as const, at: `${day}T${over.time ?? '20:00:00'}.000Z`,
    team_id: over.team ?? 1, other_team_id: null, trade_id: null,
    added: [{ player_id: id as number, name: String(id) }], dropped: [],
  })
  const on = (name: string, z: number, over: Partial<SlatePlayerValue> = {}) => player({ name, z, player_id: name, ...over })
  const pick = (players: SlatePlayerValue[], moves: ReturnType<typeof add>[], night: string | null = NIGHT) => pickPickup(players, moves, teams, night).pickup

  it('takes the best night among players picked up the day of the game or the day before', () => {
    const best = pick(
      [on('Day before', 1.2), on('Same day', 2.4), on('Not picked up', 5)],
      [add('Day before', '2026-12-01'), add('Same day', '2026-12-02')],
    )
    expect(best).toMatchObject({ name: 'Same day', z: 2.4, addedOn: 'Dec 2', sameDay: true, lineup: 'started' })
    expect(pick([on('Day before', 1.2)], [add('Day before', '2026-12-01')])).toMatchObject({ addedOn: 'Dec 1', sameDay: false })
  })

  it('needs every condition', () => {
    const moves = [add('P', '2026-12-01')]
    expect(pick([on('P', 0.4)], moves)?.name).toBe('P')
    expect(pick([on('P', 0.4)], [add('P', '2026-11-30')])).toBeNull()                       // picked up two days before
    expect(pick([on('P', 0.4)], [add('P', '2026-12-03')])).toBeNull()                       // picked up after the night
    expect(pick([on('P', 0)], moves)).toBeNull()                                           // Z must be above zero
    expect(pick([on('P', -0.3)], moves)).toBeNull()
    expect(pick([on('P', 0.4, { started: false, lineup_slot: 'BN' })], moves)).toMatchObject({ name: 'P', lineup: 'bench' })   // the bench counts: the block's light says so
    expect(pick([on('P', 0.4, { stats: { MIN: 0 } })], moves)).toBeNull()                   // did not play
    expect(pick([on('P', 0.4)], [add('P', '2026-12-01', { kind: 'trade' })])).toBeNull()    // a trade is not a pickup
    expect(pick([on('P', 0.4)], [add('P', '2026-12-01', { team: 2 })])).toBeNull()          // picked up by another team than he played for
    expect(pick([on('P', 0.4, { fantasy_team: null, started: null })], moves)).toBeNull()   // a free agent that night
    expect(pick([on('P', 0.4)], moves, null)).toBeNull()                                    // no night to read against
    expect(pick([on('P', 0.4)], [add('P', '2026-12-01', { kind: 'waiver' })])?.name).toBe('P')   // a waiver claim counts
  })

  it('reads the day in the league\'s US date and uses the latest add', () => {
    // 03:30 UTC on Dec 3 is still the night of Dec 2 in New York; 03:30 UTC on Dec 1 is Nov 30 there.
    expect(pick([on('Late', 1)], [add('Late', '2026-12-03', { time: '03:30:00' })])).toMatchObject({ addedOn: 'Dec 2', sameDay: true })
    expect(pick([on('Early', 1)], [add('Early', '2026-12-01', { time: '03:30:00' })])).toBeNull()
    // Dropped by one team and picked up by the one he played for: the later add decides.
    const moved = [add('Moved', '2026-12-01', { team: 2 }), add('Moved', '2026-12-02', { team: 1 })]
    expect(pick([on('Moved', 1)], moved)).toMatchObject({ name: 'Moved', sameDay: true })
    expect(pick([on('Moved', 1)], [...moved].reverse())).toMatchObject({ name: 'Moved', sameDay: true })
  })
})

describe('buildDailyRecap', () => {
  it('fills every section from the four payloads', () => {
    const recap = buildDailyRecap({
      rankings: [team(1, 'Alpha', 10, { PTS: 2 }), team(2, 'Beta', 20, { PTS: 1 })],
      categories: ['PTS'],
      moves: [move(1, 'Alpha', -1, -1), move(2, 'Beta', 2, 1)],
      players: [
        player({ name: 'Star', z: 2, fantasy_team: 'BET', fantasy_team_name: 'Beta', started: true }),
        player({ name: 'Cold', z: -1, fantasy_team: 'ALP', fantasy_team_name: 'Alpha', started: true }),
      ],
      good: [surprise('Boom', 3)],
      bad: [surprise('Bust', -3)],
      thresholds: { good: 2.1, bad: 2.2 },
    })
    expect(recap.best?.name).toBe('Beta')
    expect(recap.worst?.name).toBe('Alpha')
    expect(recap.rise[0]?.name).toBe('Beta')
    expect(recap.fall[0]?.name).toBe('Alpha')
    expect(recap.lines[0].name).toBe('Star')
    expect(recap.started?.name).toBe('Cold')
    expect(recap.boom.shown[0].name).toBe('Boom')
    expect(recap.bust.shown[0].name).toBe('Bust')
  })

  it('leaves every section empty on a night with no games', () => {
    expect(isOffNight('no_games')).toBe(true)
    expect(isOffNight('processed')).toBe(false)
    const recap = buildDailyRecap({
      rankings: [],
      categories: [],
      moves: [],
      players: [],
      good: [],
      bad: [],
      thresholds: { good: 2.1, bad: 2.2 },
    })
    expect(recap.best).toBeNull()
    expect(recap.worst).toBeNull()
    expect(recap.rise).toEqual([])
    expect(recap.fall).toEqual([])
    expect(recap.lines).toEqual([])
    expect(recap.freeAgents).toEqual([])
    expect(recap.started).toBeNull()
    expect(recap.benched).toBeNull()
    expect(recap.boom.shown).toEqual([])
    expect(recap.pickup).toBeNull()
    expect(recap.bust.shown).toEqual([])
  })
})

describe('dailyRecapMessage', () => {
  it('names the night and the best team', () => {
    const { best } = pickNightTeams([
      player({ name: 'Star', z: 1.5, fantasy_team: 'BET', fantasy_team_name: 'Beta', started: true }),
    ])
    expect(dailyRecapMessage('Nov 18, 2026', best, 'https://app.example/')).toBe(
      '*Fantasy Daily Recap* · Nov 18, 2026\nBest night: *Beta* (+1.50)\n🔗 https://app.example/',
    )
  })

  it('says there were no games on an off night', () => {
    expect(dailyRecapMessage('Dec 9, 2026', null, 'https://app.example/', true)).toBe(
      '*Fantasy Daily Recap* · Dec 9, 2026\nNo NBA games\n🔗 https://app.example/',
    )
  })
})
