import { useRef, useState, useLayoutEffect, useEffect, useMemo, useCallback } from 'react'
import {
isMockComplete,
isUserOnTheClock,
teamOnTheClock,
nextPickNumber,
totalPicks,
takenIds,
hasOpenSlotFor,
teamLabel,
groupedMoveDestinations,
type MockSession,
type MockPick,
type MockSessionPlayer,
} from '../../../utils/mockDraft'
import { useIsBelowLg } from '../../../hooks/useIsBelowLg'
import { type BoardShowBy } from './DraftBoard'
import { usePagedList } from '../../../hooks/usePagedList'
import { useAdpDetails } from '../useAdpDetails'
import { useDebounce } from '../../../hooks/useDebounce'
import type { StatsFrom } from '../../../utils/mockProjectedStandings'
import { readMockQueue, writeMockQueue } from '../../../utils/mockDraftPersistence'
import { type PickToast } from './PickToasts'
import { resolvePageSize, type PageSize } from '../../../utils/pagination'
import { matchesPositionFilter, asIndex, type PlayerSortKey, type SortDir, TOAST_MAX, TOAST_MS } from './roomShared'
import type { LastYearStats } from '../../../types/api'
import { useClickAway } from '../../../ui'
import { stablePlayerIds } from '../../../utils/draftRankings'
import { hydrateAdpPlayer, annotateDraftPicks, threeRrDisplayRounds, groupDraftPicksByTeam } from '../../../utils/adp'

export type RoomTab = 'players' | 'roster' | 'history' | 'board' | 'standings'

