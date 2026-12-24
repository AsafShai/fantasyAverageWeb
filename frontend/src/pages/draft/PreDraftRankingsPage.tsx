import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragOverEvent,
  type DragStartEvent,
  type Modifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useGetAdpIndexQuery, useGetAdpQuery } from '../../store/api/fantasyApi'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useBlendSites } from '../../hooks/useBlendSites'
import BlendWeightsPanel from '../../components/draft/BlendWeightsPanel'
import { useDebounce } from '../../hooks/useDebounce'
import { useIsBelowLg } from '../../hooks/useIsBelowLg'
import { getErrorMessage } from '../../utils/errorMessage'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import PlayerIdentityCell from '../../components/draft/PlayerIdentityCell'
import PaginationBar from '../../components/draft/PaginationBar'
import { resolvePageSize, type PageSize } from '../../utils/pagination'
import PlayerDetailSheet from '../../components/draft/PlayerDetailSheet'
import MoveToModal from '../../components/draft/MoveToModal'
import {
  BLEND_LABEL,
  DEFAULT_DRAFT_METRIC,
  LAST_YEAR_COLS,
  SITE_LABEL,
  blendRankValue,
  blendValue,
  formatAdp,
  formatLastYearStat,
  hydrateAdpPlayer,
  nextShortSeasonLabel,
  shortSeasonLabel,
  withIndexBlends,
} from '../../utils/adp'
import { downloadCsv, parseRankingsCsvImport, rankingsCsvFileError, rankingsExportRows, toCsv, type RankingsCsvImportResult } from '../../utils/draftCsv'
import { pingEspnHelper, sendEspnRankings, toEspnRankingsPayload } from '../../utils/espnRankingsBridge'
import EspnHelperInstallDialog from '../../components/draft/EspnHelperInstallDialog'
import {
  EMPTY_RANKINGS,
  mergeIdsIntoRankings,
  moveId,
  orderedPlayers,
  rankingsEqual,
  stablePlayerIds,
  type DraftRankingsState,
} from '../../utils/draftRankings'
import type { AdpMetric, AdpPlayer, LastYearStats, ProviderMeta } from '../../types/api'
import { Button, Heading, Card, TextInput, Select, Toggle, Dialog, MenuItem, useClickAway, Checkbox } from '../../ui'
import FooterStat from '../../components/draft/FooterStat'

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const
type StatsFrom = 'actual' | 'projection'

const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })

function DeltaBadge({ rank, compareRank }: { rank: number; compareRank: number | null }) {
  if (compareRank == null) return <span className="text-faint">—</span>
  const delta = rank - compareRank
  const cls =
    delta < 0
      ? 'text-good'
      : delta > 0
        ? 'text-bad'
        : 'text-faint'
  return <span className={`tabular-nums font-medium ${cls}`}>{delta > 0 ? `+${delta}` : delta}</span>
}

function LastYearCells({ stats }: { stats?: LastYearStats | null }) {
  return (
    <div className="hidden lg:flex items-center shrink-0">
      {LAST_YEAR_COLS.map((col) => (
        <div key={col.key} className="w-11 text-right tabular-nums text-xs text-ink-4">
          {stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
        </div>
      ))}
    </div>
  )
}

const RankRowFooter = memo(function RankRowFooter({
  player,
  rank,
  lastRank,
  stats,
  metric,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
}) {
  const other: AdpMetric = metric === 'adp' ? 'rank' : 'adp'
  return (
    <div className="lg:hidden mt-2 w-full space-y-1.5">
      <div className="grid grid-cols-4 gap-x-1 gap-y-1.5 rounded-md bg-tint-blue ring-1 ring-inset ring-line-blue py-1.5 px-0.5">
        <FooterStat label="Blend #">{blendRankValue(player, metric) ?? '—'}</FooterStat>
        <FooterStat label={BLEND_LABEL[metric]}>{formatAdp(blendValue(player, metric))}</FooterStat>
        <FooterStat label="Δ Blend">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, metric)} />
        </FooterStat>
        <FooterStat label={`Δ ${BLEND_LABEL[other]}`}>
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, other)} />
          {blendRankValue(player, other) != null ? (
            <span className="ml-1 text-3xs text-faint">#{blendRankValue(player, other)}</span>
          ) : null}
        </FooterStat>
        <FooterStat label="Δ Last">
          <DeltaBadge rank={rank} compareRank={lastRank} />
        </FooterStat>
      </div>
      <div className="grid grid-cols-4 gap-x-1 gap-y-1.5">
        {LAST_YEAR_COLS.map((col) => (
          <FooterStat key={col.key} label={col.label}>
            {stats ? formatLastYearStat(stats[col.key], col.pct, col.whole) : '—'}
          </FooterStat>
        ))}
      </div>
    </div>
  )
})

