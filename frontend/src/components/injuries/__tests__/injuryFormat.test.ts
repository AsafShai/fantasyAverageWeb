import { describe, expect, it } from 'vitest'
import type { InjuryRecord } from '../../../types/injury'
import { parseGameParts } from '../injuryFormat'

const at = (game_time_utc: string) => parseGameParts({ game: '07:30 (ET) DAL@BOS', game_time_utc } as InjuryRecord)

describe('parseGameParts', () => {
  it.each(['2026-12-25T00:30:00Z', '2026-01-05T09:05:00Z', '2026-07-04T12:00:00Z', 'not a date'])(
    'writes %s as toLocaleDateString and toLocaleTimeString do', iso => {
      const d = new Date(iso)
      const date = d.toLocaleDateString([], { month: 'numeric', day: 'numeric' })
      const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      expect(at(iso)).toEqual({ gameTime: `${date} ${time}`, matchup: 'DAL@BOS', gameTimeMs: d.getTime() })
    })
})
