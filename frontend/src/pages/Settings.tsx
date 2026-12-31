import { lazy, Suspense } from 'react'
import { GlobalWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import { useGlobalWeights } from '../hooks/useCategoryWeights'
import SettingsPage from '../mobile/settings/SettingsPage'
import { useMobileRedesign, usePhoneViewport } from '../mobile/flag'
import { useGetAllPlayersQuery } from '../store/api/fantasyApi'
import { useMyTeam } from '../context/MyTeamContext'
import { Button, CloseIcon, Heading, Select } from '../ui'
import { DEFAULT_CATEGORIES } from '../utils/playerRankings'
import { startPageGroups, useStartPage } from '../utils/startPage'

const Today = lazy(() => import('./Today'))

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
        className="w-full px-2 py-1.5 text-sm text-ink-3"
      >
        <option value="">{myTeam ? 'Clear' : 'Select my team'}</option>
        {teams.map(team => <option key={team.team_id} value={team.team_id}>{team.team_name}</option>)}
      </Select>
    </section>
  )
}

/** First page of a visit: any Settings page, including ones left out of the phone tab bar. */
function StartPageCard() {
  const { id, setId } = useStartPage()
  return (
    <section aria-label="First page" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3 shadow-sm">
      <div>
        <Heading as="h2" size="small">First page</Heading>
        <p className="mt-0.5 text-xs text-muted">Shown when you open the site.</p>
      </div>
      <Select
        aria-label="First page"
        value={id}
        onChange={e => setId(e.target.value)}
        className="w-full px-2 py-1.5 text-sm text-ink-3"
      >
        {startPageGroups('Today').map(({ group, items }) => (
          <optgroup key={group} label={group}>
            {items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </optgroup>
        ))}
      </Select>
    </section>
  )
}

/** The gear in the header: my team, the first page, and the category weights; on phones also the tab bar. */
export default function Settings({ onClose }: { onClose?: () => void }) {
  const mobileRedesign = useMobileRedesign()
  const [weights, setWeights] = useGlobalWeights()
  // The list every ranking page loads: it says which categories the league scores.
  const { data } = useGetAllPlayersQuery({ page: 1, limit: 1200 })
  const categories = data?.categories?.length ? data.categories : DEFAULT_CATEGORIES
  const panel = <GlobalWeightsPanel categories={categories} weights={weights} onChange={setWeights} />

  if (mobileRedesign) return <SettingsPage weightsPanel={panel} />
  return (
    <div className={onClose ? 'p-3' : 'mx-auto max-w-screen-2xl p-4'}>
      <div className={`flex items-center justify-between gap-3 ${onClose ? 'mb-3' : 'mb-4 sm:mb-6'}`}>
        <Heading as="h1" size="page" id="settings-title">Settings</Heading>
        {onClose && (
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </Button>
        )}
      </div>
      <div className="space-y-4">
        <MyTeamCard />
        <StartPageCard />
        {panel}
      </div>
    </div>
  )
}

/** `/settings`: the phone page, or on a computer Today with the sidebar over it. */
export function SettingsRoute() {
  const phone = usePhoneViewport()
  if (phone) return <Settings />
  return (
    <Suspense fallback={null}>
      <Today />
    </Suspense>
  )
}
