import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { FANTASY_LINEUP_DOT_CLASS } from '../boxScores/fantasyLineupMark'
import { DataTable, type Column, type SortState } from '../../mobile/ui/DataTable'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { formatNightZ, NIGHT_PLAYER_LINEUP_LABEL, type NightPlayerRow, type RankedNightPlayerRow } from './fantasyNight'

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

function lineupCell(row: NightPlayerRow) {
  if (row.ownership !== 'rostered') return '—'
  if (row.lineup === 'unknown') return 'Unknown'
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-1.5 w-1.5 rounded-full ${FANTASY_LINEUP_DOT_CLASS[row.lineup]}`} aria-hidden />
      {NIGHT_PLAYER_LINEUP_LABEL[row.lineup]}
    </span>
  )
}

function minutesCell(seconds: number) {
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return rest ? `${minutes}:${String(rest).padStart(2, '0')}` : String(minutes)
}

export function FantasyNightPlayersTable({ rows, categories, sort, onSortChange, myTeamId, empty }: {
  rows: RankedNightPlayerRow[]
  categories: string[]
  sort: SortState
  onSortChange: (sort: SortState) => void
  myTeamId: number | null
  empty: string
}) {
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
      cell: row => row.fantasyTeam?.name ?? (row.ownership === 'fa'
        ? <abbr title="Free agent" className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold no-underline dark:bg-gray-800">FA</abbr>
        : <span className="text-gray-500 dark:text-gray-400">Unknown</span>),
    },
    { key: 'lineup', header: 'Lineup', cell: lineupCell, align: 'left', sortable: true, firstDir: 'asc', width: 76 },
    { key: 'minutes', header: 'MIN', cell: row => minutesCell(row.seconds), sortable: true, width: 52 },
    { key: 'usage', header: 'USG%', cell: row => row.usage == null ? '—' : `${row.usage.toFixed(1)}%`, sortable: true, width: 60 },
    ...categories.map((category, index): Column<RankedNightPlayerRow> => ({
      key: category, header: CATEGORY_LABELS[category] ?? category, sortable: true, width: 52,
      cell: row => {
        const stat = row.stats[index]
        if (!stat) return '—'
        const value = category.endsWith('%') || Number.isFinite(row.line.stats[category]) ? stat.value : '—'
        return (
          <>
            <span>{value}</span>
            {stat.sub && <span className="block text-[10px] leading-tight text-gray-500 dark:text-gray-400">{stat.sub}</span>}
          </>
        )
      },
    })),
  ]
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-xs text-gray-500 md:hidden dark:text-gray-400">Swipe for more stats</p>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={row => `${row.line.game_id}:${row.line.player_id || row.line.name}`}
        caption="Fantasy Night player stats"
        sort={sort}
        onSortChange={onSortChange}
        isHighlighted={row => myTeamId != null && row.fantasyTeam?.teamId === myTeamId}
        className="max-h-[min(64dvh,38rem)] border border-gray-200 dark:border-gray-700"
        empty={empty}
      />
    </div>
  )
}
