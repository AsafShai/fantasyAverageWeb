import { describe, expect, it } from 'vitest'
import type { BoxPlay, BoxPlayerLine, BoxTeamBox, GameBoxScore } from '../../../types/boxScore'
import {
  buildFouls,
  callAfter,
  callTitle,
  callWhat,
  classifyCall,
  ejection,
  groupMarks,
  markText,
  numbersMatch,
  personalFouls,
  technicals,
  type FoulEvent,
} from '../fouls'
import { buildRotation, gameTime } from '../rotation'
import game100 from './fixtures/boxscore-401910100.json'

// Pistons 108 @ Pacers 122, 2026-12-13: two ejections, a double technical, a
// team technical and two flagrant fouls. Parsed by the backend, then slimmed
// to the plays the rotation and the fouls need.
const GAME = game100 as unknown as GameBoxScore

const ROBINSON = '3157465'
const THOMPSON = '4684742'
const JENKINS = '5107199'
const ZUBAC = '4017837'
const NEMBHARD = '4395712'
const SLAWSON = '4398207'

function lines(game: GameBoxScore, side: 'away' | 'home'): BoxPlayerLine[] {
  return [...game[side].starters, ...game[side].bench]
}

describe('classifyCall', () => {
  it.each([
    ['Ivica Zubac shooting foul', 'foul', 'Shooting foul'],
    ['Ausar Thompson personal foul', 'foul', 'Personal foul'],
    ['personal foul', 'foul', 'Personal foul'],
    ['Tolu Smith loose ball foul', 'foul', 'Loose ball foul'],
    ['Duncan Robinson offensive foul', 'foul', 'Offensive foul'],
    ['Jalen Duren offensive charge', 'foul', 'Offensive foul'],
    ['Cason Wallace personal take foul', 'foul', 'Take foul'],
    ['Cason Wallace transition take foul', 'foul', 'Take foul'],
    ['Dyson Daniels away from play foul', 'foul', 'Away-from-play foul'],
    ['Dyson Daniels clear path foul', 'foul', 'Clear path foul'],
    ['Graham Ike double personal foul (Norchad Omier draws the foul)', 'foul', 'Double personal foul'],
    ['Ivica Zubac flagrant foul type 1', 'foul', 'Flagrant foul 1'],
    ['Ivica Zubac flagrant foul type 2', 'foul', 'Flagrant foul 2'],
    ['Ausar Thompson technical foul', 'technical', 'Technical'],
    ['Double technical foul: Jalen Slawson and Daniss Jenkins', 'technical', 'Double technical'],
    ['Rudy Gobert defensive 3-seconds (technical foul)', 'technical', 'Defensive 3 seconds technical'],
    ['Dillon Brooks flopping technical foul', 'technical', 'Flopping technical'],
    ['delay techfoul', 'technical', 'Delay of game technical'],
    ['Duncan Robinson ejected', 'ejection', 'Ejected'],
  ])('%s', (text, type, what) => {
    expect(classifyCall(text)).toMatchObject({ type, what })
  })

  it.each([
    'Duncan Robinson offensive foul turnover',
    'Aaron Nesmith makes technical free throw',
    'Daniss Jenkins makes free throw flagrant 1 of 2',
    'Tolu Smith makes free throw 1 of 2',
    'Jalen Duren 3 second turnover',
    'Isaiah Joe makes 26-foot three pointer (Tolu Smith assists)',
    'Pacers Full timeout',
  ])('not a call: %s', text => {
    expect(classifyCall(text)).toBeNull()
  })

  it('only unsportsmanlike technicals count toward an ejection', () => {
    expect(classifyCall('Ausar Thompson technical foul')!.counts).toBe(true)
    expect(classifyCall('Double technical foul: A and B')!.counts).toBe(true)
    expect(classifyCall('Rudy Gobert defensive 3-seconds (technical foul)')!.counts).toBe(false)
    expect(classifyCall('Dillon Brooks flopping technical foul')!.counts).toBe(false)
  })
})

