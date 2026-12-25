import { GlobalWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import { useGlobalWeights } from '../hooks/useCategoryWeights'
import SettingsPage from '../mobile/settings/SettingsPage'
import { useMobileRedesign } from '../mobile/flag'
import { useGetAllPlayersQuery } from '../store/api/fantasyApi'
import { Heading } from '../ui'
import { DEFAULT_CATEGORIES } from '../utils/playerRankings'

/** The gear in the header: the category weights on desktop; on phones also my team and the tab bar. */
export default function Settings() {
  const mobileRedesign = useMobileRedesign()
  const [weights, setWeights] = useGlobalWeights()
  // The list every ranking page loads: it says which categories the league scores.
  const { data } = useGetAllPlayersQuery({ page: 1, limit: 1200 })
  const categories = data?.categories?.length ? data.categories : DEFAULT_CATEGORIES
  const panel = <GlobalWeightsPanel categories={categories} weights={weights} onChange={setWeights} />

  if (mobileRedesign) return <SettingsPage weightsPanel={panel} />
  return (
    // As wide as Player Rankings, so its sliders are the same length there and here.
    <div className="mx-auto max-w-screen-2xl p-4">
      <Heading as="h1" size="page" className="mb-4 sm:mb-6">Settings</Heading>
      {panel}
    </div>
  )
}
