import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { useGetPlayerLeagueHistoryQuery } from '../../store/api/fantasyApi'
import { weightsParam } from '../../utils/categoryWeights'
import { useSectionOpen } from '../../hooks/useSectionOpen'
import { FoldTitle } from '../FoldTitle'
import LoadingSpinner from '../LoadingSpinner'
import LeagueHistoryView from './LeagueHistoryView'
import { Card, Heading } from '../../ui'
import { WeightedMark } from '../WeightedMark'

/** Desktop player page: who drafted, added, dropped and traded him this season. */
const PlayerLeagueHistoryCard = ({ playerId }: { playerId: string }) => {
  const [open, toggle] = useSectionOpen('league-history')
  const { data, isLoading, isError } = useGetPlayerLeagueHistoryQuery({ playerId, weights: weightsParam(useFollowedWeights()) }, { skip: !playerId || !open })
  return (
    <Card as="section" aria-label="League history" className="mt-6 p-6">
      <div className={`flex items-center gap-2.5 ${open ? 'mb-4' : ''}`}>
        <Heading size="page">
          <FoldTitle open={open} onToggle={toggle}>
            League History <span className="text-base font-normal text-muted">· this season</span>
          </FoldTitle>
        </Heading>
        <WeightedMark />
      </div>
      {!open ? null : isLoading ? (
        <div className="py-8"><LoadingSpinner /></div>
      ) : isError || !data ? (
        <p className="py-6 text-center text-faint text-sm">Couldn't load this player's moves from ESPN.</p>
      ) : (
        <LeagueHistoryView history={data} />
      )}
    </Card>
  )
}

export default PlayerLeagueHistoryCard
