import {
useSensors,
useSensor,
PointerSensor,
KeyboardSensor, type DragStartEvent,
type DragOverEvent
} from '@dnd-kit/core'
import { useState, useRef, useMemo, useEffect, useCallback } from 'react'
import { sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable'
import { usePersistedState } from '../../../hooks/usePersistedState'
import type { AdpMetric, ProviderMeta, AdpPlayer } from '../../../types/api'
import {
DEFAULT_DRAFT_METRIC,
withIndexBlends,
hydrateAdpPlayer,
shortSeasonLabel,
nextShortSeasonLabel
} from '../../../utils/adp'
import { useBlendSites } from '../../../hooks/useBlendSites'
import { useGetAdpIndexQuery } from '../../../store/api/fantasyApi'
import {
EMPTY_RANKINGS,
mergeIdsIntoRankings,
rankingsEqual,
orderedPlayers,
stablePlayerIds,
moveId,
type DraftRankingsState,
} from '../../../utils/draftRankings'
import { downloadCsv, toCsv, rankingsExportRows, rankingsCsvFileError, parseRankingsCsvImport, type RankingsCsvImportResult } from '../../../utils/draftCsv'
import { type StatsFrom } from './RankRow'
import { resolvePageSize, type PageSize } from '../../../utils/pagination'
import { useIsBelowLg } from '../../../hooks/useIsBelowLg'
import { usePagedList } from '../../../hooks/usePagedList'
import { useAdpDetails } from '../useAdpDetails'
import { useDebounce } from '../../../hooks/useDebounce'
import { pingEspnHelper, sendEspnRankings, toEspnRankingsPayload } from '../../../utils/espnRankingsBridge'
import { isPopupOpen, useClickAway, useOpenFocus } from '../../../ui'

/** The pre-draft board: order, undo, saving, filters, paging, drag and drop, import and export. */
export function usePreDraftRankings() {
  const [source, setSource] = usePersistedState<AdpMetric>('draft.rankings.source', DEFAULT_DRAFT_METRIC)
  const [providers, setProviders] = useState<ProviderMeta[] | undefined>(undefined)
  const { sites, available, toggle: toggleSite, sitesParam, rankSitesParam, weights } = useBlendSites(
    source,
    providers,
  )
  const {
    data: index,
    isLoading,
    error,
  } = useGetAdpIndexQuery({ sites: sitesParam, rank_sites: rankSitesParam, metric: source })
  const [saved, setSaved] = usePersistedState<DraftRankingsState>('draft.rankings', EMPTY_RANKINGS())
  const [working, setWorking] = useState<DraftRankingsState>(saved)
  const undoRef = useRef<DraftRankingsState[]>([])
  const redoRef = useRef<DraftRankingsState[]>([])
  const dragOriginRef = useRef<DraftRankingsState | null>(null)
  const didReorderRef = useRef(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [posFilter, setPosFilter] = useState<string[]>([])
  const [teamFilter, setTeamFilter] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [movePlayerId, setMovePlayerId] = useState<string | null>(null)
  const [movePreviewIds, setMovePreviewIds] = useState<string[]>([])
  const [detailsSeason, setDetailsSeason] = useState<{ last?: string; proj?: string }>({})
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [espnMsg, setEspnMsg] = useState<string | null>(null)
  const [espnHelper, setEspnHelper] = useState(false)
  const [espnHelpOpen, setEspnHelpOpen] = useState(false)
  const [pendingImport, setPendingImport] = useState<Extract<RankingsCsvImportResult, { ok: true }> | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [statsFrom, setStatsFrom] = usePersistedState<StatsFrom>('draft.rankings.statsFrom', 'actual')
  const [pageSize, setPageSize] = usePersistedState<PageSize>('draft.rankings.pageSize', 50)
  const resetMenuRef = useRef<HTMLDivElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const isBelowLg = useIsBelowLg()
  const debouncedSearch = useDebounce(search, 200)
  const posKey = posFilter.join(',')

  const players = useMemo(() => index?.players ?? [], [index])
  const season = index?.season_label || '2025-26'
  const playerIds = useMemo(() => players.map((p) => p.id), [players])
  const board = useMemo(() => mergeIdsIntoRankings(working, playerIds, season), [working, playerIds, season])
  const savedBoard = useMemo(() => mergeIdsIntoRankings(saved, playerIds, season), [saved, playerIds, season])
  const dirty = !rankingsEqual(board, savedBoard)
  const savedRankById = useMemo(() => {
    if (!saved.order.length) return null
    return new Map(saved.order.map((id, i) => [id, i + 1]))
  }, [saved.order])

  useEffect(() => {
    if (!dirty) return
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [dirty])

  useEffect(() => {
    let cancelled = false
    const tick = () => {
      void pingEspnHelper().then((ok) => {
        if (!cancelled) setEspnHelper(ok)
      })
    }
    tick()
    const id = window.setInterval(tick, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  useClickAway(resetMenuRef, () => setResetOpen(false), { open: resetOpen })
  useClickAway(moreMenuRef, () => setMoreOpen(false), { open: moreOpen })
  useOpenFocus(resetMenuRef, resetOpen)
  useOpenFocus(moreMenuRef, moreOpen)

  const commit = useCallback(
    (next: DraftRankingsState) => {
      undoRef.current = [...undoRef.current, board].slice(-50)
      redoRef.current = []
      setWorking(next)
    },
    [board],
  )

  const saveRankings = useCallback(() => {
    setSaved(board)
    undoRef.current = []
    redoRef.current = []
  }, [board, setSaved])

  const restoreSaved = () => {
    if (!dirty) return
    commit(savedBoard)
    setResetOpen(false)
  }

  const resetToBlend = () => {
    commit({ ...board, order: playerIds })
    setResetOpen(false)
  }

  // Switching source reorders the board, so it is an edit like any other: it goes through
  // commit (undoable, marks the board dirty) and never silently rewrites a saved board.
  const appliedSourceRef = useRef<AdpMetric | null>(null)
  useEffect(() => {
    if (!playerIds.length) return
    if (appliedSourceRef.current === null) {
      appliedSourceRef.current = source
      return
    }
    if (appliedSourceRef.current === source) return
    appliedSourceRef.current = source
    commit({ ...board, order: playerIds })
  }, [source, playerIds, board, commit])

  const ordered = useMemo(() => orderedPlayers(players, board.order), [players, board.order])
  const teams = index?.teams ?? []

  const visible = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    return ordered.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !(p.team_abbr || '').toLowerCase().includes(q)) return false
      if (teamFilter && p.team_abbr !== teamFilter) return false
      if (posFilter.length && !posFilter.some((pos) => p.positions.includes(pos))) return false
      return true
    })
  }, [ordered, debouncedSearch, teamFilter, posFilter])

  const resolvedPageSize: PageSize = resolvePageSize(pageSize)
  const { setPage, safePage, totalPages, slice: paged, from, to } = usePagedList(
    visible,
    resolvedPageSize,
    JSON.stringify([debouncedSearch, teamFilter, posKey, resolvedPageSize]),
  )

  const neededDetailIds = useMemo(() => {
    const ids = paged.map((p) => p.id)
    ids.push(...movePreviewIds)
    if (movePlayerId) ids.push(movePlayerId)
    if (activeId) ids.push(activeId)
    if (selectedId) ids.push(selectedId)
    return stablePlayerIds(ids)
  }, [paged, movePreviewIds, movePlayerId, activeId, selectedId])
  const { detailsById, batch: details } = useAdpDetails(neededDetailIds)
  if (details?.providers?.length && details.providers !== providers) setProviders(details.providers)
  // The seasons the stats are from: kept, as a later batch may not name them.
  const lastSeason = details?.last_year_season ?? undefined
  const projSeason = details?.projection_season ?? undefined
  if ((lastSeason || projSeason) && (detailsSeason.last !== lastSeason || detailsSeason.proj !== projSeason)) {
    setDetailsSeason({ last: lastSeason, proj: projSeason })
  }
  const onMoveNeedIds = useCallback((ids: string[]) => {
    setMovePreviewIds((prev) => {
      const next = stablePlayerIds(ids)
      if (prev.length === next.length && prev.every((id, i) => id === next[i])) return prev
      return next
    })
  }, [])
  const closeMoveTo = useCallback(() => {
    setMovePlayerId(null)
    setMovePreviewIds([])
  }, [])
  const playersById = useMemo(() => {
    const next = new Map<string, AdpPlayer>()
    for (const p of players) next.set(p.id, withIndexBlends(hydrateAdpPlayer(p, detailsById.get(p.id)), p))
    return next
  }, [players, detailsById])
  const pagedFull = useMemo(
    () => paged.map((p) => playersById.get(p.id)).filter((p): p is AdpPlayer => p != null),
    [paged, playersById],
  )
  const rankById = useMemo(() => {
    const next = new Map<string, number>()
    board.order.forEach((id, i) => next.set(id, i + 1))
    return next
  }, [board.order])
  const selectPlayer = useCallback((id: string) => {
    setSelectedId((cur) => (cur === id ? null : id))
  }, [])
  const startMoveTo = useCallback((id: string) => {
    setSelectedId(id)
    setMovePlayerId(id)
  }, [])
  const resolvedStatsFrom: StatsFrom = statsFrom === 'projection' ? 'projection' : 'actual'
  const actualSeasonShort = shortSeasonLabel(details?.last_year_season || detailsSeason.last) || '25/26'
  const projectionSeason = details?.projection_season || detailsSeason.proj
  const projectionSeasonShort =
    shortSeasonLabel(projectionSeason) || nextShortSeasonLabel(details?.last_year_season || detailsSeason.last)
  const statsTitle =
    resolvedStatsFrom === 'projection'
      ? `ESPN per-game projections for ${projectionSeason || projectionSeasonShort}`
      : `Per-game averages from ${details?.last_year_season || detailsSeason.last || 'last season'}. Blank if they did not play.`
  const playerStats = (p: AdpPlayer) => (resolvedStatsFrom === 'projection' ? p.projection : p.last_year)

  const selectedPlayer = selectedId ? playersById.get(selectedId) ?? null : null
  const selectedRank = selectedId ? rankById.get(selectedId) ?? 0 : 0
  const movePlayer = movePlayerId ? playersById.get(movePlayerId) ?? null : null
  const moveRank = movePlayerId ? rankById.get(movePlayerId) ?? 0 : 0
  const activePlayer = activeId ? playersById.get(activeId) ?? null : null
  const activeRank = activeId ? rankById.get(activeId) ?? 0 : 0

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onDragStart = (event: DragStartEvent) => {
    dragOriginRef.current = board
    didReorderRef.current = false
    setActiveId(String(event.active.id))
    setSelectedId(String(event.active.id))
  }

  const onDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    setWorking((prev) => {
      const merged = mergeIdsIntoRankings(prev, playerIds, season)
      const oldIndex = merged.order.indexOf(String(active.id))
      const newIndex = merged.order.indexOf(String(over.id))
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return prev
      didReorderRef.current = true
      return { ...merged, order: arrayMove(merged.order, oldIndex, newIndex) }
    })
  }

  const finishDrag = (cancelled: boolean) => {
    const origin = dragOriginRef.current
    dragOriginRef.current = null
    setActiveId(null)
    if (cancelled) {
      if (origin) setWorking(origin)
      didReorderRef.current = false
      return
    }
    if (didReorderRef.current && origin) {
      undoRef.current = [...undoRef.current, origin].slice(-50)
      redoRef.current = []
    }
    didReorderRef.current = false
  }

  const onDragEnd = () => finishDrag(false)
  const onDragCancel = () => finishDrag(true)

  const revealRank = useCallback(
    (index: number) => {
      const nextPage = Math.floor(Math.max(0, index) / resolvedPageSize) + 1
      setPage(nextPage)
    },
    [resolvedPageSize, setPage],
  )

  const moveSelected = useCallback(
    (delta: number) => {
      if (!selectedId) return
      const fromIdx = board.order.indexOf(selectedId)
      if (fromIdx < 0) return
      const nextIndex = Math.max(0, Math.min(board.order.length - 1, fromIdx + delta))
      if (nextIndex === fromIdx) return
      commit({ ...board, order: moveId(board.order, selectedId, nextIndex) })
      revealRank(nextIndex)
    },
    [board, commit, revealRank, selectedId],
  )

  const confirmMoveTo = (id: string, rank: number) => {
    const nextOrder = moveId(board.order, id, rank - 1)
    const same = nextOrder.length === board.order.length && nextOrder.every((x, i) => x === board.order[i])
    if (!same) commit({ ...board, order: nextOrder })
    closeMoveTo()
    setSelectedId(id)
    revealRank(rank - 1)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (dirty) saveRankings()
        return
      }
      if (typing) return
      if (movePlayerId || pendingImport || espnHelpOpen) return
      // A menu, a list or a row being dragged by keyboard has these keys first.
      const taken = e.defaultPrevented || isPopupOpen() || activeId !== null
      if (e.key === 'Escape') {
        if (!taken) setSelectedId(null)
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          const next = redoRef.current.pop()
          if (!next) return
          undoRef.current.push(board)
          setWorking(next)
        } else {
          const prev = undoRef.current.pop()
          if (!prev) return
          redoRef.current.push(board)
          setWorking(prev)
        }
        return
      }
      if (taken || target?.tagName === 'SELECT') return
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveSelected(-1)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveSelected(1)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [board, dirty, activeId, movePlayerId, pendingImport, espnHelpOpen, moveSelected, saveRankings])

  const exportCsv = () => {
    downloadCsv('pre-draft-rankings.csv', toCsv(rankingsExportRows(ordered)))
  }

  const applyOnEspn = async () => {
    setMoreOpen(false)
    const helper = await pingEspnHelper()
    setEspnHelper(helper)
    if (!helper) {
      setEspnHelpOpen(true)
      return
    }
    setEspnHelpOpen(false)
    const stored = await sendEspnRankings(toEspnRankingsPayload(ordered))
    if (!stored) {
      setEspnMsg('The helper is on, but this tab could not talk to it. Reload this page and click Apply on ESPN again.')
      return
    }
    setEspnMsg(
      `Sent ${ordered.length} players. Open ESPN Edit Draft Strategy, click Apply order in the helper, then click Save Rankings yourself.`,
    )
  }

  const importCsv = (file: File) => {
    const fileError = rankingsCsvFileError(file)
    if (fileError) {
      setImportMsg(fileError)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const result = parseRankingsCsvImport(
        String(reader.result || ''),
        players.map((p) => ({ id: p.id, name: p.name })),
      )
      if (!result.ok) {
        setImportMsg(result.error)
        return
      }
      setPendingImport(result)
    }
    reader.readAsText(file)
  }

  const confirmPendingImport = () => {
    if (!pendingImport) return
    commit({ ...board, order: pendingImport.order })
    setImportMsg(
      pendingImport.unknown.length
        ? `Imported ${pendingImport.matched} players. Unmatched: ${pendingImport.unknown.slice(0, 8).join(', ')}${pendingImport.unknown.length > 8 ? '…' : ''}`
        : `Imported ${pendingImport.matched} players.`,
    )
    setPendingImport(null)
  }

  const goToPage = (next: number) => {
    setPage(Math.min(Math.max(1, next), totalPages))
    listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const undo = () => {
    const prev = undoRef.current.pop()
    if (!prev) return
    redoRef.current.push(board)
    setWorking(prev)
  }
  const redo = () => {
    const next = redoRef.current.pop()
    if (!next) return
    undoRef.current.push(board)
    setWorking(next)
  }

  return {
    source, setSource, sites, available, toggleSite, weights, isLoading, error, activeId, search, setSearch, posFilter,
    setPosFilter, teamFilter, setTeamFilter, selectedId, setSelectedId, setMovePlayerId, importMsg, espnMsg,
    espnHelper, espnHelpOpen, setEspnHelpOpen, pendingImport, setPendingImport, resetOpen, setResetOpen, moreOpen,
    setMoreOpen, setStatsFrom, setPageSize, resetMenuRef, moreMenuRef, fileRef, listRef, isBelowLg, board, dirty,
    savedRankById, saveRankings, restoreSaved, resetToBlend, teams, visible, resolvedPageSize, totalPages, safePage,
    from, to, onMoveNeedIds, closeMoveTo, playersById, pagedFull, rankById, selectPlayer, startMoveTo,
    resolvedStatsFrom, actualSeasonShort, projectionSeasonShort, statsTitle, playerStats, selectedPlayer, selectedRank,
    movePlayer, moveRank, activePlayer, activeRank, sensors, onDragStart, onDragOver, onDragEnd, onDragCancel,
    moveSelected, confirmMoveTo, exportCsv, applyOnEspn, importCsv, confirmPendingImport, goToPage, undo, redo,
  }
}
