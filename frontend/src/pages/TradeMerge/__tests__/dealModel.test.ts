import { describe, expect, it } from 'vitest'
import {
  EMPTY_DEAL, FA, activeMoves, addTeam, dealDropTarget, dealSummary, dropOn, faShown, ownerLane, removeFreeAgents,
  removeTeam, rosterChange, sanitizeDeal, setDestination, setPool, settle, swapTeam, tick, type Deal,
} from '../dealModel'

const desk = { phone: false }
const phone = { phone: true }

describe('dealModel', () => {
  it('reads a player as on his team or a free agent', () => {
    expect(ownerLane({ status: 'ONTEAM', team_id: 4 })).toBe(4)
    expect(ownerLane({ status: 'FREEAGENT', team_id: 0 })).toBe(FA)
    expect(ownerLane({ status: 'WAIVERS', team_id: 0 })).toBe(FA)
  })

  it('starts empty and drops a stored deal that does not look like one', () => {
    expect(sanitizeDeal(null)).toEqual(EMPTY_DEAL)
    expect(sanitizeDeal({ teams: ['x', 3], moves: [{ key: 'id:1', from: 3, to: null }, { bad: 1 }] }))
      .toEqual({ ...EMPTY_DEAL, teams: [3], moves: [{ key: 'id:1', from: 3, to: null }] })
  })

  it('desktop: a player ticked on one side goes to the team on the other side', () => {
    let deal = setPool(EMPTY_DEAL, 'L', 1)
    deal = setPool(deal, 'R', 2)
    expect(deal.teams).toEqual([1, 2])
    deal = tick(deal, 'id:10', 1, desk)
    deal = tick(deal, 'id:20', 2, desk)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: 2 }, { key: 'id:20', from: 2, to: 1 }])
    // Ticking again takes him out.
    expect(tick(deal, 'id:10', 1, desk).moves).toEqual([{ key: 'id:20', from: 2, to: 1 }])
  })

  it('desktop: with Free agents on the other side a pick-up goes to the team and a team player is dropped', () => {
    let deal = setPool(EMPTY_DEAL, 'L', 1)
    deal = setPool(deal, 'R', FA)
    expect(faShown(deal)).toBe(true)
    deal = tick(deal, 'id:99', FA, desk)
    deal = tick(deal, 'id:10', 1, desk)
    expect(deal.moves).toEqual([{ key: 'id:99', from: FA, to: 1 }, { key: 'id:10', from: 1, to: FA }])
    expect(dealSummary(deal)).toBe('1 team · 0 players traded · 1 pick-up · 1 drop')
  })

  it('a player waits until a second team joins, then goes there', () => {
    let deal = tick(EMPTY_DEAL, 'id:10', 1, phone)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: null }])
    expect(activeMoves(deal)).toEqual([])
    expect(dealSummary(deal)).toBe('1 team · 0 players traded · 1 waiting')
    deal = addTeam(deal, 2)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: 2 }])
  })

  it('three teams: each player keeps his own destination, and a team that leaves takes its players back', () => {
    let deal: Deal = { ...EMPTY_DEAL, teams: [1, 2, 3] }
    deal = tick(deal, 'id:10', 1, phone)
    deal = setDestination(deal, 'id:10', 3)
    deal = tick(deal, 'id:20', 2, phone)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: 3 }, { key: 'id:20', from: 2, to: 1 }])
    deal = removeTeam(deal, 3)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: 2 }, { key: 'id:20', from: 2, to: 1 }])
    deal = removeTeam(deal, 1)
    expect(deal.moves).toEqual([{ key: 'id:20', from: 2, to: null }])
  })

  it('swapping a team takes its players out and keeps the rest', () => {
    let deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], moves: [{ key: 'a', from: 1, to: 2 }, { key: 'b', from: 2, to: 1 }] }
    deal = swapTeam(deal, 1, 5)
    expect(deal.teams).toEqual([5, 2])
    expect(deal.moves).toEqual([{ key: 'b', from: 2, to: 5 }])
  })

  it('a side list switched to another team keeps the old team only while its players move', () => {
    let deal = setPool(setPool(EMPTY_DEAL, 'L', 1), 'R', 2)
    deal = setPool(deal, 'R', 3)
    expect(deal.teams).toEqual([1, 3])
    deal = tick(deal, 'id:10', 1, desk)
    deal = setPool(deal, 'L', 4)
    expect(deal.teams).toEqual([1, 3, 4])
  })

  it('drag and drop: onto a team card, onto Free agents, onto his own card, back to a list', () => {
    let deal: Deal = { ...EMPTY_DEAL, teams: [1, 2, 3], faIn: true }
    deal = dropOn(deal, 3, 'id:10', 1)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: 3 }])
    deal = dropOn(deal, FA, 'id:10', 1)
    expect(deal.moves).toEqual([{ key: 'id:10', from: 1, to: FA }])
    // His own team's card takes him back out.
    expect(dropOn(deal, 1, 'id:10', 1).moves).toEqual([])
    expect(dropOn(deal, 'pool', 'id:10', 1).moves).toEqual([])
    // A free agent dropped on a team is picked up by it.
    expect(dropOn(deal, 2, 'id:99', FA).moves).toContainEqual({ key: 'id:99', from: FA, to: 2 })
    // A player not in the deal dropped on his own card: nothing happens.
    expect(dropOn(deal, 2, 'id:20', 2)).toBe(deal)
  })

  it('dropping on the deal itself works like ticking, and a new team joins', () => {
    const deal = setPool(setPool(EMPTY_DEAL, 'L', 1), 'R', 2)
    expect(dealDropTarget(deal, 1)).toBe(2)
    const next = dropOn(deal, 'deal', 'id:30', 5)
    expect(next.teams).toEqual([1, 2, 5])
    expect(next.moves).toEqual([{ key: 'id:30', from: 5, to: 1 }])
  })

  it('a drop list ticks players to waivers', () => {
    const deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], dropAt: 2 }
    const next = tick(deal, 'id:20', 2, desk)
    expect(next.moves).toEqual([{ key: 'id:20', from: 2, to: FA }])
    expect(next.dropAt).toBeNull()
    expect(tick({ ...EMPTY_DEAL, teams: [1, 2] }, 'id:20', 2, { phone: true, pick: { at: 2, drop: true } }).moves)
      .toEqual([{ key: 'id:20', from: 2, to: FA }])
  })

  it('counts open spots and extra players', () => {
    const deal: Deal = { ...EMPTY_DEAL, teams: [1, 2], moves: [{ key: 'a', from: 1, to: 2 }, { key: 'b', from: 1, to: 2 }, { key: 'c', from: 2, to: 1 }] }
    expect(rosterChange(deal, 2)).toBe(1)
    expect(rosterChange(deal, 1)).toBe(-1)
  })

  it('taking the free agents out removes the pick-ups and keeps the drops', () => {
    const deal: Deal = { ...EMPTY_DEAL, teams: [1], faIn: true, poolR: FA, moves: [{ key: 'a', from: FA, to: 1 }, { key: 'b', from: 1, to: FA }] }
    const next = removeFreeAgents(deal)
    expect(next.moves).toEqual([{ key: 'b', from: 1, to: FA }])
    expect(next.poolR).toBeNull()
    expect(next.faIn).toBe(false)
  })

  it('settle keeps waivers and fixes destinations of teams that left', () => {
    expect(settle([2], [{ key: 'a', from: FA, to: 9 }, { key: 'b', from: 2, to: FA }]))
      .toEqual([{ key: 'a', from: FA, to: 2 }, { key: 'b', from: 2, to: FA }])
  })
})
