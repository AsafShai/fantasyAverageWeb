import { describe, expect, it } from 'vitest'
import { localClock } from '../../components/boxScores/tipTime'
import { nextGameText } from '../nextGame'

const game = { game_id: '1', date: '2026-12-23', start_time: '2026-12-24T03:30:00Z', opponent_abbreviation: 'LAC', is_home: false }

describe('nextGameText', () => {
  it('says Tonight with the tip time on the slate day', () => {
    expect(nextGameText(game, '2026-12-23')).toEqual({ when: 'Tonight @ LAC', time: localClock(game.start_time) })
    expect(nextGameText({ ...game, start_time: null, is_home: true }, '2026-12-23')).toEqual({ when: 'Tonight vs LAC', time: null })
  })

  it('names the NBA day, without a time, for a later game', () => {
    expect(nextGameText(game, '2026-12-22')).toEqual({ when: 'Wed, Dec 23 @ LAC', time: null })
  })
})
