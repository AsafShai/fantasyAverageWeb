import { Fragment, useMemo, useState } from 'react'
import type { ActivityTeam, PlayerLeagueHistory, PlayerStintStats, StintRoleLine } from '../../types/activity'
import {
  categoryValue,
  formatCategory,
  type StatMode,
} from '../../utils/leagueActivity'
import { teamColors } from '../../utils/playerLeagueHistory'

const ROLE_CLASS: Record<string, string> = {
  Started: 'text-emerald-700 dark:text-emerald-400',
  Bench: 'text-gray-500 dark:text-gray-400',
  IR: 'text-amber-700 dark:text-amber-400',
}

function dayLabel(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function spanLabel(stint: PlayerStintStats): string {
  const start = dayLabel(stint.start)
  if (stint.current) return `${start} – now`
  const end = dayLabel(stint.end)
  return start === end ? start : `${start} – ${end}`
}

function unsplitLabel(n: number): string {
  return `${n} ${n === 1 ? 'game' : 'games'} not split`
}

/** A stat line plus the two rates that are not rebuilt from totals. */
type Line = StintRoleLine
type GamesMode = 'started' | 'all'

const MIN = 'MIN'
const USG = 'USG%'
const Z = 'Z'

/** Minutes and usage lead the categories; Z closes the row like the rankings total. */
function columns(cats: string[]): string[] {
  return [MIN, USG, ...cats.filter((c) => c !== MIN), Z]
}

/** Null means no data for this line. Usage and Z are per-game rates in both modes. */
function columnValue(line: Line, col: string, mode: StatMode): number | null {
  if (col === USG) return line.usg ?? null
  if (col === Z) return line.z ?? null
  // Lines cached before minutes were kept have no MIN at all: blank, not zero.
  if (col === MIN && !(MIN in line.totals)) return null
  return categoryValue(line, col, mode)
}

function cell(line: Line, col: string, mode: StatMode): string {
  const value = columnValue(line, col, mode)
  if (value === null) return '–'
  if (col === USG) return value.toFixed(1)
  if (col === Z) return value > 0 ? `+${value.toFixed(2)}` : value.toFixed(2)
  return formatCategory(value, col, mode)
}

function zTone(z: number | null): string | null {
  if (z === null) return null
  if (z >= 0.5) return 'text-green-600 dark:text-green-400'
  if (z <= -0.5) return 'text-red-500 dark:text-red-400'
  return null
}

function StatCells({
  line, cats, mode, summary, bg, rule,
}: {
  line: Line
  cats: string[]
  mode: StatMode
  summary?: boolean
  bg: string
  rule: string
}) {
  return (
    <>
      {cats.map((cat) => {
        const value = cell(line, cat, mode)
        const empty = value === '–'
        const tone = cat === Z ? zTone(columnValue(line, cat, mode)) : null
        return (
          <td
            key={cat}
            className={`border-t px-1.5 py-2 text-right tabular-nums whitespace-nowrap md:px-2.5 ${rule} ${bg} ${
              cat === Z ? 'border-l border-l-gray-200 dark:border-l-gray-700 font-semibold' : ''
            } ${
              empty
                ? 'text-gray-300 dark:text-gray-600'
                : tone
                  ? tone
                  : summary
                  ? 'font-medium text-gray-900 dark:text-gray-100'
                  : 'text-gray-600 dark:text-gray-300'
            }`}
          >
            {value}
          </td>
        )
      })}
    </>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}>
      <path d="M4.5 2.5l3.5 3.5-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const STICKY = 'sticky left-0 z-10 md:static'

type SortDir = 'asc' | 'desc'
type SortKey = string
type Sort = { key: SortKey; dir: SortDir }

function allGamesLine(stint: PlayerStintStats): Line {
  return { gp: stint.games_played, totals: stint.totals, usg: stint.usg, usage_games: stint.usage_games, z: stint.z }
}

function combineLines(lines: Line[]): Line {
  if (lines.length === 1) return lines[0]
  const totals: Line['totals'] = {}
  let gp = 0
  let minutesComplete = true
  let usageSum = 0, usageGames = 0
  let zSum = 0, zGames = 0
  const usageLines = lines.filter((line) => line.usg != null && line.gp > 0)
  let usageComplete = true

  for (const line of lines) {
    gp += line.gp
    for (const [stat, n] of Object.entries(line.totals)) totals[stat] = (totals[stat] ?? 0) + n
    if (line.gp > 0 && !(MIN in line.totals)) minutesComplete = false
    if (line.usg != null && line.gp > 0) {
      // Older API responses don't say how many games had a usable box score.
      const count = line.usage_games ?? (line.gp === 1 ? 1 : 0)
      if (count > 0) {
        usageSum += line.usg * count
        usageGames += count
      } else {
        usageComplete = false
      }
    }
    if (line.z != null && line.gp > 0) {
      zSum += line.z * line.gp
      zGames += line.gp
    }
  }
  if (!minutesComplete) delete totals[MIN]
  return {
    gp,
    totals,
    usg: usageLines.length === 1 ? usageLines[0].usg : usageComplete && usageGames ? usageSum / usageGames : null,
    z: zGames ? zSum / zGames : null,
  }
}

type TeamRow = {
  key: string
  teamId: number
  span: string
  unsplit: number
  line: Line
  details: { label: string; line: Line }[]
}

function buildRows(stints: PlayerStintStats[], groupByTeam: boolean, games: GamesMode): TeamRow[] {
  let periods = stints.map((stint) => [stint])
  if (groupByTeam) {
    const groups = new Map<number, PlayerStintStats[]>()
    for (const stint of stints) {
      const group = groups.get(stint.team_id)
      if (group) group.push(stint)
      else groups.set(stint.team_id, [stint])
    }
    periods = [...groups.values()]
  }
  return periods.map((group, index) => {
    const first = group[0]
    const lineFor = games === 'started' ? (stint: PlayerStintStats) => stint.started : allGamesLine
    const ir = group.flatMap(({ ir }) => ir && ir.gp > 0 ? [ir] : [])
    const details = [
      { label: 'Started', line: combineLines(group.map((stint) => stint.started)) },
      { label: 'Bench', line: combineLines(group.map((stint) => stint.bench)) },
      ...(ir.length > 0 ? [{ label: 'IR', line: combineLines(ir) }] : []),
    ]
    return {
      key: groupByTeam ? `team-${first.team_id}` : `period-${first.team_id}-${first.start}-${index}`,
      teamId: first.team_id,
      span: group.length > 1 ? `${group.length} periods` : spanLabel(first),
      unsplit: group.reduce((n, stint) => n + stint.unsplit_games, 0),
      line: combineLines(group.map(lineFor)),
      details,
    }
  })
}

/** The team's own line. Null means there is nothing to rank, so it stays at the bottom. */
function sortValue(row: TeamRow, key: SortKey, mode: StatMode, teams: Map<number, ActivityTeam>): number | string | null {
  if (key === 'team') {
    const team = teams.get(row.teamId)
    return (team?.name || team?.abbrev || `Team ${row.teamId}`).toLowerCase()
  }
  if (key === 'gp') return row.line.gp
  return columnValue(row.line, key, mode)
}

function compareRows(
  a: TeamRow, b: TeamRow, sort: Sort, mode: StatMode, teams: Map<number, ActivityTeam>,
): number {
  const av = sortValue(a, sort.key, mode, teams)
  const bv = sortValue(b, sort.key, mode, teams)
  const aMissing = av === null
  const bMissing = bv === null
  if (aMissing || bMissing) return aMissing === bMissing ? 0 : aMissing ? 1 : -1
  const cmp = typeof av === 'string' && typeof bv === 'string' ? av.localeCompare(bv) : (av as number) - (bv as number)
  return sort.dir === 'asc' ? cmp : -cmp
}

const COLUMN_HINT: Record<string, string> = {
  [MIN]: 'Minutes',
  [USG]: 'Usage rate: average of his per-game USG%',
  [Z]: 'Z-score vs. the league over each period’s dates. Grouped Z is weighted by games with a score.',
}

function SortHead({
  label, column, sort, onSort, align, className,
}: {
  label: string
  column: SortKey
  sort: Sort | null
  onSort: (column: SortKey) => void
  align: 'left' | 'right'
  className: string
}) {
  const active = sort?.key === column
  return (
    <th scope="col" title={COLUMN_HINT[column]} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={className}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-0.5 bg-transparent p-0 font-semibold uppercase tracking-wide text-inherit hover:text-gray-700 dark:hover:text-gray-200 ${
          align === 'right' ? 'w-full justify-end' : ''
        }`}
      >
        {label}
        {active && <span aria-hidden="true" className="text-[9px]">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
      </button>
    </th>
  )
}

function TeamTable({
  rows, teams, cats, mode, colors,
}: {
  rows: TeamRow[]
  teams: Map<number, ActivityTeam>
  cats: string[]
  mode: StatMode
  colors: Map<number, string>
}) {
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set())
  const [sort, setSort] = useState<Sort | null>(null)
  const ordered = useMemo(() => {
    if (!sort) return rows
    return [...rows].sort((a, b) => compareRows(a, b, sort, mode, teams))
  }, [rows, sort, mode, teams])
  const onSort = (column: SortKey) => setSort((prev) => {
    if (!prev || prev.key !== column) return { key: column, dir: column === 'team' ? 'asc' : 'desc' }
    return { key: column, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
  })
  const headBg = 'bg-gray-50 font-semibold dark:bg-gray-800/80'
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700" data-testid="stint-table">
      <table className="w-full border-separate border-spacing-0 text-[11px] md:text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-gray-400">
            <SortHead label="Team" column="team" sort={sort} onSort={onSort} align="left" className={`px-2 py-2 text-left ${headBg} ${STICKY}`} />
            <SortHead label="GP" column="gp" sort={sort} onSort={onSort} align="right" className={`px-1.5 py-2 text-right md:px-2.5 ${headBg}`} />
            {cats.map((cat) => (
              <SortHead
                key={cat}
                label={cat}
                column={cat}
                sort={sort}
                onSort={onSort}
                align="right"
                className={`px-1.5 py-2 text-right md:px-2.5 ${headBg} ${cat === Z ? 'border-l border-gray-200 dark:border-gray-700' : ''}`}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {ordered.map(({ key, teamId, span, unsplit, line, details }) => {
            const open = openKeys.has(key)
            const team = teams.get(teamId)
            const abbrev = team?.abbrev ?? `Team ${teamId}`
            const color = colors.get(teamId)
            const toggle = () => setOpenKeys((prev) => {
              const next = new Set(prev)
              if (next.has(key)) next.delete(key)
              else next.add(key)
              return next
            })
            const face = open
              ? 'bg-gray-50 dark:bg-gray-800/70'
              : 'bg-white group-hover:bg-gray-50 dark:bg-gray-900 dark:group-hover:bg-gray-800/60'
            const edge = color && open ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined
            const label = (
              <>
                <span className="flex items-center gap-1.5">
                  <Chevron open={open} />
                  {color && <i aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: color }} />}
                  <span className="font-semibold text-gray-900 dark:text-gray-100">{abbrev}</span>
                  {team?.name && (
                    <span className="hidden font-normal text-gray-500 dark:text-gray-400 md:inline">{team.name}</span>
                  )}
                  <span className="hidden text-gray-300 dark:text-gray-600 md:inline">·</span>
                  <span className="hidden font-normal text-gray-400 tabular-nums md:inline">{span}</span>
                </span>
                <span className="mt-0.5 block pl-4 font-normal text-[10px] text-gray-400 tabular-nums md:hidden">{span}</span>
                {unsplit > 0 && (
                  <span className="mt-0.5 block pl-4 text-[10px] font-normal text-gray-400">{unsplitLabel(unsplit)}</span>
                )}
              </>
            )
            return (
              <Fragment key={key}>
                <tr className="group cursor-pointer" onClick={toggle}>
                  <th scope="row" style={edge} className={`whitespace-nowrap border-t border-gray-200 px-2 py-2 text-left align-middle font-normal dark:border-gray-700 ${STICKY} ${face}`}>
                    <button type="button" aria-expanded={open} className="block text-left">{label}</button>
                  </th>
                  <td className={`border-t border-gray-200 px-1.5 py-2 text-right tabular-nums whitespace-nowrap dark:border-gray-700 md:px-2.5 ${face} ${line.gp ? 'font-medium text-gray-900 dark:text-gray-100' : 'text-gray-300 dark:text-gray-600'}`}>
                    {line.gp}
                  </td>
                  <StatCells line={line} cats={cats} mode={mode} summary bg={face} rule="border-gray-200 dark:border-gray-700" />
                </tr>
                {open && details.map((role) => (
                  <tr key={role.label}>
                    <th
                      scope="row"
                      style={edge}
                      className={`border-t border-gray-100 px-2 py-1.5 pl-8 text-left font-medium dark:border-gray-800 ${STICKY} bg-gray-50 dark:bg-gray-800/70 ${ROLE_CLASS[role.label]}`}
                    >
                      {role.label}
                    </th>
                    <td className={`border-t border-gray-100 px-1.5 py-1.5 text-right tabular-nums whitespace-nowrap dark:border-gray-800 md:px-2.5 bg-gray-50 dark:bg-gray-800/70 ${role.line.gp ? 'text-gray-600 dark:text-gray-300' : 'text-gray-300 dark:text-gray-600'}`}>
                      {role.line.gp}
                    </td>
                    <StatCells line={role.line} cats={cats} mode={mode} bg="bg-gray-50 dark:bg-gray-800/70" rule="border-gray-100 dark:border-gray-800" />
                  </tr>
                ))}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const CONTROL_OPTION = 'min-h-7 rounded px-2 py-1 text-[11px] font-semibold whitespace-nowrap'
const SELECTED = 'bg-gray-900 !text-white dark:bg-white dark:!text-gray-900'
const UNSELECTED = '!text-gray-500 hover:!text-gray-800 dark:!text-gray-400 dark:hover:!text-gray-100'
const CONTROL_GROUP = 'inline-flex rounded-md border border-gray-200 p-0.5 dark:border-gray-700'

/** Ownership stats by stint or team, filtered by locked lineup slot. */
export default function StintStats({ history }: { history: PlayerLeagueHistory }) {
  const [mode, setMode] = useState<StatMode>('per_game')
  const [games, setGames] = useState<GamesMode>('all')
  const [groupByTeam, setGroupByTeam] = useState(false)
  const ready = history.stint_stats_ready !== false
  const stints = history.stint_stats ?? []
  if (ready && stints.length === 0) return null

  const teams = new Map(history.teams.map((t) => [t.team_id, t]))
  const cats = columns(history.categories ?? [])
  const colors = teamColors(history.stints)

  return (
    <section aria-label="With each team">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            With each team
          </div>
          {ready && (
            <button
              type="button"
              role="switch"
              aria-checked={groupByTeam}
              onClick={() => setGroupByTeam((prev) => !prev)}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-1.5 text-[11px] font-semibold !text-gray-600 hover:!text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:!text-gray-300 dark:hover:!text-white"
            >
              Group by team
              <span aria-hidden="true" className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full motion-safe:transition-colors ${groupByTeam ? 'bg-blue-600 dark:bg-blue-500' : 'bg-gray-400 dark:bg-gray-600'}`}>
                <span className={`h-4 w-4 rounded-full bg-white shadow-sm motion-safe:transition-transform ${groupByTeam ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
              </span>
            </button>
          )}
        </div>
        {ready && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className={CONTROL_GROUP} role="group" aria-label="Games counted">
              {([['all', 'All games'], ['started', 'Started only']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={games === value} onClick={() => setGames(value)}
                  className={`${CONTROL_OPTION} ${games === value ? SELECTED : UNSELECTED}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className={CONTROL_GROUP} role="group" aria-label="Per game or totals">
              {([['per_game', 'Per game'], ['totals', 'Totals']] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}
                  className={`${CONTROL_OPTION} ${mode === value ? SELECTED : UNSELECTED}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!ready ? (
        <p className="text-sm text-gray-400">Stat lines could not be loaded.</p>
      ) : (
        <TeamTable rows={buildRows(stints, groupByTeam, games)} teams={teams} cats={cats} mode={mode} colors={colors} />
      )}
    </section>
  )
}
