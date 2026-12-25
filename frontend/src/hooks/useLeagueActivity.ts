import { useGetLeagueActivityQuery } from '../store/api/fantasyApi'
import { weightsParam } from '../utils/categoryWeights'
import { useFollowedWeights } from './useCategoryWeights'

/**
 * The league's moves and trades, with each stint's Z and rank under the site's
 * category weights. The server works those out, so it is told the weights. A
 * page that shows no stint value asks for the plain feed instead.
 */
export function useLeagueActivity() {
  return useGetLeagueActivityQuery(weightsParam(useFollowedWeights()))
}
