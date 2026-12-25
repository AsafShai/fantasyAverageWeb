import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { useGetPlayerLeagueHistoryQuery } from '../../store/api/fantasyApi'
import { weightsParam } from '../../utils/categoryWeights'
import { useSectionOpen } from '../../hooks/useSectionOpen'
import LoadingSpinner from '../../components/LoadingSpinner'
import LeagueHistoryView from '../../components/leagueHistory/LeagueHistoryView'
import { PhoneCard } from '../../ui'
import { WeightedMark } from '../../components/WeightedMark'

/** Phone version of "League history"; folding it skips loading the moves. */
export default function LeagueHistoryCard({ playerId }: { playerId: string }) {
  const [open, toggle] = useSectionOpen('league-history')
  const { data, isLoading, isError } = useGetPlayerLeagueHistoryQuery({ playerId, weights: weightsParam(useFollowedWeights()) }, { skip: !playerId || !open })
  return (
    <PhoneCard title="League history · this season" mark={<WeightedMark />} aria-label="League history" fold={{ open, onToggle: toggle }}>
      {isLoading ? (
        <div className="mr-pp-loading"><LoadingSpinner /></div>
      ) : isError || !data ? (
        <p className="mr-meta mr-pp-empty">Couldn't load this player's moves from ESPN.</p>
      ) : (
        <LeagueHistoryView history={data} />
      )}
    </PhoneCard>
  )
}
