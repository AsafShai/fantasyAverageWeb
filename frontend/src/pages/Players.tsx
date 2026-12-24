import { PlayersFilterCard } from '../components/players/PlayersFilterCard'
import { PlayersTable } from '../components/players/PlayersTable'
import { PlayersTableSkeleton } from '../components/PageSkeleton'
import { CoverageNotice } from '../components/DateRangePicker'
import { usePlayersPage } from '../hooks/usePlayersPage'
import { useMobileRedesign } from '../mobile/flag'
import MobilePlayers from '../mobile/pages/players/MobilePlayers'
import { useAnnounce } from '../ui'

export default function Players() {
  const mobile = useMobileRedesign()
  const page = usePlayersPage()
  const { isLoading, error, tableMode, timePeriod, customRange, actualStart, actualEnd } = page

  // The table changes far below the filters; say what they left.
  useAnnounce(isLoading ? null : `${page.players.length} players`, 900)

  if (mobile) return <MobilePlayers {...page} />
  if (error) return <div role="alert" className="p-10 text-center text-lg text-danger">Error loading players</div>

  return (
    <div className="mx-auto min-h-full max-w-screen-2xl overflow-x-hidden bg-mr-page p-3 text-mr-text sm:p-4">
      <h1 className="mb-5 text-2xl/normal font-bold">Players</h1>

      <PlayersFilterCard {...page} />

      {tableMode !== 'schedule' && timePeriod === 'custom' && customRange && (
        <CoverageNotice
          requestedStart={customRange.start}
          requestedEnd={customRange.end}
          actualStart={actualStart}
          actualEnd={actualEnd}
        />
      )}

      <div className="max-h-[70vh] overflow-auto rounded-xl border border-mr-border bg-mr-card">
        {isLoading ? <PlayersTableSkeleton /> : <PlayersTable {...page} />}
      </div>
    </div>
  )
}
