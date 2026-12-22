import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { FANTASY_LINEUP_DOT_CLASS } from '../boxScores/fantasyLineupMark'
import { DataTable, type Column, type SortState } from '../../mobile/ui/DataTable'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { formatCategoryZ, formatNightZ, type NightLineup, type NightPlayerRow, type NightStatCell, type RankedNightPlayerRow } from './fantasyNight'

const LINEUP_LABEL: Record<NightLineup, string> = {
  started: 'Started', bench: 'Benched', ir: 'IR', unknown: 'Lineup unknown',
}

function playerCell({ line }: NightPlayerRow) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <PlayerHeadshot playerId={line.player_id} size={26} className="shrink-0" />
      <div className="min-w-0">
        <PlayerNameLink name={line.name} playerId={line.player_id} className="block whitespace-normal font-semibold hover:underline" />
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-gray-500 dark:text-gray-400">
          {line.team_abbr}
          {line.game_status === 'live' && <span className="font-semibold text-blue-700 dark:text-blue-300">Live</span>}
        </div>
      </div>
    </div>
  )
}

function fantasyTeamCell(row: NightPlayerRow) {
  if (!row.fantasyTeam) {
    return row.ownership === 'fa'
      ? <abbr title="Free agent" className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold no-underline dark:bg-gray-800">FA</abbr>
      : <span className="text-gray-500 dark:text-gray-400">Unknown</span>
  }
  const { lineup } = row
  return (
    <span className="inline-flex items-center gap-1.5">
      {row.fantasyTeam.name}
      <span
        role="img"
        aria-label={LINEUP_LABEL[lineup]}
        title={LINEUP_LABEL[lineup]}
        className={`h-2 w-2 shrink-0 rounded-full ${lineup === 'unknown' ? 'border border-gray-400 dark:border-gray-500' : FANTASY_LINEUP_DOT_CLASS[lineup]}`}
      />
    </span>
  )
}

function categoryValue(row: NightPlayerRow, stat: NightStatCell | undefined) {
  if (!stat || (!stat.category.endsWith('%') && !Number.isFinite(row.line.stats[stat.category]))) return '—'
  return stat.value
}

function categoryZ(stat: NightStatCell | undefined, value: string) {
  const z = stat?.z
  return value !== '—' && z != null && Number.isFinite(z) ? z : null
}

function categoryHeat(z: number | null, mine: boolean) {
  // Match the Box Scores heat scale: neutral below 0.5σ, strongest at 3σ.
  if (z == null || Math.abs(z) < 0.5) return undefined
  const strength = Math.min(1, (Math.abs(z) - 0.5) / 2.5)
  const tone = z > 0 ? 'up' : 'down'
  const base = mine ? 'row-me' : 'card'
  return { backgroundColor: `color-mix(in srgb, var(--mr-${tone}) ${6 + 22 * strength}%, var(--mr-${base}))` }
}

function minutesCell(seconds: number) {
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return rest ? `${minutes}:${String(rest).padStart(2, '0')}` : String(minutes)
}

export function FantasyNightPlayersTable({ rows, categories, sort, onSortChange, myTeamId, empty, showZ, onShowZChange }: {
  rows: RankedNightPlayerRow[]
  categories: string[]
  sort: SortState
  onSortChange: (sort: SortState) => void
  myTeamId: number | null
  empty: string
  showZ: boolean
  onShowZChange: (show: boolean) => void
}) {
  const isMine = (row: RankedNightPlayerRow) => myTeamId != null && row.fantasyTeam?.teamId === myTeamId
  const columns: Column<RankedNightPlayerRow>[] = [
    { key: 'rank', header: 'Rank', cell: row => row.rank, align: 'center', sortable: true, firstDir: 'asc', width: 52 },
    { key: 'player', header: 'Player', cell: playerCell, align: 'left', pinned: true, sortable: true, firstDir: 'asc', width: 130 },
    {
      key: 'nightZ', header: 'Night Z', sortable: true, width: 65,
      cell: row => (
        <span className={`font-semibold ${row.z > 0 ? 'text-emerald-700 dark:text-emerald-300' : row.z < 0 ? 'text-rose-700 dark:text-rose-300' : ''}`}>
          {formatNightZ(row.z)}
        </span>
      ),
    },
    {
      key: 'ownership', header: 'Fantasy team', align: 'left', sortable: true, firstDir: 'asc', width: 114,
      cell: fantasyTeamCell,
    },
    { key: 'minutes', header: 'MIN', cell: row => minutesCell(row.seconds), sortable: true, width: 52 },
    { key: 'usage', header: 'USG%', cell: row => row.usage == null ? '—' : `${row.usage.toFixed(1)}%`, sortable: true, width: 60 },
    ...categories.map((category, index): Column<RankedNightPlayerRow> => ({
      key: category, header: CATEGORY_LABELS[category] ?? category, sortable: true, width: 52,
      cellStyle: row => {
        const stat = row.stats[index]
        return categoryHeat(categoryZ(stat, categoryValue(row, stat)), isMine(row))
      },
      cell: row => {
        const stat = row.stats[index]
        const value = categoryValue(row, stat)
        const z = categoryZ(stat, value)
        const detail = stat?.sub && <span className="block text-[10px] leading-tight text-gray-500 dark:text-gray-400">{stat.sub}</span>
        const percentage = category.endsWith('%')
        return (
          <>
            <span>{value}</span>
            {percentage && detail}
            {showZ && (
              <span className="relative block text-[10px] leading-tight font-semibold text-gray-700 dark:text-gray-200" aria-hidden={z == null || undefined}>
                {z == null ? '\u00a0' : <><span className="sr-only">Z-score </span>{formatCategoryZ(z)}</>}
              </span>
            )}
            {!percentage && detail}
          </>
        )
      },
    })),
  ]
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3">
        <p className="text-xs text-gray-500 md:hidden dark:text-gray-400">Swipe for more stats</p>
        <button
          type="button"
          role="switch"
          aria-checked={showZ}
          onClick={() => onShowZChange(!showZ)}
          className="ml-auto inline-flex min-h-9 items-center gap-2 rounded-md px-1 text-xs font-semibold text-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:text-gray-200"
        >
          Show Z-scores
          <span aria-hidden="true" className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${showZ ? 'bg-blue-600' : 'bg-gray-400 dark:bg-gray-600'}`}>
            <span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none ${showZ ? 'translate-x-4' : ''}`} />
          </span>
        </button>
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={row => `${row.line.game_id}:${row.line.player_id || row.line.name}`}
        caption="Fantasy Night player stats"
        sort={sort}
        onSortChange={onSortChange}
        isHighlighted={isMine}
        className="max-h-[min(64dvh,38rem)] border border-gray-200 dark:border-gray-700"
        empty={empty}
      />
    </div>
  )
}
