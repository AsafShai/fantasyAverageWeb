import { useMemo, useState, type ReactNode } from 'react'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import type { AdpPlayer } from '../../types/api'
import { useIsBelowLg } from '../../hooks/useIsBelowLg'
import { draftTeamColor } from '../../utils/adp'
import { teamLabel, type MockSession } from '../../utils/mockDraft'
import {
  STANDING_CATS,
  buildProjectedStandings,
  calcByOptions,
  clampCalcBy,
  formatCalcByLabel,
  formatRotoPoints,
  formatStandingValue,
  normalizeColumn,
  type ProjectedStandingRow,
  type StandingCatKey,
  type StandingsMode,
  type StatsFrom,
} from '../../utils/mockProjectedStandings'
import { getHeatmapColor, getTextColor } from '../../utils/colorUtils'
import { Toggle, SortHeader, Button, STEADY_ARROWS, Checkbox } from '../../ui'

const TEAM_COL = '4.75rem'
const TOTAL_COL = '3.25rem'

function SegGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-3xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </div>
      <div className="grid grid-cols-2 rounded-lg border border-line-strong overflow-hidden">
        {children}
      </div>
    </div>
  )
}

function SegBtn({
  active,
  onClick,
  children,
  ariaLabel,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  ariaLabel?: string
}) {
  return (
    <Toggle
      on={active}
      onClick={onClick}
      aria-label={ariaLabel}
      className="min-h-11 lg:min-h-9 px-1.5 sm:px-2 text-xs font-semibold"
    >
      {children}
    </Toggle>
  )
}

type SortKey = 'team' | 'total' | 'gp' | StandingCatKey
type SortDir = 'asc' | 'desc'

function sortValue(row: ProjectedStandingRow, key: SortKey, show: 'stats' | 'rankings'): number | null {
  if (key === 'team') return row.rank
  if (key === 'total') return row.totalPoints
  if (key === 'gp') return row.gp
  return show === 'rankings' ? row.points[key] : row.values[key]
}

function compareSortValues(a: number | null, b: number | null, dir: SortDir): number {
  if (a == null && b == null) return 0
  if (a == null) return 1
  if (b == null) return -1
  return dir === 'asc' ? a - b : b - a
}


const PIN = {
  team: { className: 'sticky left-0 z-30 bg-sunken', style: { minWidth: TEAM_COL, width: TEAM_COL, left: 0 } },
  total: {
    className: 'sticky z-20 bg-tint-blue text-on-chip-blue max-lg:shadow-pinned lg:static',
    style: { minWidth: TOTAL_COL, width: TOTAL_COL, left: TEAM_COL },
  },
}

