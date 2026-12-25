import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerMatchup, Projection } from '../../types/api'
import { useLineups } from '../useLineups'

const teamMinutes = vi.fn()
vi.mock('../../store/api/fantasyApi', () => ({
  useTeamMinutesMutation: () => [(body: unknown) => ({ unwrap: () => teamMinutes(body) })],
}))

function projection(minutes: number, over: Partial<Projection> = {}): Projection {
  return {
    default_minutes: minutes, base_minutes: minutes, significant: true, counted_out: false,
    out_teammates: [], status: 'green', reason: '', stats: null, ...over,
  } as Projection
}

function row(name: string, minutes: number, over: Partial<Projection> = {}, team = 'GSW'): PlayerMatchup {
  return {
    player_name: name, pro_team: team, opponent: 'DEN', is_home: true, game_date: '2026-12-25',
    injury_status: over.counted_out ? 'Out' : null, injury_source: over.counted_out ? 'report' : null,
    projection: projection(over.counted_out ? 0 : minutes, { base_minutes: minutes, ...over }),
  } as PlayerMatchup
}

const SLATE = [
  row('Curry', 30), row('Podziemski', 33), row('Lendeborg', 31),
  row('Butler', 29, { counted_out: true }), row('Tatum', 36, {}, 'BOS'),
]

/** The server's answer: everyone on the team with `minutes`, and the out players at 0. */
function answer(out: string[], minutes: number) {
  return SLATE.filter((m) => m.pro_team === 'GSW').map((m) => ({
    player_name: m.player_name,
    projection: projection(out.includes(m.player_name) ? 0 : minutes, { counted_out: out.includes(m.player_name) }),
  }))
}

const minutesOf = (rows: PlayerMatchup[], name: string) => rows.find((m) => m.player_name === name)?.projection?.default_minutes

beforeEach(() => {
  teamMinutes.mockReset()
  localStorage.clear()
})