const RankRowBody = memo(function RankRowBody({
  player,
  rank,
  lastRank,
  stats,
  metric,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
}) {
  const other: AdpMetric = metric === 'adp' ? 'rank' : 'adp'
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="w-6 lg:w-10 shrink-0 text-right tabular-nums text-sm font-semibold text-ink-3">
          {rank}
        </div>
        <div className="min-w-0 flex-1">
          <PlayerIdentityCell
            name={player.name}
            playerId={player.espn_id}
            photoUrl={player.photo_url}
            teamAbbr={player.team_abbr}
            positions={player.positions}
            rowSelectOnMobile
            splitMetaOnMobile
          />
        </div>
        <LastYearCells stats={stats} />
        <div
          className="hidden lg:block w-24 shrink-0 text-right text-sm tabular-nums text-muted"
          title={`Pick order if the board were sorted by ${BLEND_LABEL[metric]}`}
        >
          {blendRankValue(player, metric) ?? '—'}
        </div>
        <div className="hidden lg:block w-16 shrink-0 text-right text-sm tabular-nums text-muted">
          {formatAdp(blendValue(player, metric))}
        </div>
        <div className="hidden lg:block w-14 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, metric)} />
        </div>
        <div className="hidden lg:block w-16 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={blendRankValue(player, other)} />
          {/* The baseline this delta is measured against belongs on screen: it is the other
              metric's ordinal, and no other column on this view shows it. */}
          {blendRankValue(player, other) != null ? (
            <div className="text-3xs text-faint font-normal leading-none">
              #{blendRankValue(player, other)}
            </div>
          ) : null}
        </div>
        <div className="hidden lg:block w-24 shrink-0 text-right text-sm">
          <DeltaBadge rank={rank} compareRank={lastRank} />
        </div>
      </div>
    </div>
  )
})

const SortableRankRow = memo(function SortableRankRow({
  player,
  rank,
  lastRank,
  stats,
  metric,
  selected,
  onSelect,
  onMoveTo,
}: {
  player: AdpPlayer
  rank: number
  lastRank: number | null
  stats?: LastYearStats | null
  metric: AdpMetric
  selected: boolean
  onSelect: (id: string) => void
  onMoveTo: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: player.id,
  })
  const style = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? undefined : transition,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => onSelect(player.id)}
      className={`flex flex-col gap-0 px-3 py-2.5 sm:py-2 border-b border-line-soft select-none ${
        isDragging ? 'opacity-30' : ''
      } ${
        selected ? 'bg-tint-blue' : 'bg-surface hover:bg-sunken'
      }`}
    >
      <div className="flex items-center gap-1.5 sm:gap-3">
        <Button
          variant="ghost"
          size="bare"
          className="text-faint shrink-0 w-7 h-10 lg:w-8 lg:h-10 flex items-center justify-center hover:text-ink-3 cursor-grab touch-none touch-manipulation"
          aria-label={`Drag ${player.name} to reorder`}
          title="Drag to reorder"
          onClick={(e) => e.stopPropagation()}
          {...attributes}
          {...listeners}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="3" r="1.4" />
            <circle cx="11" cy="3" r="1.4" />
            <circle cx="5" cy="8" r="1.4" />
            <circle cx="11" cy="8" r="1.4" />
            <circle cx="5" cy="13" r="1.4" />
            <circle cx="11" cy="13" r="1.4" />
          </svg>
        </Button>
        <RankRowBody player={player} rank={rank} lastRank={lastRank} stats={stats} metric={metric} />
        <Button
          size="xs"
          onClick={(e) => {
            e.stopPropagation()
            onMoveTo(player.id)
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="text-ink-4 rounded-md hidden sm:inline-flex shrink-0 w-[4.5rem]"
        >
          Move to
        </Button>
      </div>
      <RankRowFooter player={player} rank={rank} lastRank={lastRank} stats={stats} metric={metric} />
    </div>
  )
})