/** State of the draft room around the session: filters, queue, open player, board, pick messages. */
export function useMockDraftRoom({ session }: { session: MockSession }) {
  const isBelowLg = useIsBelowLg()
  const done = isMockComplete(session)
  const userTurn = isUserOnTheClock(session)
  const onClock = teamOnTheClock(session)
  const pickNow = nextPickNumber(session)
  const total = totalPicks(session)
  const taken = takenIds(session)
  const currentRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLDivElement | null>(null)
  const historyRailRef = useRef<HTMLDivElement | null>(null)
  const [viewTeam, setViewTeam] = useState(session.userTeam)
  const [moveFrom, setMoveFrom] = useState<number | null>(null)
  const [tab, setTab] = useState<RoomTab>('players')
  const [showBy, setShowBy] = useState<BoardShowBy>('round')
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 200)
  const [posFilter, setPosFilter] = useState<string | 'all'>('all')
  const [teamFilter, setTeamFilter] = useState('')
  const [statsFrom, setStatsFrom] = useState<StatsFrom>('actual')
  const [queue, setQueue] = useState<string[]>(() => {
    const taken = takenIds(session)
    return readMockQueue().filter((id) => session.players[id] && !taken.has(id))
  })
  const queueRef = useRef<string[]>([])
  useLayoutEffect(() => {
    queueRef.current = queue
  }, [queue])
  const [toasts, setToasts] = useState<PickToast[]>([])
  const seenPicks = useRef(session.picks.length)
  const wasUserTurn = useRef(false)
  const toastTimers = useRef<number[]>([])
  const [moreOpen, setMoreOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pageSize, setPageSize] = useState<PageSize>(25)
  const [playerSort, setPlayerSort] = useState<PlayerSortKey>('rk')
  const [playerSortDir, setPlayerSortDir] = useState<SortDir>('asc')

  useEffect(() => {
    writeMockQueue(queue)
  }, [queue])

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [session.picks.length])

  useEffect(() => {
    const rail = historyRailRef.current
    if (!rail) return
    rail.scrollTop = rail.scrollHeight
  }, [session.picks.length])

  // State that follows other state is adjusted while rendering rather than in
  // effects, so no frame paints the stale tab / selection first.
  const [seenDone, setSeenDone] = useState(false)
  if (done !== seenDone) {
    setSeenDone(done)
    if (done) setTab('board')
  }

  useEffect(() => {
    if (userTurn && !done && !wasUserTurn.current) setTab('players')
    wasUserTurn.current = userTurn
  }, [userTurn, done])

  const [moveFromTeam, setMoveFromTeam] = useState(viewTeam)
  if (viewTeam !== moveFromTeam) {
    setMoveFromTeam(viewTeam)
    setMoveFrom(null)
  }

  // Roster and history are their own tabs only on narrow screens.
  if (!isBelowLg && (tab === 'roster' || tab === 'history')) setTab('players')

  const [seenBelowLg, setSeenBelowLg] = useState(isBelowLg)
  if (isBelowLg !== seenBelowLg) {
    setSeenBelowLg(isBelowLg)
    if (!isBelowLg) {
      setMoreOpen(false)
      setSelectedId(null)
    }
  }

  useEffect(() => {
    const prev = seenPicks.current
    const added = session.picks.slice(prev)
    seenPicks.current = session.picks.length
    if (!added.length) return
    const queued = new Set(queueRef.current)
    const nextToasts = added
      .map((pk) => ({
        id: pk.pick,
        pick: pk.pick,
        team: pk.team,
        playerName: session.players[pk.playerId]?.name ?? 'a player',
        fromQueue: pk.team !== session.userTeam && queued.has(pk.playerId),
      }))
      .filter((t) => isBelowLg || t.fromQueue)
    const takenNow = new Set(added.map((pk) => pk.playerId))
    setQueue((cur) => cur.filter((id) => !takenNow.has(id)))
    setToasts((cur) => [...cur, ...nextToasts].slice(-TOAST_MAX))
    for (const toast of nextToasts) {
      const timer = window.setTimeout(() => {
        setToasts((cur) => cur.filter((t) => t.id !== toast.id))
      }, TOAST_MS)
      toastTimers.current.push(timer)
    }
  }, [session.picks, session.players, session.userTeam, isBelowLg])

  useEffect(
    () => () => {
      for (const timer of toastTimers.current) window.clearTimeout(timer)
    },
    [],
  )

  useClickAway(moreRef, () => setMoreOpen(false), { open: moreOpen })

  const nbaTeams = useMemo(() => {
    const set = new Set<string>()
    for (const player of Object.values(session.players)) {
      if (player.team_abbr) set.add(player.team_abbr)
    }
    return [...set].sort()
  }, [session.players])

  const userRank = useMemo(() => {
    const map = new Map<string, number>()
    session.userOrder.forEach((id, i) => map.set(id, i + 1))
    return map
  }, [session.userOrder])

  const adpRank = useMemo(() => {
    const map = new Map<string, number>()
    session.defaultOrder.forEach((id, i) => map.set(id, i + 1))
    return map
  }, [session.defaultOrder])

  const pickByPlayer = useMemo(() => {
    const map = new Map<string, MockPick>()
    for (const pk of session.picks) map.set(pk.playerId, pk)
    return map
  }, [session.picks])

  const queuedPlayers = useMemo(
    () =>
      queue
        .map((id) => session.players[id])
        .filter((p): p is MockSessionPlayer => Boolean(p) && !taken.has(p.id)),
    [queue, session.players, taken],
  )
  const reserved = useMemo(() => new Set(session.untouchableIds ?? []), [session.untouchableIds])
  const untouchablePlayers = useMemo(
    () =>
      (session.untouchableIds ?? [])
        .map((id) => session.players[id])
        .filter((p): p is MockSessionPlayer => Boolean(p) && !taken.has(p.id)),
    [session.untouchableIds, session.players, taken],
  )
  const userRoster = session.rosters[session.userTeam] ?? []
  const canRoster = (player: MockSessionPlayer) => hasOpenSlotFor(userRoster, player.positions)
  const suggested = queuedPlayers.find(canRoster)
  const queuedSet = useMemo(() => new Set(queue), [queue])
  const isSearching = debouncedSearch.trim().length > 0

  const listed = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    const ids = q ? session.defaultOrder : session.userOrder
    return ids
      .map((id) => session.players[id])
      .filter((p): p is MockSessionPlayer => Boolean(p))
      .filter((p) => {
        if (!q && taken.has(p.id)) return false
        if (q && !p.name.toLowerCase().includes(q)) return false
        if (teamFilter && p.team_abbr !== teamFilter) return false
        if (posFilter !== 'all' && !matchesPositionFilter(p.positions, posFilter)) return false
        return true
      })
  }, [session.defaultOrder, session.userOrder, session.players, taken, debouncedSearch, teamFilter, posFilter])

  const handlePlayerSort = (key: PlayerSortKey) => {
    if (playerSort === key) {
      setPlayerSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
      return
    }
    setPlayerSort(key)
    setPlayerSortDir(key === 'rk' || key === 'name' ? 'asc' : 'desc')
  }

  const resolvedPageSize = resolvePageSize(pageSize)
  const { setPage, safePage, totalPages, slice: pageSlice, from, to } = usePagedList(
    listed,
    resolvedPageSize,
    JSON.stringify([debouncedSearch, teamFilter, posFilter, resolvedPageSize]),
  )
  const neededDetailIds = useMemo(
    () => stablePlayerIds([...pageSlice.map((p) => p.id), ...queue, ...(selectedId ? [selectedId] : []), ...session.picks.map((pk) => pk.playerId)]),
    [pageSlice, queue, selectedId, session.picks],
  )
  const { detailsById } = useAdpDetails(neededDetailIds, { ranked_only: false })

  const paged = useMemo(() => {
    const rankOf = (id: string) => (isSearching ? adpRank.get(id) : userRank.get(id)) ?? Number.POSITIVE_INFINITY
    if (playerSort === 'rk' && playerSortDir === 'asc') return pageSlice
    return [...pageSlice].sort((a, b) => {
      if (playerSort === 'rk') return rankOf(b.id) - rankOf(a.id)
      if (playerSort === 'name') {
        const cmp = a.name.localeCompare(b.name)
        return playerSortDir === 'asc' ? cmp : -cmp
      }
      const statsA = statsFrom === 'projection' ? detailsById.get(a.id)?.projection : detailsById.get(a.id)?.last_year
      const statsB = statsFrom === 'projection' ? detailsById.get(b.id)?.projection : detailsById.get(b.id)?.last_year
      const va = statsA?.[playerSort]
      const vb = statsB?.[playerSort]
      if (va == null && vb == null) return rankOf(a.id) - rankOf(b.id)
      if (va == null) return 1
      if (vb == null) return -1
      const cmp = va - vb
      if (cmp !== 0) return playerSortDir === 'asc' ? cmp : -cmp
      return rankOf(a.id) - rankOf(b.id)
    })
  }, [pageSlice, playerSort, playerSortDir, isSearching, adpRank, userRank, statsFrom, detailsById])

  const boardPicks = useMemo(() => {
    const ordered = session.picks.map((pk) => hydrateAdpPlayer(asIndex(session.players[pk.playerId]), detailsById.get(pk.playerId)))
    return annotateDraftPicks(ordered, session.teams, session.threeRr).map((entry, i) => {
      const pk = session.picks[i]
      return pk ? { ...entry, pick: pk.pick, team: pk.team, round: pk.round, pickInRound: pk.pickInRound } : entry
    })
  }, [session, detailsById])
  const boardRounds = useMemo(() => threeRrDisplayRounds(boardPicks, session.teams), [boardPicks, session.teams])
  const boardTeams = useMemo(() => groupDraftPicksByTeam(boardPicks, session.teams), [boardPicks, session.teams])

  const clockTitle = done
    ? 'Draft complete'
    : userTurn
      ? 'You’re on the clock'
      : `Drafting: ${onClock != null ? teamLabel(onClock, session.userTeam) : '—'}`

  const clockUnlimited = userTurn && session.userClockSec === 0
  const whoIsUp = done
    ? 'Draft complete'
    : userTurn
      ? 'You are on the clock'
      : onClock != null
        ? `${teamLabel(onClock, session.userTeam)} is on the clock`
        : '—'

  const toggleQueue = useCallback((id: string) => {
    setQueue((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }, [setQueue])
  const openPlayer = useCallback((id: string) => {
    setSelectedId(id)
  }, [setSelectedId])

  const selectedPlayer = selectedId ? session.players[selectedId] : undefined
  const selectedFull = selectedId ? detailsById.get(selectedId) : undefined
  const selectedMade = selectedId ? pickByPlayer.get(selectedId) : undefined
  const selectedStats: LastYearStats | null | undefined =
    statsFrom === 'projection' ? selectedFull?.projection : selectedFull?.last_year

  const moveRoster = session.rosters[viewTeam] ?? []
  const moveRow = moveFrom != null ? moveRoster[moveFrom] : undefined
  const moveDests = moveFrom != null ? groupedMoveDestinations(moveRoster, moveFrom) : []

  return {
    isBelowLg, done, userTurn, onClock, pickNow, total, currentRef, moreRef, historyRailRef, viewTeam, setViewTeam,
    moveFrom, setMoveFrom, tab, setTab, showBy, setShowBy, search, setSearch, posFilter, setPosFilter, teamFilter,
    setTeamFilter, statsFrom, setStatsFrom, setQueue, toasts, moreOpen, setMoreOpen, setSelectedId, setPage,
    setPageSize, playerSort, playerSortDir, detailsById, nbaTeams, userRank, adpRank, pickByPlayer, queuedPlayers,
    reserved, untouchablePlayers, canRoster, suggested, queuedSet, isSearching, listed, handlePlayerSort,
    resolvedPageSize, totalPages, safePage, paged, from, to, boardRounds, boardTeams, clockTitle, clockUnlimited,
    whoIsUp, toggleQueue, openPlayer, selectedPlayer, selectedFull, selectedMade, selectedStats, moveRow, moveDests,
  }
}