describe('useLineups', () => {
  it('a change for the whole team moves every row of the team and no other', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result } = renderHook(() => useLineups(SLATE, true))

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(minutesOf(result.current.rows, 'Podziemski')).toBe(40))

    expect(teamMinutes).toHaveBeenCalledWith({ team: 'GSW', out: ['Butler', 'Curry'], game_date: '2026-12-25' })
    expect(minutesOf(result.current.rows, 'Lendeborg')).toBe(40)
    expect(minutesOf(result.current.rows, 'Curry')).toBe(0)
    expect(minutesOf(result.current.rows, 'Tatum')).toBe(36)
    expect(result.current.edited('GSW', 'Lendeborg')).toBe(true)
    expect(result.current.edited('BOS', 'Tatum')).toBe(false)
    expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Curry'], plays: [] }])
  })

  it('a change for one player moves only his row and leaves him out of his own list', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 25)))
    const { result } = renderHook(() => useLineups(SLATE, true))
    act(() => result.current.setScope('player'))

    expect(result.current.dialog('GSW', 'Lendeborg')?.players.map((p) => p.name)).toEqual(['Podziemski', 'Curry', 'Butler'])
    act(() => result.current.setPlays('GSW', 'Lendeborg', 'Butler', true))
    await waitFor(() => expect(minutesOf(result.current.rows, 'Lendeborg')).toBe(25))

    expect(minutesOf(result.current.rows, 'Podziemski')).toBe(33)
    expect(minutesOf(result.current.rows, 'Butler')).toBe(0)
    expect(result.current.edited('GSW', 'Lendeborg')).toBe(true)
    expect(result.current.edited('GSW', 'Podziemski')).toBe(false)
    // An Out player gets his row back only when the whole team takes him as playing.
    expect(result.current.switchedOn.has('Butler')).toBe(false)
    expect(result.current.changes).toEqual([
      { key: 'GSW|Lendeborg', team: 'GSW', player: 'Lendeborg', out: [], plays: ['Butler'] },
    ])
  })

  it('never lists a player in the list opened from his own row', () => {
    const { result } = renderHook(() => useLineups(SLATE, true))
    expect(result.current.scope).toBe('team')
    expect(result.current.dialog('GSW', 'Lendeborg')?.players.map((p) => p.name)).toEqual(['Podziemski', 'Curry', 'Butler'])
    expect(result.current.dialog('BOS', 'Tatum')?.players).toEqual([])
  })

  it('sorts by minutes or by injury status, each breaking ties by the other', () => {
    const at = (name: string, minutes: number, injury_status: string | null) => ({ ...row(name, minutes, {}, 'BOS'), injury_status })
    const slate = [
      row('Tatum', 36, {}, 'BOS'),
      at('Healthy', 24.4, null), at('Probable', 23.8, 'Probable'), at('Questionable', 20, 'Questionable'), at('Out low', 16, 'Out'),
      at('Doubtful', 18, 'Doubtful'), at('Day to day', 30, 'Day-To-Day'), at('Out high', 28, 'Out'), at('Healthy high', 32, null),
      at('Suspended', 17, 'Suspended'),
    ]
    const { result } = renderHook(() => useLineups(slate, true))
    const names = () => result.current.dialog('BOS', 'Tatum')?.players.map((p) => p.name)

    // Both 24 min on the list: the one with a status comes first.
    expect(names()).toEqual(['Healthy high', 'Day to day', 'Out high', 'Probable', 'Healthy', 'Questionable', 'Doubtful', 'Suspended', 'Out low'])
    act(() => result.current.setSort('status'))
    expect(names()).toEqual(['Out high', 'Out low', 'Suspended', 'Doubtful', 'Questionable', 'Day to day', 'Probable', 'Healthy high', 'Healthy'])
  })

  it('switching back to what the report says is no change at all', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result } = renderHook(() => useLineups(SLATE, true))

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', true))

    expect(result.current.changes).toEqual([])
    expect(minutesOf(result.current.rows, 'Podziemski')).toBe(33)
    expect(result.current.dialog('GSW', 'Podziemski')?.edited).toBe(false)
  })

  it('a failed request undoes the switch, so pressing it again asks again', async () => {
    teamMinutes.mockRejectedValueOnce({ status: 500 })
    const { result } = renderHook(() => useLineups(SLATE, true))

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.dialog('GSW', 'Podziemski')?.failed).toBe(true))
    expect(result.current.dialog('GSW', 'Podziemski')?.players.find((p) => p.name === 'Curry')?.plays).toBe(true)
    expect(result.current.changes).toEqual([])

    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(minutesOf(result.current.rows, 'Podziemski')).toBe(40))
    expect(teamMinutes).toHaveBeenCalledTimes(2)
    expect(result.current.dialog('GSW', 'Podziemski')?.failed).toBe(false)
  })

  it('a slate that moved on drops the change and asks the page to load again', async () => {
    teamMinutes.mockRejectedValueOnce({ status: 409 })
    const onStale = vi.fn()
    const { result } = renderHook(() => useLineups(SLATE, true, onStale))

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(onStale).toHaveBeenCalledTimes(1))
    expect(result.current.changes).toEqual([])
    expect(result.current.dialog('GSW', 'Podziemski')?.failed).toBe(false)
  })

  it('a change stays through a new injury report and another game day, asked again for each', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result, rerender } = renderHook(({ slate }) => useLineups(slate, true), { initialProps: { slate: SLATE } })
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))

    // A new report: Butler plays after all. Curry is still out for the visitor.
    rerender({ slate: SLATE.map((m) => (m.player_name === 'Butler' ? row('Butler', 29) : m)) })
    await waitFor(() => expect(teamMinutes).toHaveBeenLastCalledWith({ team: 'GSW', out: ['Curry'], game_date: '2026-12-25' }))
    await waitFor(() => expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Curry'], plays: [] }]))

    // Another game day: the same change, for that game.
    rerender({ slate: SLATE.map((m) => ({ ...m, game_date: '2026-12-28', opponent: 'PHO' })) })
    await waitFor(() => expect(teamMinutes).toHaveBeenLastCalledWith({ team: 'GSW', out: ['Butler', 'Curry'], game_date: '2026-12-28' }))
    await waitFor(() => expect(minutesOf(result.current.rows, 'Podziemski')).toBe(40))
    expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Curry'], plays: [] }])

    act(() => result.current.drop('GSW'))
    expect(result.current.changes).toEqual([])
  })

  it('a change that fails on another game day is asked once there, and kept for its own day', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result, rerender } = renderHook(({ slate }) => useLineups(slate, true), { initialProps: { slate: SLATE } })
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))

    teamMinutes.mockReset()
    teamMinutes.mockRejectedValue({ status: 429 })
    rerender({ slate: SLATE.map((m) => ({ ...m, game_date: '2026-12-28', opponent: 'PHO' })) })
    await waitFor(() => expect(result.current.stalled).toEqual(['GSW']))
    expect(teamMinutes).toHaveBeenCalledTimes(1)
    expect(result.current.changes).toEqual([])

    // Back on the day it was made for: still there, with its minutes, and nothing asked.
    rerender({ slate: SLATE })
    await waitFor(() => expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Curry'], plays: [] }]))
    expect(minutesOf(result.current.rows, 'Podziemski')).toBe(40)
    expect(result.current.stalled).toEqual([])
    expect(teamMinutes).toHaveBeenCalledTimes(1)
  })

  it('a stalled change is asked again on Try again', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result, rerender } = renderHook(({ slate }) => useLineups(slate, true), { initialProps: { slate: SLATE } })
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))
    teamMinutes.mockRejectedValueOnce({ status: 429 })
    rerender({ slate: SLATE.map((m) => ({ ...m, game_date: '2026-12-28', opponent: 'PHO' })) })
    await waitFor(() => expect(result.current.stalled).toEqual(['GSW']))

    act(() => result.current.retry())
    await waitFor(() => expect(result.current.changes).toHaveLength(1))
    expect(result.current.stalled).toEqual([])
  })

  it('a choice holds on a day whose report already agrees with it, and through a later change there', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result, rerender } = renderHook(({ slate }) => useLineups(slate, true), { initialProps: { slate: SLATE } })
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))

    // Another day, whose report already has Curry out: nothing of the visitor's to list.
    const later = SLATE.map((m) => ({
      ...m, game_date: '2026-12-28', opponent: 'PHO',
      ...(m.player_name === 'Curry' ? { projection: projection(0, { counted_out: true, significant: true }) } : {}),
    }))
    rerender({ slate: later })
    await waitFor(() => expect(teamMinutes).toHaveBeenLastCalledWith({ team: 'GSW', out: ['Curry', 'Butler'], game_date: '2026-12-28' }))
    await waitFor(() => expect(result.current.dialog('GSW', 'Podziemski')?.pending).toBe(false))
    expect(result.current.changes).toEqual([])
    expect(result.current.edited('GSW', 'Podziemski')).toBe(false)

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Lendeborg', false))
    await waitFor(() => expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Lendeborg'], plays: [] }]))

    // Back on the first day: Curry is still out for the visitor, and Lendeborg too.
    rerender({ slate: SLATE })
    await waitFor(() => expect(result.current.changes).toEqual([{ key: 'GSW', team: 'GSW', player: null, out: ['Curry', 'Lendeborg'], plays: [] }]))
  })

  it('two quick changes that both fail leave no change listed', async () => {
    let fail: Array<(reason: unknown) => void> = []
    teamMinutes.mockImplementation(() => new Promise((_, reject) => { fail.push(reject) }))
    const { result } = renderHook(() => useLineups(SLATE, true))

    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Lendeborg', false))
    await act(async () => { fail.forEach((reject) => reject({ status: 500 })); fail = [] })

    await waitFor(() => expect(result.current.dialog('GSW', 'Podziemski')?.failed).toBe(true))
    expect(result.current.changes).toEqual([])
    expect(result.current.edited('GSW', 'Podziemski')).toBe(false)
  })

  it("a player's own change is told against his team's, never as an empty entry", async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result } = renderHook(() => useLineups(SLATE, true))
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))

    act(() => result.current.setScope('player'))
    act(() => result.current.setPlays('GSW', 'Lendeborg', 'Curry', true))   // back in, for Lendeborg only
    await waitFor(() => expect(result.current.changes).toHaveLength(2))
    expect(result.current.changes[1]).toEqual({ key: 'GSW|Lendeborg', team: 'GSW', player: 'Lendeborg', out: [], plays: ['Curry'] })
  })

  it('lists no change where the changes do not apply', async () => {
    teamMinutes.mockImplementation(({ out }: { out: string[] }) => Promise.resolve(answer(out, 40)))
    const { result, rerender } = renderHook(({ enabled }) => useLineups(SLATE, enabled), { initialProps: { enabled: true } })
    act(() => result.current.setPlays('GSW', 'Podziemski', 'Curry', false))
    await waitFor(() => expect(result.current.changes).toHaveLength(1))

    rerender({ enabled: false })
    expect(result.current.changes).toEqual([])
    expect(minutesOf(result.current.rows, 'Podziemski')).toBe(33)
  })
})
