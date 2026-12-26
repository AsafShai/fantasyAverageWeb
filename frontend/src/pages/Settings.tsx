import { GlobalWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import { useGlobalWeights } from '../hooks/useCategoryWeights'
import SettingsPage from '../mobile/settings/SettingsPage'
import { useMobileRedesign } from '../mobile/flag'
import { useGetAllPlayersQuery } from '../store/api/fantasyApi'
import { useMyTeam } from '../context/MyTeamContext'
import { Heading, Select } from '../ui'
import { DEFAULT_CATEGORIES } from '../utils/playerRankings'

/** The same choice as in the header, for whoever looks for it here. */
function MyTeamCard() {
  const { teams, myTeam, myTeamId, setMyTeamId } = useMyTeam()
  return (
    <section aria-label="My team" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 shadow-sm">
      <div>
        <Heading as="h2" size="small">My team</Heading>
        <p className="mt-0.5 text-xs text-muted">Opened by “Go to my team” in the header, and highlighted across the site.</p>
      </div>
      <Select
        aria-label="My team"
        value={myTeamId ?? ''}
        onChange={e => setMyTeamId(e.target.value === '' ? null : Number(e.target.value))}
        className="w-64 max-w-full px-2 py-1.5 text-sm text-ink-3"
      >
        <option value="">{myTeam ? 'Clear' : 'Select my team'}</option>
        {teams.map(team => <option key={team.team_id} value={team.team_id}>{team.team_name}</option>)}
      </Select>
    </section>
  )
}

/** The gear in the header: my team and the category weights; on phones also the tab bar. */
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
      <div className="space-y-4">
        <MyTeamCard />
        {panel}
      </div>
    </div>
  )
}