describe('buildFouls on a real game', () => {
  const fouls = buildFouls(GAME)!
  const of = (side: 'away' | 'home', id: string) => fouls[side].players.get(id) ?? []

  it('counts every player’s personal fouls exactly as the official box does', () => {
    for (const side of ['away', 'home'] as const) {
      for (const line of lines(GAME, side)) {
        expect([line.name, personalFouls(of(side, line.player_id))]).toEqual([line.name, Number(line.pf)])
      }
    }
  })

  it('counts an offensive foul once, not again as its turnover row', () => {
    // Robinson's offensive foul and Nembhard's offensive flagrant are each
    // logged twice: as the foul and as an "offensive foul turnover".
    expect(of('away', ROBINSON).filter(e => e.what === 'Offensive foul')).toHaveLength(1)
    expect(of('home', NEMBHARD).map(e => e.mark)).toEqual(['1', '2', '3F', '4'])
  })

  it('numbers fouls and technicals and marks ejections', () => {
    expect(of('away', ROBINSON).map(e => e.mark)).toEqual(['1', '2', 'T', 'T2', 'EJ'])
    expect(of('away', THOMPSON).map(e => e.mark)).toEqual(['1', 'T', '2', '3', 'T2', 'EJ'])
    expect(of('home', ZUBAC).map(e => e.mark)).toEqual(['1', '2', '3', '4', '5F'])
    expect(ejection(of('away', ROBINSON))!.t).toBe(gameTime(4, '4:21'))
    expect(ejection(of('away', THOMPSON))!.t).toBe(gameTime(4, '1:03'))
  })

  it('gives a double technical to both players, naming the other', () => {
    const jenkins = of('away', JENKINS).find(e => e.type === 'technical')!
    const slawson = of('home', SLAWSON).find(e => e.type === 'technical')!
    expect([jenkins.what, jenkins.other, jenkins.tech]).toEqual(['Double technical', 'Jalen Slawson', 1])
    expect([slawson.what, slawson.other, slawson.tech]).toEqual(['Double technical', 'Daniss Jenkins', 1])
    expect(personalFouls(of('home', SLAWSON))).toBe(0)
  })

  it('puts a technical with no player on the team', () => {
    expect(fouls.home.team.map(e => [e.what, e.t, e.team])).toEqual([['Delay of game technical', gameTime(4, '7:11'), true]])
    expect(fouls.away.team).toEqual([])
    const allTechs = (side: 'away' | 'home') => lines(GAME, side).reduce((sum, line) => sum + technicals(of(side, line.player_id)), 0)
    expect([allTechs('away'), allTechs('home')]).toEqual([6, 3])
  })

  it('describes the calls in words', () => {
    const rotation = buildRotation(GAME)!
    const stintsOf = (id: string) => rotation.away.players.find(p => p.id === id)!.stints
    const robinson = of('away', ROBINSON)
    const last = robinson.filter(e => e.t === gameTime(4, '4:21'))
    expect(callTitle(last, robinson, true)).toBe('Technicals 1 and 2 · Ejected')
    expect(callWhat(last)).toBe('Two technicals, Q4 4:21')
    expect(callAfter(last, robinson, stintsOf(ROBINSON), rotation.total)).toBe('Second technical: automatic ejection')

    const thompson = of('away', THOMPSON)
    const final = thompson.filter(e => e.t === gameTime(4, '1:03'))
    expect(callTitle(final, thompson, true)).toBe('Foul 3 of 3 + 2nd technical · Ejected')
    expect(callWhat(final)).toBe('Loose ball foul + 2nd technical, Q4 1:03')

    const first = robinson.slice(0, 1)
    expect(callTitle(first, robinson, true)).toBe('Foul 1 of 2')
    expect(callWhat(first)).toBe('Offensive foul, Q2 7:18')
    expect(callAfter(first, robinson, stintsOf(ROBINSON), rotation.total)).toMatch(/^Subbed out \d+:\d\d later$/)

    const slawson = of('home', SLAWSON)
    const slawsonStints = rotation.home.players.find(p => p.id === SLAWSON)!.stints
    expect(callWhat(slawson)).toBe('Double technical with Daniss Jenkins, Q4 10:10')
    expect(callAfter(slawson, slawson, slawsonStints, rotation.total)).toBe('Subbed out at that stoppage')

    const team = fouls.home.team
    expect(callTitle(team, team, true)).toBe('Team technical')
    expect(callAfter(team, team, [], rotation.total)).toBe('Charged to the team, not a player')
  })
})

// ── synthetic games ──

const line = (id: string, pf = ''): BoxPlayerLine => ({
  player_id: id, name: `Player ${id}`, jersey: id, position: 'G', ejected: false, on_court: false, min: '', usg: '',
  pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf, plus_minus: '',
})

function team(teamId: string, ids: string[]): BoxTeamBox {
  return {
    team_id: teamId, name: teamId, short_name: teamId, abbreviation: teamId, logo: '', color: '1D428A', record: '', score: 0, winner: false,
    linescores: [], starters: ids.map(id => line(id)), bench: [], did_not_play: [],
    totals: { min: '', usg: '', pts: '', fg: '', fg3: '', ft: '', reb: '', ast: '', tov: '', stl: '', blk: '', oreb: '', dreb: '', pf: '', plus_minus: '' },
    shooting: { fg_pct: '', fg3_pct: '', ft_pct: '', points_in_paint: '', fast_break_points: '', turnover_points: '', largest_lead: '' },
  }
}

let seq = 0
const row = (clock: string, text: string, ids: string[], teamId = 'A', period = 1): BoxPlay => {
  seq += 1
  return { id: String(seq), period, clock, wallclock: '', text, team_id: teamId, scoring: false, points: 0, away_score: 0, home_score: 0, kind: 'play', athlete_ids: ids }
}

