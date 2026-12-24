import { FoldTitle } from './FoldTitle'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { useGetNbaPlayerSeasonsQuery } from '../store/api/fantasyApi'
import { PAST_SEASON_COLS } from '../utils/pastSeasons'
import LoadingSpinner from './LoadingSpinner'
import { Card, Heading, Table } from '../ui'

/** Per-game averages for the player's last few completed seasons (ESPN). */
const PlayerPastSeasonsCard = ({ playerId }: { playerId: string }) => {
  const [open, toggle] = useSectionOpen('past-seasons')
  const { data, isLoading, isError } = useGetNbaPlayerSeasonsQuery(playerId, { skip: !playerId })
  const seasons = data?.seasons ?? []

  return (
    <Card className="mt-6 p-6">
      <Heading size="page" className={open ? 'mb-4' : ''}>
        <FoldTitle open={open} onToggle={toggle}>
          Previous Seasons <span className="text-base font-normal text-muted">· per game</span>
        </FoldTitle>
      </Heading>
      {!open ? null : isLoading ? (
        <div className="py-8"><LoadingSpinner /></div>
      ) : isError ? (
        <p className="py-6 text-center text-faint text-sm">Couldn't load previous seasons from ESPN.</p>
      ) : seasons.length === 0 ? (
        <p className="py-6 text-center text-faint text-sm">No previous NBA seasons.</p>
      ) : (
        <Table lines>
          <thead>
            <tr>
              <th>Season</th>
              <th>Team</th>
              {PAST_SEASON_COLS.map((c) => (
                <th key={c.key} className="text-center">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-surface divide-y divide-line-soft">
            {seasons.map((s) => (
              <tr key={s.season}>
                <td className="py-2.5 font-semibold text-ink whitespace-nowrap">{s.season_label}</td>
                <td className="py-2.5 text-ink-4 whitespace-nowrap">{s.teams.join(' / ') || '—'}</td>
                {PAST_SEASON_COLS.map((c) => (
                  <td key={c.key} className="py-2.5 text-center text-ink whitespace-nowrap">
                    {c.value(s)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

export default PlayerPastSeasonsCard
