import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { BoxScoreGame, BoxTeamSide } from '../../../types/boxScore'
import { GameLines } from '../panel/GameLines'

const side = (abbreviation: string): BoxTeamSide => ({
  team_id: abbreviation, name: abbreviation, short_name: abbreviation, abbreviation,
  logo: '', color: '', record: '', score: null, winner: false,
})
const text = (odds: BoxScoreGame['odds']) => render(<GameLines game={{
  game_id: '1', status: 'scheduled', status_detail: '', start_time: '', broadcast: '', venue: '',
  away: side('LAL'), home: side('NO'), odds, counts: true,
}} />).container.textContent

it.each([
  [{ home_spread: 12.5, total: 226.5 }, 'Spread LAL -12.5Total 226.5'],
  [{ home_spread: -3, total: null }, 'Spread NO -3'],
  [{ home_spread: 0, total: 220 }, "Spread Pick'emTotal 220"],
  [null, ''],
])('names the favorite and leaves out a line that is not up', (odds, expected) => {
  expect(text(odds)).toBe(expected)
})