function synthetic(plays: BoxPlay[]): GameBoxScore {
  return {
    attendance: null,
    game_id: 'g', status: 'final', status_detail: '', start_time: '', broadcast: '', venue: '', periods: ['1', '2', '3', '4'],
    away: team('A', ['a1', 'a2']), home: team('H', ['h1', 'h2']), plays,
  }
}

describe('buildFouls edge cases', () => {
  it('charges a double personal foul to both players', () => {
    const fouls = buildFouls(synthetic([row('5:00', 'Player a1 double personal foul (Player h1 draws the foul)', ['a1', 'h1'])]))!
    expect(fouls.away.players.get('a1')!.map(e => [e.mark, e.other])).toEqual([['1', 'Player h1']])
    expect(fouls.home.players.get('h1')!.map(e => [e.mark, e.other])).toEqual([['1', 'Player a1']])
  })

  it('does not count non-unsportsmanlike technicals toward T2', () => {
    const fouls = buildFouls(synthetic([
      row('9:00', 'Player a1 defensive 3-seconds (technical foul)', ['a1']),
      row('8:00', 'Player a1 flopping technical foul', ['a1']),
      row('7:00', 'Player a1 technical foul', ['a1']),
    ]))!
    expect(fouls.away.players.get('a1')!.map(e => [e.mark, e.tech])).toEqual([['T', 0], ['T', 0], ['T', 1]])
  })

  it('puts a coach’s technicals and ejection on the team, named', () => {
    const fouls = buildFouls(synthetic([
      row('8:26', 'Coach Name technical foul', ['c9'], 'H', 2),
      row('8:26', 'Coach Name technical foul', ['c9'], 'H', 2),
      row('8:26', 'Coach Name ejected', ['c9'], 'H', 2),
      row('3:10', 'Too Many Players Technical', [], 'A', 3),
      row('1:00', 'technical foul', [], 'A', 3),
    ]))!
    const home = fouls.home.team
    expect(home.map(e => [e.mark, e.what])).toEqual([['T', 'Technical on Coach Name'], ['T', 'Technical on Coach Name'], ['EJ', 'Coach Name ejected']])
    expect(callTitle(home, home, true)).toBe('2 team technicals · Ejected')
    expect(callWhat(home)).toBe('Two technicals on Coach Name, Q2 8:26')
    expect(callAfter(home, home, [], 2880)).toBe('Coach Name ejected')
    expect(fouls.away.team.map(e => e.what)).toEqual(['Too many players technical', 'Technical on a coach or the bench'])
  })

  it('names the coach in a double technical with a player', () => {
    const fouls = buildFouls(synthetic([row('8:49', 'Double technical foul: Player a1 and Coach Name', ['a1', 'c9'], 'A', 3)]))!
    expect(fouls.away.players.get('a1')!.map(e => [e.what, e.other])).toEqual([['Double technical', 'Coach Name']])
    expect(fouls.home.team).toEqual([])
  })

  it('is null without player ids', () => {
    expect(buildFouls(synthetic([{ ...row('1:00', 'Player a1 personal foul', []), athlete_ids: undefined } as unknown as ReturnType<typeof row>]))).toBeNull()
  })
})

describe('numbers and markers', () => {
  const ev = (t: number, mark: string, extra: Partial<FoulEvent> = {}): FoulEvent => ({
    t, order: t, type: 'foul', what: 'Personal foul', num: Number(mark) || 0, tech: 0, flagrant: 0, other: '', who: 'P', team: false, mark, ...extra,
  })

  it('hides foul numbers that disagree with the box score', () => {
    const list = [ev(100, '1'), ev(200, '2')]
    expect(numbersMatch(list, '2')).toBe(true)
    expect(numbersMatch(list, '3')).toBe(false)
    expect(numbersMatch(list, '')).toBe(true)
    expect(markText(list[0], false)).toBe('•')
    expect(markText(ev(300, '3F', { flagrant: 1 }), false)).toBe('F')
    expect(markText(ev(300, 'T', { type: 'technical' }), false)).toBe('T')
  })

  it('merges calls too close to tell apart and keeps the rest', () => {
    const list = [ev(100, '1'), ev(160, '2'), ev(1500, '3'), ev(2817, '4'), ev(2817, 'T2', { type: 'technical', tech: 2 }), ev(2817, 'EJ', { type: 'ejection' })]
    const groups = groupMarks(list, { w0: 0, span: 2880, width: 800, charPx: 6, minPx: 16, numbered: true })
    expect(groups.map(g => g.text)).toEqual(['1·2', '3', '4·T2·EJ'])
    // Zoomed to one quarter there is room again.
    const q1 = groupMarks(list.slice(0, 2), { w0: 0, span: 720, width: 340, charPx: 6.6, minPx: 18, numbered: true })
    expect(q1.map(g => g.text)).toEqual(['1', '2'])
  })
})