export function MockProjectedStandings({
  session,
  detailsById,
  statsFrom,
  onStatsFrom,
}: {
  session: MockSession
  detailsById: Map<string, AdpPlayer>
  statsFrom: StatsFrom
  onStatsFrom: (value: StatsFrom) => void
}) {
  const isDark = useIsDarkTheme()
  const isMobile = useIsBelowLg()
  const [mode, setMode] = useState<StandingsMode>('averages')
  const [show, setShow] = useState<'stats' | 'rankings'>('rankings')
  const [sortBy, setSortBy] = useState<SortKey>('total')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [showGp, setShowGp] = useState(true)
  const [topN, setTopN] = useState(() => session.rounds)
  const gpVisible = showGp
  const options = calcByOptions(session.rounds)
  const resolvedTopN = clampCalcBy(topN, session.rounds)

  const rows = useMemo(
    () =>
      buildProjectedStandings({
        session,
        detailsById,
        statsFrom,
        mode,
        topN: resolvedTopN,
      }),
    [session, detailsById, statsFrom, mode, resolvedTopN],
  )

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const cmp = compareSortValues(sortValue(a, sortBy, show), sortValue(b, sortBy, show), sortDir)
      return cmp || a.team - b.team
    })
  }, [rows, sortBy, sortDir, show])

  const heat = useMemo(() => {
    const byCat = Object.fromEntries(
      STANDING_CATS.map((cat) => [
        cat.key,
        normalizeColumn(
          sortedRows.map((row) => (show === 'rankings' ? row.points[cat.key] : row.values[cat.key])),
        ),
      ]),
    ) as Record<StandingCatKey, number[]>
    return {
      cats: byCat,
      total: normalizeColumn(sortedRows.map((row) => row.totalPoints)),
      gp: normalizeColumn(sortedRows.map((row) => row.gp)),
    }
  }, [sortedRows, show])

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortBy(key)
    setSortDir(key === 'team' ? 'asc' : 'desc')
  }

  // Hiding the GP column drops a sort on it back to the total.
  if (!gpVisible && sortBy === 'gp') {
    setSortBy('total')
    setSortDir('desc')
  }

  if (session.picks.length === 0) {
    return (
      <div className="px-4 py-10 text-sm text-muted text-center">
        Projected standings appear after the first pick.
      </div>
    )
  }

  const bumpTopN = (delta: number) => {
    const idx = options.indexOf(resolvedTopN)
    const next = options[Math.min(options.length - 1, Math.max(0, idx + delta))]
    if (next != null) setTopN(next)
  }

  return (
    <div className="flex flex-col min-w-0 min-h-0 flex-1">
      <div className="shrink-0 flex flex-col gap-3 px-3 py-3 border-b border-line">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <SegGroup label="Split">
            <SegBtn active={mode === 'averages'} onClick={() => setMode('averages')} ariaLabel="Averages">
              {isMobile ? 'Avg' : 'Averages'}
            </SegBtn>
            <SegBtn active={mode === 'totals'} onClick={() => setMode('totals')} ariaLabel="Totals">
              {isMobile ? 'Tot' : 'Totals'}*
            </SegBtn>
          </SegGroup>
          <SegGroup label="Season">
            <SegBtn active={statsFrom === 'actual'} onClick={() => onStatsFrom('actual')} ariaLabel="Last year">
              {isMobile ? 'Last' : 'Last year'}
            </SegBtn>
            <SegBtn active={statsFrom === 'projection'} onClick={() => onStatsFrom('projection')} ariaLabel="Projected">
              {isMobile ? 'Proj' : 'Projected'}
            </SegBtn>
          </SegGroup>
          <SegGroup label="Show">
            <SegBtn active={show === 'rankings'} onClick={() => setShow('rankings')} ariaLabel="Rankings">
              {isMobile ? 'Rank' : 'Rankings'}
            </SegBtn>
            <SegBtn active={show === 'stats'} onClick={() => setShow('stats')}>
              Stats
            </SegBtn>
          </SegGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-3xs font-semibold uppercase tracking-wide text-muted">
            Calculate by
          </span>
          <Button
            size="bare"
            onClick={() => bumpTopN(-1)}
            disabled={resolvedTopN <= options[0]}
            className="min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 text-base font-bold"
            aria-label="Fewer picks"
          >
            −
          </Button>
          <span className="text-sm font-semibold tabular-nums text-ink-2">
            {formatCalcByLabel(resolvedTopN, session.rounds)}
          </span>
          <Button
            size="bare"
            onClick={() => bumpTopN(1)}
            disabled={resolvedTopN >= options[options.length - 1]}
            className="min-h-11 min-w-11 lg:min-h-9 lg:min-w-9 text-base font-bold"
            aria-label="More picks"
          >
            +
          </Button>
          <label className="ml-auto inline-flex items-center gap-2 min-h-11 lg:min-h-9 text-xs font-semibold text-ink-3 cursor-pointer select-none">
            <Checkbox
              checked={showGp}
              onChange={(e) => setShowGp(e.target.checked)}
              className="h-4 w-4"
            />
            Show GP
          </label>
        </div>
        {mode === 'totals' ? (
          <p className="text-2xs leading-snug text-muted">
            * Totals are heavily affected by games played. Do not judge a team’s strength from them.
          </p>
        ) : null}
      </div>

      {isMobile ? (
        <p className="shrink-0 px-3 py-1.5 text-2xs text-muted">
          Swipe for categories · tap a header to sort
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto overscroll-x-contain">
        <table className="text-sm border-separate border-spacing-0">
          <thead className="bg-sunken text-3xs uppercase text-muted sticky top-0 z-40">
            <tr>
              <SortHeader
                active={sortBy === 'team'}
                dir={sortDir}
                onSort={() => handleSort('team')}
                mark={STEADY_ARROWS}
                className={`p-0 font-semibold whitespace-nowrap ${PIN.team.className}`}
                style={PIN.team.style}
                buttonClassName="w-full min-h-11 lg:min-h-9 px-2 py-2 hover:text-ink-2"
              >
                Team
              </SortHeader>
              {isMobile ? (
                <SortHeader
                  active={sortBy === 'total'}
                  dir={sortDir}
                  onSort={() => handleSort('total')}
                  align="center"
                  mark={STEADY_ARROWS}
                  className={`p-0 font-semibold whitespace-nowrap ${PIN.total.className}`}
                  style={PIN.total.style}
                  buttonClassName="w-full min-h-11 lg:min-h-9 px-1.5 lg:px-2 py-2 hover:text-ink-2"
                >
                  Tot
                </SortHeader>
              ) : null}
              {gpVisible ? (
                <SortHeader
                  active={sortBy === 'gp'}
                  dir={sortDir}
                  onSort={() => handleSort('gp')}
                  align="center"
                  mark={STEADY_ARROWS}
                  className="p-0 font-semibold whitespace-nowrap"
                  buttonClassName="w-full min-h-11 lg:min-h-9 px-1.5 lg:px-2 py-2 hover:text-ink-2"
                >
                  GP
                </SortHeader>
              ) : null}
              {STANDING_CATS.map((cat) => (
                <SortHeader
                  key={cat.key}
                  active={sortBy === cat.key}
                  dir={sortDir}
                  onSort={() => handleSort(cat.key)}
                  align="center"
                  mark={STEADY_ARROWS}
                  className="p-0 font-semibold whitespace-nowrap"
                  buttonClassName="w-full min-h-11 lg:min-h-9 px-1.5 lg:px-2 py-2 hover:text-ink-2"
                >
                  {cat.label}
                </SortHeader>
              ))}
              {!isMobile ? (
                <SortHeader
                  active={sortBy === 'total'}
                  dir={sortDir}
                  onSort={() => handleSort('total')}
                  align="center"
                  mark={STEADY_ARROWS}
                  className={`p-0 font-semibold whitespace-nowrap ${PIN.total.className}`}
                  style={PIN.total.style}
                  buttonClassName="w-full min-h-11 lg:min-h-9 px-1.5 lg:px-2 py-2 hover:text-ink-2"
                >
                  Total
                </SortHeader>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, rowIndex) => {
              const isYou = row.team === session.userTeam
              const name = isMobile
                ? isYou
                  ? 'You'
                  : `T${row.team}`
                : teamLabel(row.team, session.userTeam)
              const youEdge = 'var(--ui-link)'
              const youBar = isYou ? `inset 0 2px 0 0 ${youEdge}, inset 0 -2px 0 0 ${youEdge}` : undefined
              const totalFrame = ['2px', '-2px'].map(x => `inset ${x} 0 0 0 color-mix(in srgb, ${youEdge} 45%, transparent)`).join(', ')
              return (
                <tr key={row.team} data-user-row={isYou ? 'true' : undefined}>
                  <td
                    className={`px-2 py-2.5 whitespace-nowrap sticky left-0 z-30 text-xs ${
                      isYou
                        ? 'font-extrabold text-on-chip-blue bg-chip-blue'
                        : 'font-medium text-ink-2 bg-surface'
                    }`}
                    style={{
                      minWidth: TEAM_COL,
                      width: TEAM_COL,
                      boxShadow: isYou
                        ? `${youBar}, inset 3px 0 0 0 ${youEdge}`
                        : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: draftTeamColor(row.team - 1) }}
                      />
                      <span className="truncate">
                        {row.rank}. {name}
                      </span>
                    </span>
                  </td>
                  {isMobile ? (
                    <td
                      className="px-1.5 py-2.5 text-center tabular-nums text-xs font-extrabold whitespace-nowrap sticky z-20"
                      style={{
                        minWidth: TOTAL_COL,
                        width: TOTAL_COL,
                        left: TEAM_COL,
                        backgroundColor: getHeatmapColor(heat.total[rowIndex] ?? 0.5, isDark),
                        color: getTextColor(heat.total[rowIndex] ?? 0.5, isDark),
                        boxShadow: [totalFrame, youBar, 'var(--shadow-pinned)']
                          .filter(Boolean)
                          .join(', '),
                      }}
                    >
                      {formatRotoPoints(row.totalPoints)}
                    </td>
                  ) : null}
                  {gpVisible ? (
                    <td
                      className="px-2 py-2.5 text-center tabular-nums text-xs font-semibold whitespace-nowrap"
                      style={{
                        backgroundColor: getHeatmapColor(heat.gp[rowIndex] ?? 0.5, isDark),
                        color: getTextColor(heat.gp[rowIndex] ?? 0.5, isDark),
                        minWidth: '3.25rem',
                        boxShadow: isYou ? youBar : undefined,
                      }}
                    >
                      {row.gp == null ? '—' : Math.round(row.gp)}
                    </td>
                  ) : null}
                  {STANDING_CATS.map((cat) => {
                    const heatVal = heat.cats[cat.key][rowIndex] ?? 0
                    const raw = row.values[cat.key]
                    const points = row.points[cat.key]
                    return (
                      <td
                        key={cat.key}
                        className="px-2 py-2.5 text-center tabular-nums text-xs font-semibold whitespace-nowrap"
                        style={{
                          backgroundColor: getHeatmapColor(heatVal, isDark),
                          color: getTextColor(heatVal, isDark),
                          minWidth: '3.25rem',
                          boxShadow: isYou ? youBar : undefined,
                        }}
                      >
                        {show === 'rankings'
                          ? formatRotoPoints(points)
                          : formatStandingValue(cat.key, raw, 'pct' in cat)}
                      </td>
                    )
                  })}
                  {!isMobile ? (
                    <td
                      className="px-1.5 py-2.5 text-center tabular-nums text-xs font-extrabold whitespace-nowrap"
                      style={{
                        minWidth: TOTAL_COL,
                        width: TOTAL_COL,
                        backgroundColor: getHeatmapColor(heat.total[rowIndex] ?? 0.5, isDark),
                        color: getTextColor(heat.total[rowIndex] ?? 0.5, isDark),
                        boxShadow: [totalFrame, youBar, isYou ? `inset -3px 0 0 0 ${youEdge}` : null]
                          .filter(Boolean)
                          .join(', '),
                      }}
                    >
                      {formatRotoPoints(row.totalPoints)}
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