export default function PreDraftRankingsPage() {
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
  const [detailsById, setDetailsById] = useState<Map<string, AdpPlayer>>(() => new Map())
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
  const [page, setPage] = useState(1)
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
  const totalPages = Math.max(1, Math.ceil(visible.length / resolvedPageSize))
  const safePage = Math.min(page, totalPages)
  const paged = useMemo(() => {
    const start = (safePage - 1) * resolvedPageSize
    return visible.slice(start, start + resolvedPageSize)
  }, [visible, safePage, resolvedPageSize])
  const from = visible.length === 0 ? 0 : (safePage - 1) * resolvedPageSize + 1
  const to = Math.min(safePage * resolvedPageSize, visible.length)

  // Any change to what is listed starts back on page 1.
  const listingKey = JSON.stringify([debouncedSearch, teamFilter, posKey, resolvedPageSize])
  const [pagedListingKey, setPagedListingKey] = useState(listingKey)
  if (listingKey !== pagedListingKey) {
    setPagedListingKey(listingKey)
    setPage(1)
  }

  const neededDetailIds = useMemo(() => {
    const ids = paged.map((p) => p.id)
    ids.push(...movePreviewIds)
    if (movePlayerId) ids.push(movePlayerId)
    if (activeId) ids.push(activeId)
    if (selectedId) ids.push(selectedId)
    return stablePlayerIds(ids)
  }, [paged, movePreviewIds, movePlayerId, activeId, selectedId])
  const missingDetailIds = useMemo(
    () => neededDetailIds.filter((id) => !detailsById.has(id)),
    [neededDetailIds, detailsById],
  )
  const { data: details } = useGetAdpQuery(
    { ids: missingDetailIds.join(','), include_stats: true },
    { skip: missingDetailIds.length === 0 },
  )
  if (details?.providers?.length && details.providers !== providers) setProviders(details.providers)
  // Fold each new detail batch into the accumulated map as it arrives.
  const [mergedDetails, setMergedDetails] = useState<typeof details>(undefined)
  if (details !== mergedDetails) {
    setMergedDetails(details)
    if (details) {
      if (details.last_year_season || details.projection_season) {
        setDetailsSeason({ last: details.last_year_season ?? undefined, proj: details.projection_season ?? undefined })
      }
      if (details.players.length) {
        setDetailsById((prev) => {
          let changed = false
          const next = new Map(prev)
          for (const p of details.players) {
            if (next.get(p.id) !== p) {
              next.set(p.id, p)
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
    }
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
    [resolvedPageSize],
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
      if (e.key === 'Escape') {
        setSelectedId(null)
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
  }, [board, dirty, movePlayerId, pendingImport, espnHelpOpen, moveSelected, saveRankings])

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


  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load ADP')} />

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


  return (
    <div className={`max-w-screen-2xl mx-auto px-4 sm:px-6 ${dirty ? 'pb-24 lg:pb-0' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-3 mb-4">
        <div>
          <Heading as="h1" size="page" className="text-ink-2">Pre-Draft Rankings</Heading>
          <p className="hidden sm:block text-sm text-muted mt-1">
            Drag the handle to reorder. Board is ordered from {BLEND_LABEL[source]} — switching that re-sorts
            every player. Edits stay on this page until you save.
          </p>
          <p className="sm:hidden text-sm text-muted mt-1">
            Drag to reorder. Tap a player for stats and actions.
          </p>
          {dirty ? (
            <p className="text-xs font-medium text-warning-strong mt-1">Unsaved changes</p>
          ) : null}
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1">
          <Link to="/draft/rankings-adp" className="text-sm text-link-strong hover:underline whitespace-nowrap">
            Rankings &amp; ADP
          </Link>
          <Link to="/draft/board" className="text-sm text-link-strong hover:underline whitespace-nowrap">
            Open draft board
          </Link>
        </div>
      </div>

      <Card look="raised" className="p-3 sm:p-4 mb-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player…"
            className="px-3 py-2 text-base sm:py-1.5 sm:text-sm w-full sm:w-48"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="py-2 text-base sm:py-1.5 sm:text-sm"
            >
              <option value="">All teams</option>
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            {POSITIONS.map((pos) => (
              <Toggle
                on={posFilter.includes(pos)}
                look="outline"
                key={pos}
                onClick={() => setPosFilter((prev) => (prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos]))}
                className="py-1.5 min-w-[2.5rem] sm:py-1"
              >
                {pos}
              </Toggle>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Show stats from</span>
            {([
              ['actual', actualSeasonShort],
              ['projection', `${projectionSeasonShort} proj`],
            ] as const).map(([mode, label]) => (
              <Toggle
                on={resolvedStatsFrom === mode}
                look="outline"
                key={mode}
                onClick={() => setStatsFrom(mode)}
                className="py-1.5 sm:py-1"
              >
                {label}
              </Toggle>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Blend sites</span>
          {available.map((site) => (
            <label key={site} className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
              <Checkbox
                checked={sites.includes(site)}
                onChange={() => toggleSite(site)}
              />
              {SITE_LABEL[site]}
            </label>
          ))}
          <span className="hidden lg:inline text-xs text-faint">Shared with the ADP / Rankings page</span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span
              className="text-xs font-semibold uppercase tracking-wide text-muted"
              title="Re-sorts your whole board into this blend's order. Undoable, and stays unsaved until you press Save."
            >
              Order by
            </span>
            {(['adp', 'rank'] as AdpMetric[]).map((key) => (
              <Toggle
                on={source === key}
                look="outline"
                key={key}
                onClick={() => setSource(key)}
                className="py-1.5 sm:py-1"
              >
                {BLEND_LABEL[key]}
              </Toggle>
            ))}
          </div>
        </div>
        <BlendWeightsPanel sites={sites} weights={weights} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={dirty ? 'primary' : 'outline'}
            onClick={saveRankings}
            disabled={!dirty}
            className={`py-2 sm:py-1.5 text-xs ${dirty ? 'font-medium ring-2 ring-glow shadow-md' : 'text-faint disabled:opacity-100'}`}
          >
            Save rankings
          </Button>
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <div ref={resetMenuRef} className="relative">
              <Button
                className="text-xs"
                onClick={() => {
                  setMoreOpen(false)
                  setResetOpen((o) => !o)
                }}
                aria-expanded={resetOpen}
                aria-haspopup="menu"
              >
                Reset ▾
              </Button>
              {resetOpen && (
                <div
                  role="menu"
                  className="absolute left-0 mt-1 z-20 min-w-[13rem] rounded-md border border-line bg-surface shadow-lg py-1"
                >
                  <MenuItem role="menuitem" disabled={!dirty} onClick={restoreSaved} className="py-2.5 text-ink-3 sm:py-2 sm:text-xs">
                    Restore saved board
                  </MenuItem>
                  <MenuItem role="menuitem" onClick={resetToBlend} className="py-2.5 text-ink-3 sm:py-2 sm:text-xs">
                    {`Reset to ${BLEND_LABEL[source]} order`}
                  </MenuItem>
                </div>
              )}
            </div>
            <Button className="text-xs" onClick={undo}>
              Undo
            </Button>
            <Button className="text-xs" onClick={redo}>
              Redo
            </Button>
            <Button className="text-xs" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button className="text-xs" onClick={() => fileRef.current?.click()}>
              Import CSV
            </Button>
            <Button
              className="text-xs hidden lg:inline-flex"
              onClick={() => void applyOnEspn()}
              title={espnHelper ? 'Helper connected' : 'Requires the Chrome helper'}
            >
              Apply on ESPN
            </Button>
          </div>
          <div ref={moreMenuRef} className="relative sm:hidden ml-auto">
            <Button
              className="text-xs"
              onClick={() => {
                setResetOpen(false)
                setMoreOpen((o) => !o)
              }}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
            >
              More
            </Button>
            {moreOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1 z-20 min-w-[13rem] rounded-md border border-line bg-surface shadow-lg py-1"
              >
                <MenuItem
                  role="menuitem"
                  disabled={!dirty}
                  onClick={() => {
                    restoreSaved()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Restore saved board
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    resetToBlend()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  {`Reset to ${BLEND_LABEL[source]} order`}
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    undo()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Undo
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    redo()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Redo
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    exportCsv()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Export CSV
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    fileRef.current?.click()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Import CSV
                </MenuItem>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) importCsv(file)
              e.target.value = ''
            }}
          />
        </div>
        {selectedPlayer ? (
          <div className="hidden lg:flex flex-wrap items-center gap-2 pt-1 border-t border-line-soft">
            <span className="text-xs text-muted">Selected</span>
            <span className="text-sm font-medium text-ink-2">{selectedPlayer.name}</span>
            <span className="text-xs text-faint">#{selectedRank > 0 ? selectedRank : '—'}</span>
            <Button className="text-xs" onClick={() => moveSelected(-1)} aria-label="Move up">
              ↑ Up
            </Button>
            <Button className="text-xs" onClick={() => moveSelected(1)} aria-label="Move down">
              ↓ Down
            </Button>
            <Button className="text-xs" onClick={() => setMovePlayerId(selectedPlayer.id)}>
              Move to…
            </Button>
          </div>
        ) : (
          <p className="hidden lg:block text-xs text-faint">Click a player to select, then use ↑/↓ or drag the handle.</p>
        )}
        {espnMsg ? (
          <p className="text-sm text-ink-4">{espnMsg}</p>
        ) : null}
        {importMsg ? (
          <p
            className={`text-sm ${
              importMsg.startsWith('Imported ')
                ? 'text-ink-4'
                : 'text-bad'
            }`}
          >
            {importMsg}
          </p>
        ) : null}
      </Card>

      {/* overflow-x-clip, not hidden: hidden would make the card a scroll
          container and pin the sticky column header to it instead of the page. */}
      <Card look="raised" ref={listRef} className="overflow-x-clip">
        {/* Changing page scrolls the list top into view, so the pager has to exist up here
            too -- otherwise every click leaves the controls off-screen below the fold. */}
        {visible.length > 0 ? (
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            total={visible.length}
            pageSize={resolvedPageSize}
            from={from}
            to={to}
            onPage={goToPage}
            onPageSize={setPageSize}
            className="border-b border-line"
          />
        ) : null}
        <div className="lg:hidden sticky top-14 z-20 flex items-center gap-1.5 px-3 py-2 bg-sunken border-b border-line text-2xs font-medium uppercase tracking-wider text-muted">
          <div className="w-7 shrink-0" />
          <div className="w-6 shrink-0 text-right">Rank</div>
          <div className="min-w-0 flex-1">Player</div>
        </div>
        <div className="hidden lg:flex sticky top-14 z-20 items-center gap-3 px-3 py-2 bg-sunken border-b border-line text-2xs font-medium uppercase tracking-wider text-muted">
          <div className="w-8 shrink-0" />
          <div className="w-10 shrink-0 text-right">Rank</div>
          <div className="min-w-0 flex-1">Player</div>
          <div className="flex items-center shrink-0" title={statsTitle}>
            {LAST_YEAR_COLS.map((col) => (
              <div key={col.key} className="w-11 text-right">
                {col.label}
              </div>
            ))}
          </div>
          <div
            className="w-24 shrink-0 text-right"
            title={`Pick order if the board were sorted by ${BLEND_LABEL[source]}.`}
          >
            Blend #
          </div>
          <div
            className="w-16 shrink-0 text-right"
            title={`Average ${source === 'adp' ? 'ADP' : 'ranking'} across the checked sites that list this player.`}
          >
            {BLEND_LABEL[source]}
          </div>
          <div className="w-14 shrink-0 text-right" title="Your rank minus Blend rank. Negative means you are higher on them.">
            Δ vs Blend
          </div>
          <div
            className="w-16 shrink-0 text-right leading-tight"
            title={`Your board position minus that player's ${BLEND_LABEL[source === 'adp' ? 'rank' : 'adp']} position, shown under each delta. Positive means you have him lower than that consensus.`}
          >
            Δ vs {BLEND_LABEL[source === 'adp' ? 'rank' : 'adp']}
          </div>
          <div
            className="w-24 shrink-0 text-right leading-tight"
            title="Your rank minus last saved rank. Negative means you moved them up since the last save. Dash if you have not saved yet."
          >
            Δ vs Last Rankings
          </div>
          <div className="w-[4.25rem] shrink-0" />
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <SortableContext items={pagedFull.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            {pagedFull.map((p) => (
              <SortableRankRow
                key={p.id}
                player={p}
                rank={rankById.get(p.id) ?? 0}
                lastRank={savedRankById?.get(p.id) ?? null}
                stats={playerStats(p)}
                metric={source}
                selected={selectedId === p.id}
                onSelect={selectPlayer}
                onMoveTo={startMoveTo}
              />
            ))}
          </SortableContext>
          <DragOverlay dropAnimation={{ duration: 180, easing: 'ease-out' }}>
            {activePlayer ? (
              <div className="flex flex-col px-3 py-2 rounded-lg border border-line-blue-strong bg-surface shadow-xl w-[calc(100vw-1.5rem)] max-w-lg">
                <div className="flex items-start lg:items-center gap-3">
                  <div className="w-8 shrink-0 flex items-center justify-center text-faint">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="3" r="1.4" />
                      <circle cx="11" cy="3" r="1.4" />
                      <circle cx="5" cy="8" r="1.4" />
                      <circle cx="11" cy="8" r="1.4" />
                      <circle cx="5" cy="13" r="1.4" />
                      <circle cx="11" cy="13" r="1.4" />
                    </svg>
                  </div>
                  <RankRowBody
                    player={activePlayer}
                    rank={activeRank > 0 ? activeRank : 0}
                    lastRank={savedRankById?.get(activePlayer.id) ?? null}
                    stats={playerStats(activePlayer)}
                    metric={source}
                  />
                </div>
                <RankRowFooter
                  player={activePlayer}
                  rank={activeRank > 0 ? activeRank : 0}
                  lastRank={savedRankById?.get(activePlayer.id) ?? null}
                  stats={playerStats(activePlayer)}
                  metric={source}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
        {visible.length === 0 ? (
          <p className="text-center text-sm text-muted py-8">No players match these filters.</p>
        ) : (
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            total={visible.length}
            pageSize={resolvedPageSize}
            from={from}
            to={to}
            onPage={goToPage}
            onPageSize={setPageSize}
            className="border-t border-line"
          />
        )}
      </Card>
      {isBelowLg && selectedPlayer && !movePlayer && !activeId ? (
        <PlayerDetailSheet
          player={selectedPlayer}
          rank={selectedRank > 0 ? selectedRank : 0}
          lastRank={savedRankById?.get(selectedPlayer.id) ?? null}
          stats={playerStats(selectedPlayer)}
          statsLabel={
            resolvedStatsFrom === 'projection'
              ? `${projectionSeasonShort} projections`
              : actualSeasonShort
          }
          dirty={dirty}
          onClose={() => setSelectedId(null)}
          onMoveUp={() => moveSelected(-1)}
          onMoveDown={() => moveSelected(1)}
          onMoveTo={() => setMovePlayerId(selectedPlayer.id)}
          onSave={saveRankings}
        />
      ) : null}
      {movePlayer ? (
        <MoveToModal
          player={movePlayer}
          currentRank={moveRank > 0 ? moveRank : 1}
          order={board.order}
          playersById={playersById}
          onConfirm={(rank) => confirmMoveTo(movePlayer.id, rank)}
          onClose={closeMoveTo}
          onNeedIds={onMoveNeedIds}
        />
      ) : null}
      {espnHelpOpen ? (
        <EspnHelperInstallDialog onClose={() => setEspnHelpOpen(false)} onRetry={() => void applyOnEspn()} />
      ) : null}
      {pendingImport ? (
        <Dialog onClose={() => setPendingImport(null)} labelledBy="import-confirm-title" layerClassName="z-[60]">
          <Heading size="card" id="import-confirm-title">
            Replace current order?
          </Heading>
          <p className="text-sm text-muted mt-2">
            This will replace your current order with {pendingImport.matched} players from this CSV. The change
            stays unsaved until you click Save.
          </p>
          {pendingImport.unknown.length ? (
            <p className="text-sm text-warning-strong mt-2">
              {pendingImport.unknown.length} id{pendingImport.unknown.length === 1 ? '' : 's'} in the file are not on
              the current board and will be skipped.
            </p>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setPendingImport(null)} className="py-2.5 flex-1 sm:flex-none sm:py-1.5">
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmPendingImport} size="md" className="flex-1 sm:flex-none py-2.5 sm:py-1.5">
              Replace order
            </Button>
          </div>
        </Dialog>
      ) : null}
      {dirty && !selectedId ? (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-overlay backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="primary" onClick={saveRankings} size="md" className="w-full py-2.5">
            Save rankings
          </Button>
        </div>
      ) : null}
    </div>
  )
}
