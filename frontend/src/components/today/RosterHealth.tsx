import { useNavigate } from 'react-router'
import { useSort } from '../../hooks/useSort'
import SortableHeaderCell from './SortableHeaderCell'
import type { TeamRosterHealth } from '../../types/api'
import { MyTeamMark } from '../MyTeamMark'
import { leadWithMyTeam, myTeamRowClass } from '../../myTeam/display'
import { useMyTeam } from '../../context/MyTeamContext'
import { Card, Heading, SortHeader } from '../../ui'
import { PROBABLE_CHIP } from '../../ui/tones'

interface RosterHealthProps {
  slateDate: string | null
  gamesCount: number
  teams: TeamRosterHealth[]
}

type StatusKey = 'available_tonight' | 'probable' | 'questionable' | 'doubtful' | 'out'

type Column = {
  key: StatusKey
  short: string
  full: string
  tone: string
}

const COLUMNS: Column[] = [
  { key: 'available_tonight', short: 'AVAILABLE', full: 'Available', tone: 'bg-chip-emerald text-good-strong' },
  { key: 'probable', short: 'P', full: 'Probable', tone: PROBABLE_CHIP },
  { key: 'questionable', short: 'Q', full: 'Questionable', tone: 'bg-chip-amber text-on-chip-amber' },
  { key: 'doubtful', short: 'D', full: 'Doubtful', tone: 'bg-chip-orange text-on-chip-orange' },
  { key: 'out', short: 'OUT', full: 'Out', tone: 'bg-chip-rose text-bad-strong' },
]

const ZERO_TONE = 'bg-sunken-2 text-faint'

type SortKey = 'team' | 'games_tonight' | StatusKey

const COMPARATORS: Record<SortKey, (a: TeamRosterHealth, b: TeamRosterHealth) => number> = {
  team: (a, b) => a.team_name.localeCompare(b.team_name),
  games_tonight: (a, b) => a.games_tonight - b.games_tonight,
  available_tonight: (a, b) => a.available_tonight - b.available_tonight,
  probable: (a, b) => a.probable - b.probable,
  questionable: (a, b) => a.questionable - b.questionable,
  doubtful: (a, b) => a.doubtful - b.doubtful,
  out: (a, b) => a.out - b.out,
}

function Chip({ value, tone }: { value: number; tone: string }) {
  return (
    <span
      className={`inline-block min-w-[1.1rem] rounded px-0.5 py-0.5 text-center text-3xs font-semibold sm:min-w-[1.5rem] sm:px-1.5 ${
        value === 0 ? ZERO_TONE : tone
      }`}
    >
      {value}
    </span>
  )
}

function Tile({ value, label, warn = false }: { value: number; label: string; warn?: boolean }) {
  return (
    <div
      className={`rounded-r bg-sunken px-2 py-1.5 ${
        warn ? 'border-l-[3px] border-warning-solid' : 'border-l-[3px] border-focus'
      }`}
    >
      <b className="block text-lg font-bold leading-none tabular-nums text-ink">{value}</b>
      <span className="text-3xs text-muted">{label}</span>
    </div>
  )
}

export default function RosterHealth({ slateDate, gamesCount, teams }: RosterHealthProps) {
  const navigate = useNavigate()
  const { myTeamId, isMyTeam } = useMyTeam()
  const ordered = leadWithMyTeam(teams, myTeamId)
  const { sorted, sortKey, direction, toggle } = useSort<TeamRosterHealth, SortKey>(ordered, COMPARATORS)

  const availableTotal = teams.reduce((sum, team) => sum + team.available_tonight, 0)
  const outTotal = teams.reduce((sum, team) => sum + team.out, 0)

  return (
    <Card look="soft" className="flex min-w-0 flex-col p-4">
      <Heading size="base" className="pb-2 sm:text-lg">Roster health today</Heading>

      {gamesCount === 0 ? (
        <p className="py-3 text-xs text-muted">No NBA games scheduled.</p>
      ) : (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile value={gamesCount} label="NBA games" />
          <Tile value={gamesCount * 2} label="teams playing" />
          <Tile value={availableTotal} label="available" />
          <Tile value={outTotal} label="Out tonight" warn />
        </div>
      )}

      {teams.length === 0 ? (
        <p className="py-3 text-xs text-muted">
          Injury report unavailable — rosters will show once the league is set.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-line">
                <SortableHeaderCell
                  label="Team"
                  active={sortKey === 'team'}
                  direction={direction}
                  onSort={() => toggle('team')}
                  className="sticky left-0 z-20 bg-surface"
                />
                <SortableHeaderCell
                  label="GAMES"
                  active={sortKey === 'games_tonight'}
                  direction={direction}
                  align="right"
                  onSort={() => toggle('games_tonight')}
                />
                {COLUMNS.map(column => (
                  <SortHeader
                    key={column.key}
                    active={sortKey === column.key}
                    dir={direction}
                    onSort={() => toggle(column.key)}
                    mark={{ up: '▲', down: '▼', className: 'text-5xs leading-none' }}
                    title={column.full}
                    className="whitespace-nowrap px-0.5 pb-1.5 text-center text-3xs font-bold uppercase tracking-wider text-faint sm:px-1.5"
                    buttonClassName={`relative hover:text-ink-4 ${sortKey === column.key ? 'text-ink-3' : ''}`}
                  >
                    <span className="sr-only">{column.full}</span>
                    <span aria-hidden="true" className="sm:hidden">
                      {column.short}
                    </span>
                    <span aria-hidden="true" className="hidden normal-case sm:inline">
                      {column.full}
                    </span>
                  </SortHeader>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(team => (
                <tr
                  key={team.team_id}
                  onClick={() => navigate(`/team/${team.team_id}`)}
                  className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-sunken"
                >
                  <td className={`sticky left-0 z-10 max-w-[6rem] bg-surface px-1.5 py-1.5 text-xs text-ink sm:max-w-[8rem] sm:px-2 sm:text-sm ${myTeamRowClass(isMyTeam(team.team_id))}`}>
                    <span className="inline-flex max-w-full items-center">
                      <span className="truncate">{team.team_name}</span>
                      <MyTeamMark teamId={team.team_id} />
                    </span>
                  </td>
                  <td className="px-0.5 py-1.5 text-right text-xs font-bold tabular-nums text-ink sm:px-2 sm:text-sm">
                    {team.games_tonight}
                  </td>
                  {COLUMNS.map(column => (
                    <td key={column.key} className="px-0.5 py-1.5 text-center sm:px-1.5">
                      <Chip value={team[column.key]} tone={column.tone} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {slateDate && (
        <p className="mt-2 text-2xs text-faint">Slate {slateDate}</p>
      )}
      <p className="mt-1 text-2xs text-faint" data-testid="roster-health-source">
        NBA injury report only. Teams without a report yet count as available.
      </p>
    </Card>
  )
}
