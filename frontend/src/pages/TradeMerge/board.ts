import { useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { useMyTeam } from '../../context/MyTeamContext'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import {
  FA, addFreeAgents, addTeam, defaultDestination, faShown, ownerLane, removeFreeAgents, removeTeam, rosterChange, swapTeam, tick,
  type LaneId, type PickContext,
} from './dealModel'
import { useTM } from './context'
import { matchPlayers, useLanes } from './helpers'

/** The open player list and what is typed in it: the league search ('ALL'), a team's list, or the free agents. */
export type Pick = (PickContext & { q: string }) | null

/** Everything "The deal" card needs, on desktop and phone: the lanes, the league search and the teams left to add. */
export function useDealBoard() {
  const { data, deal, setDeal } = useTM()
  const { myTeamId, isMyTeam } = useMyTeam()
  const lanes = useLanes()
  // One list open at a time.
  const [pick, setPick] = useState<Pick>(null)
  const close = () => setPick(null)
  const free = leadWithMyTeam(data.teams.filter(t => !deal.teams.includes(t.team_id)), myTeamId)
  const faIn = faShown(deal)
  const empty = !deal.teams.length && !faIn
  const slot = deal.teams.length + (faIn ? 1 : 0) < 2
  const partnerOptions = [
    ...free.map(t => ({ value: String(t.team_id), label: fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id)) })),
    ...(faIn ? [] : [{ value: String(FA), label: 'Free agents' }]),
  ]
  const onPartner = (v: string) => {
    if (!v) return
    const id = Number(v)
    if (id === FA) { setDeal(addFreeAgents); setPick({ at: FA, q: '' }) } else { setDeal(d => addTeam(d, id)); setPick({ at: id, q: '' }) }
  }
  // A team's list stays open so several players can be ticked (Done or a click outside closes it);
  // a pick from the league search closes it, so the deal is in view again.
  const toggle = (key: string, owner: LaneId) => { setDeal(d => tick(d, key, owner, { phone: true, pick })) }
  const searchOpen = pick?.at === 'ALL' && pick.q.trim().length > 0
  const matches = searchOpen ? matchPlayers(data.scored, pick!.q, data.totalZ) : []

  return {
    deal,
    lanes,
    pick,
    setPick,
    close,
    toggle,
    /** Nothing in the deal yet. */
    empty,
    /** Room for the second side: show "Trade with" instead of "+ Add a team". */
    slot,
    slotLabel: deal.teams.length ? 'Trade with' : faIn ? 'Who picks them up?' : 'Team',
    slotAria: deal.teams.length ? 'Trade with' : 'Choose a team',
    partnerOptions,
    onPartner,
    searchOpen,
    matches,
  }
}

/** One team in the deal (or the free agents): its pool, open list, hint and roster count. */
export function useDealLane(id: LaneId, pick: Pick, setPick: (p: Pick) => void) {
  const tm = useTM()
  const { data, deal, setDeal, laneName } = tm
  const { myTeamId, isMyTeam } = useMyTeam()
  const isFa = id === FA
  const open = pick?.at === id
  const sends = deal.moves.filter(m => m.from === id)
  const change = isFa ? 0 : rosterChange(deal, id)
  const rosterSize = isFa ? 0 : data.scored.filter(s => s.player.status === 'ONTEAM' && s.player.team_id === id).length
  const pool = data.scored.filter(s => ownerLane(s.player) === id)
  const matches = open ? matchPlayers(pool, pick!.q, data.totalZ) : []
  const limit = isFa ? 10 : 20
  const placeholder = open && pick?.drop ? 'Pick who to drop...' : isFa ? 'Add free agents...' : 'Add players to send...'
  let hint: string
  if (isFa) {
    const by = defaultDestination(deal.teams, FA, pick?.dest ?? deal.faFor)
    hint = by != null ? `Picked up by ${laneName(by)}.${deal.teams.length > 1 ? ' You can change it on the player.' : ''}` : 'They wait until a team joins to pick them up.'
  } else {
    const to = defaultDestination(deal.teams, id)
    hint = pick?.drop ? `Pick who ${laneName(id)} drops to waivers.`
      : to != null ? `They go to ${laneName(to)}.${deal.teams.length > 2 ? ' You can change it on the player.' : ''}` : 'They wait until another team joins.'
  }
  const teamOptions = leadWithMyTeam(data.teams.filter(t => t.team_id === id || !deal.teams.includes(t.team_id)), myTeamId)

  return {
    ...tm,
    myTeamId,
    isMyTeam,
    isFa,
    open,
    sends,
    /** Players over (+) or open spots (−) once the deal is done. */
    change,
    rosterSize,
    poolSize: pool.length,
    hint,
    matches: matches.slice(0, limit),
    more: matches.length > limit ? `${matches.length - limit} more: type a name` : '',
    noMatch: pick?.q.trim() ? 'No player by that name.' : 'No players here.',
    placeholder,
    teamOptions: teamOptions.map(t => ({ value: t.team_id, label: fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id)) })),
    setTeam: (teamId: number) => {
      setDeal(d => swapTeam(d, id, teamId))
      setPick(null)
    },
    remove: () => {
      setDeal(d => (isFa ? removeFreeAgents(d) : removeTeam(d, id)))
      setPick(null)
    },
    removeLabel: isFa ? 'Take free agents out of the deal' : `Take ${laneName(id)} out of the deal`,
    chooseDrop: () => setPick({ at: id, q: '', drop: true }),
    fillSpot: () => {
      setDeal(d => ({ ...addFreeAgents(d), faFor: id }))
      setPick({ at: FA, q: '', dest: id })
    },
    /** Props of the "Add players" search box. */
    search: {
      type: 'search' as const,
      'aria-label': placeholder,
      placeholder,
      value: open ? pick!.q : '',
      onClick: () => { if (!open) setPick({ at: id, q: '' }) },
      onFocus: () => { if (!open) setPick({ at: id, q: '' }) },
      onChange: (e: ChangeEvent<HTMLInputElement>) => setPick({ ...(open ? pick! : { at: id }), q: e.target.value }),
      onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Escape') setPick(null) },
    },
  }
}
