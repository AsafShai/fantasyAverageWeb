import ErrorMessage from '../components/ErrorMessage'
import LoadingSpinner from '../components/LoadingSpinner'
import { YourWeightsTag } from '../components/playerRankings/YourWeightsTag'
import { useMobileRedesign } from '../mobile/flag'
import { GameSplit } from './withWithout/WithWithoutGames'
import WithWithoutResults from './withWithout/WithWithoutResults'
import WithWithoutSetup from './withWithout/WithWithoutSetup'
import { useWithWithout } from './withWithout/useWithWithout'
import './withWithout/withWithout.css'
import { Heading } from '../ui'

export default function WithWithout() {
  const s = useWithWithout()
  const mobile = useMobileRedesign()
  return (
    <div className="ww-page" data-testid={mobile ? 'mobile-with-without' : undefined}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-auto gap-1">
          <Heading as="h1" className="sm:text-2xl">With / Without</Heading>
          <p className="max-w-prose text-sm text-ink-4">Compare how teammates play when selected players sit.</p>
          <YourWeightsTag />
        </div>
        {s.season && <span className="ww-muted ml-auto text-xs">{s.season.season} season</span>}
      </header>

      {s.error && <ErrorMessage message={s.error} />}
      {s.teamsLoading ? <LoadingSpinner /> : <WithWithoutSetup s={s} />}
      {!s.teamsLoading && !s.error && s.teamId == null && (
        <section className="ww-panel ww-empty">
          <strong>Pick an NBA team to start</strong>
          <p>Teams with your fantasy players appear first, followed by teams with someone out today.</p>
        </section>
      )}
      {s.loading && <LoadingSpinner />}
      {s.season && s.split && (
        <>
          <GameSplit s={s} season={s.season} />
          <WithWithoutResults s={s} />
        </>
      )}
    </div>
  )
}
