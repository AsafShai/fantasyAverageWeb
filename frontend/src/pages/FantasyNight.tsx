import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import SlateDatePicker from '../components/boxScores/SlateDatePicker'
import ErrorMessage from '../components/ErrorMessage'
import { CategoryWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import LoadingSpinner from '../components/LoadingSpinner'
import { FantasyNightTeamCard } from '../components/fantasyNight/FantasyNightTeamCard'
import { NightListHead, NightLiveBar, StartersOnlySwitch, TeamFilterMenu } from '../components/fantasyNight/NightControls'
import { buildFantasyNight, fantasyNightMessage, finishedGamesOnly, playersStillPlaying, visibleTeams, withPlayersInProgress, type NightTeamRef } from '../components/fantasyNight/fantasyNight'
import { FantasyNightPoster } from '../components/share/FantasyNightShareCard'
import { ShareCardButton } from '../components/share/ShareCardButton'
import { useMyTeam } from '../context/MyTeamContext'
import { usePersistedState } from '../hooks/usePersistedState'
import MobileFantasyNight from '../mobile/pages/fantasyNight/MobileFantasyNight'
import { useMobileRedesign } from '../mobile/flag'
import {
  useGetAllPlayersQuery,
  useGetBoxScoreboardQuery,
  useGetBoxSlateValuesQuery,
  useGetNbaSeasonWindowQuery,
  useGetTeamsListQuery,
} from '../store/api/fantasyApi'
import type { BoxScoreGame } from '../types/boxScore'
import { getErrorMessage } from '../utils/errorMessage'
import { DEFAULT_CATEGORIES, weightsDifferFromEven, type RankingCategory } from '../utils/playerRankings'
import { addDays, easternToday, nbaSlateToday } from '../utils/slateWindow'

function formatNightLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

// The night refreshes while games are on, as slowly as Box Scores refreshes
// its own Z's: every started box is read for it.
function nightPoll(games: BoxScoreGame[] | undefined, date: string): number {
  if (!games) return 0
  if (games.some(game => game.status === 'live')) return 120_000
  if (date === nbaSlateToday() && games.some(game => game.status === 'scheduled')) return 120_000
  return 0
}

/** My team first, then the league's order. */
function leadWithMine(options: NightTeamRef[], myTeamId: number | null): NightTeamRef[] {
  if (myTeamId == null) return options
  const mine = options.filter(option => option.teamId === myTeamId)
  return mine.length ? [...mine, ...options.filter(option => option.teamId !== myTeamId)] : options
}

const EVEN_WEIGHTS = Object.fromEntries(DEFAULT_CATEGORIES.map(cat => [cat, 1])) as Record<RankingCategory, number>
const NO_CATEGORIES: string[] = []

const WEIGHTS_NOTE = 'Same sliders as Player Rankings, saved together. Night Z, the starters’ averages and the ranks on this page follow them; each stat keeps its own Z. Set a category to 0 to punt it. The share image stays on equal weights.'

const EMPTY_BOX = 'rounded-xl border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400'

const NAV_BUTTON = 'grid h-10 w-10 place-items-center rounded-lg border border-gray-200 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:text-gray-600 dark:disabled:hover:bg-gray-900'

/**
 * Fantasy Night: every fantasy team that played on a night, ranked by the
 * mean Night Z of the players it started, with each player's line and the
 * category Z's behind it. Opens on tonight once its first game tips off,
 * on last night until then; ?date= picks another.
 */
export default function FantasyNight() {
  const [searchParams, setSearchParams] = useSearchParams()
  const lastNight = addDays(easternToday(), -1)
  const tonight = nbaSlateToday()
  const picked = searchParams.get('date')
  // With no date picked the page follows the night: tonight as soon as its
  // first game tips off, last night until then. Tonight's board is watched
  // until then so the page moves on by itself.
  const watchTonight = !picked && tonight > lastNight
  const [tonightPoll, setTonightPoll] = useState(120_000)
  const tonightBoard = useGetBoxScoreboardQuery(tonight, { skip: !watchTonight, pollingInterval: tonightPoll })
  const tonightStarted = tonightBoard.data?.date === tonight && tonightBoard.data.games.some(game => game.counts !== false && game.status !== 'scheduled')
  const nextTonightPoll = tonightStarted ? 0 : 120_000
  if (nextTonightPoll !== tonightPoll) setTonightPoll(nextTonightPoll)
  // Tonight's board decides the default; wait for it rather than flash last night.
  const deciding = watchTonight && !tonightBoard.data && !tonightBoard.isError
  const homeNight = tonightStarted ? tonight : lastNight
  const date = picked || homeNight
  const label = formatNightLabel(date)
  const { myTeamId } = useMyTeam()
  const mobileRedesign = useMobileRedesign()
  const [startersOnly, setStartersOnly] = usePersistedState('fantasyNight.startersOnly', false)
  const [hiddenTeams, setHiddenTeams] = usePersistedState<string[]>('fantasyNight.hiddenTeams', [])
  // Off by default: while games are live, only finished games count.
  const [countLive, setCountLive] = usePersistedState('fantasyNight.countLive', false)
  // Cards the reader opened or closed; the rest follow the default (mine open).
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  // The Player Rankings category weights, the record Trade also reads.
  const [savedWeights, setSavedWeights] = usePersistedState<Record<RankingCategory, number>>('playerRankings.weights', EVEN_WEIGHTS)

  const season = useGetNbaSeasonWindowQuery()
  const seasonStart = season.data?.start
  const seasonEnd = season.data?.end
  // Tonight's slate once it is the slate of the day; nothing past it.
  const latest = nbaSlateToday() > lastNight ? nbaSlateToday() : lastNight
  const max = seasonEnd && seasonEnd < latest ? seasonEnd : latest

  const [poll, setPoll] = useState(0)
  const board = useGetBoxScoreboardQuery(date, { skip: deciding, pollingInterval: poll })
  const boardGames = board.data?.date === date ? board.data.games : undefined
  // The NBA Cup final is on the scoreboard but counts in no fantasy matchup.
  const games = useMemo(() => boardGames?.filter(game => game.counts !== false), [boardGames])
  const uncountedOnly = !!boardGames?.length && games?.length === 0
  const nextPoll = nightPoll(games, date)
  if (nextPoll !== poll) setPoll(nextPoll)
  const started = !!games?.some(game => game.status !== 'scheduled')
  const inProgress = !!games?.some(game => game.status !== 'final')
  const slate = useGetBoxSlateValuesQuery(date, { skip: !started, pollingInterval: poll })
  const slateValues = slate.data?.date === date ? slate.data : undefined
  const liveGames = games?.filter(game => game.status === 'live').length ?? 0
  const stillPlaying = slateValues ? playersStillPlaying(slateValues) : 0
  // The switch only means something while a game is on.
  const liveNow = liveGames > 0 || stillPlaying > 0
  const finishedOnly = liveNow && !countLive
  const values = useMemo(
    () => (slateValues && finishedOnly ? finishedGamesOnly(slateValues) : slateValues),
    [slateValues, finishedOnly],
  )
  // Night Z is measured against the season's pool, as on Box Scores.
  const seasonList = useGetAllPlayersQuery({ limit: 1200, time_period: 'season' })
  const seasonPlayers = seasonList.data?.players
  const teamsList = useGetTeamsListQuery()
  const teamsSettled = teamsList.data != null || teamsList.isError

  // The league's categories, from the season list until the night's arrive,
  // so the weights stay in place while another night loads.
  const weightCategories = values?.categories ?? seasonList.data?.categories ?? NO_CATEGORIES
  const weighted = weightsDifferFromEven(weightCategories, savedWeights)
  const pageWeights = weighted ? savedWeights : undefined

  const night = useMemo(() => {
    if (!values || !slateValues || !seasonPlayers || !teamsSettled) return null
    const counted = buildFantasyNight(values, seasonPlayers, teamsList.data ?? [], pageWeights)
    if (!finishedOnly) return counted
    // Players still in a game stay on show, under their own rule, like the bench.
    return withPlayersInProgress(counted, buildFantasyNight(slateValues, seasonPlayers, teamsList.data ?? [], pageWeights))
  }, [values, slateValues, finishedOnly, seasonPlayers, teamsSettled, teamsList.data, pageWeights])
  // The share image stays on equal weights; the page follows the sliders.
  const evenNight = useMemo(
    () => ((pageWeights || finishedOnly) && values && seasonPlayers && teamsSettled ? buildFantasyNight(values, seasonPlayers, teamsList.data ?? []) : night),
    [pageWeights, finishedOnly, values, seasonPlayers, teamsSettled, teamsList.data, night],
  )
  const teamOptions = useMemo(() => leadWithMine(night?.allTeams ?? [], myTeamId), [night, myTeamId])
  const shown = useMemo(() => (night ? visibleTeams(night, hiddenTeams, startersOnly) : []), [night, hiddenTeams, startersOnly])
  const shareTeams = useMemo(
    () => (evenNight === night ? shown : evenNight ? visibleTeams(evenNight, hiddenTeams, startersOnly) : []),
    [evenNight, night, shown, hiddenTeams, startersOnly],
  )
  const filterActive = teamOptions.some(option => hiddenTeams.includes(option.key))
  const idle = night?.idle.filter(team => !hiddenTeams.includes(team.key)) ?? []
  const playedHidden = night ? night.teams.filter(team => hiddenTeams.includes(team.key)).length : 0
  const gameCount = games?.length ?? values?.games_counted ?? 0
  const leagueTeamCount = night?.allTeams.length ?? teamsList.data?.length ?? 0

  function inSeason(next: string) {
    if (seasonStart && next < seasonStart) return false
    if (next > max) return false
    return true
  }

  function goTo(next: string) {
    if (!inSeason(next)) return
    const params = new URLSearchParams()
    if (next !== homeNight) params.set('date', next)
    setSearchParams(params, { replace: true })
  }

  const prevDate = inSeason(addDays(date, -1)) ? addDays(date, -1) : null
  const nextDate = inSeason(addDays(date, 1)) ? addDays(date, 1) : null
  // Back to where the page opens: tonight once it has started, else last night.
  const showHome = date !== homeNight
  const homeLabel = homeNight === tonight && tonight !== lastNight ? 'Tonight' : 'Last night'

  const summary = night && night.playerCount > 0 && games && games.length > 0 ? (
    <p className="text-center text-[13px] text-gray-500 dark:text-gray-400" data-testid="night-summary">
      {gameCount} game{gameCount === 1 ? '' : 's'} · {night.rankedCount} of {leagueTeamCount} teams had a starter play
      {' · '}{night.playerCount} rostered player{night.playerCount === 1 ? '' : 's'} on the floor
      {inProgress && (finishedOnly ? ' · finished games' : ' · so far')}
    </p>
  ) : null

  // The poster's typefaces load when Share opens; the image waits for them.
  const [posterFonts, setPosterFonts] = useState(false)
  const onPosterFonts = useCallback(() => setPosterFonts(true), [])

  const share = (
    <ShareCardButton
      title="Fantasy Night"
      sheet={mobileRedesign}
      highlightOption
      pending={!night || !posterFonts}
      contentKey={[posterFonts ? 'type' : 'no-type', date, startersOnly, finishedOnly, shareTeams.map(team => `${team.key}:${team.avg}`).join(',')].join('|')}
      shareText={evenNight ? fantasyNightMessage(label, shareTeams, `${window.location.origin}/fantasy-night?date=${date}`) : undefined}
      notice={weighted ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">The image ranks with equal weights, not your category weights.</p>
      ) : undefined}
      renderCard={({ dark, highlightMyTeam }) => (
        <FantasyNightPoster
          onFonts={onPosterFonts}
          dark={dark}
          dateLabel={label}
          games={gameCount}
          teams={shareTeams}
          rankedCount={night?.rankedCount ?? 0}
          leagueTeamCount={leagueTeamCount}
          startersOnly={startersOnly}
          filtered={filterActive}
          highlightTeamId={highlightMyTeam ? myTeamId : null}
        />
      )}
    />
  )

  // Hidden on a night with nothing played yet; kept while a night loads.
  const weightsPanel = !games || started ? (
    <CategoryWeightsPanel
      categories={weightCategories}
      weights={savedWeights}
      onChange={setSavedWeights}
      note={WEIGHTS_NOTE}
    />
  ) : null
  const ledeWeights = weighted ? ', each times your category weight' : ''

  const isMine = (team: NightTeamRef) => myTeamId != null && team.teamId === myTeamId
  // Closed by default, so the whole league fits on a screen; only the one
  // team left by the filter opens itself.
  const isOpen = (team: NightTeamRef) => opened[team.key] ?? shown.length === 1

  const liveBar = (className: string) => (liveNow && started ? (
    <NightLiveBar liveGames={liveGames} stillPlaying={stillPlaying} on={countLive} onChange={setCountLive} className={className} />
  ) : null)

  let body: ReactNode
  if (board.isError) {
    body = <ErrorMessage message={getErrorMessage(board.error, 'Could not load this night')} />
  } else if (!games) {
    body = <LoadingSpinner />
  } else if (uncountedOnly) {
    body = <div className={EMPTY_BOX}>The only game on {label} is the NBA Cup final, which doesn’t count in fantasy, so no fantasy team played.</div>
  } else if (games.length === 0) {
    body = <div className={EMPTY_BOX}>No NBA games on {label}.</div>
  } else if (!started) {
    body = <div className={EMPTY_BOX}>No game has tipped off yet on {label}. Fantasy Night fills in as the games are played.</div>
  } else if (slate.isError) {
    body = <ErrorMessage message={getErrorMessage(slate.error, 'Could not load the night’s players')} />
  } else if (seasonList.isError) {
    body = <ErrorMessage message={getErrorMessage(seasonList.error, 'Could not load the season’s players, so there is no Night Z')} />
  } else if (!night) {
    body = <LoadingSpinner />
  } else if (night.teams.length === 0 && finishedOnly) {
    body = (
      <div className={EMPTY_BOX}>
        No game has finished yet on {label}.{' '}
        <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => setCountLive(true)}>
          Count live games
        </button>{' '}
        to see the night so far.
      </div>
    )
  } else if (night.teams.length === 0) {
    body = <div className={EMPTY_BOX}>No rostered player has played yet on {label}.</div>
  } else {
    body = (
      <div className="flex flex-col gap-2.5 md:gap-3">
        {playedHidden > 0 && (
          <p className="text-center text-xs text-gray-500 dark:text-gray-400">
            {playedHidden} team{playedHidden === 1 ? '' : 's'} hidden by the team filter ·{' '}
            <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => setHiddenTeams([])}>
              Show all
            </button>
          </p>
        )}
        {shown.length === 0 && (
          <div className={EMPTY_BOX}>
            {playedHidden > 0 ? 'No team selected.' : 'Only bench players played for the teams selected.'}
          </div>
        )}
        {finishedOnly && night.playerCount === 0 && (
          <p className="text-center text-[13px] text-gray-500 dark:text-gray-400" data-testid="night-none-finished">
            No game has finished yet, so nothing counts.{' '}
            <button type="button" className="font-semibold text-blue-700 hover:underline dark:text-blue-300" onClick={() => setCountLive(true)}>
              Count live games
            </button>{' '}
            to rank the night so far.
          </p>
        )}
        {shown.length > 1 && (
          <NightListHead
            count={shown.length}
            openCount={shown.filter(isOpen).length}
            onAll={open => setOpened(Object.fromEntries(shown.map(team => [team.key, open])))}
          />
        )}
        {shown.map(team => (
          <FantasyNightTeamCard
            key={team.key}
            team={team}
            startersOnly={startersOnly}
            mine={isMine(team)}
            live={inProgress && !finishedOnly}
            open={isOpen(team)}
            onToggle={() => setOpened(current => ({ ...current, [team.key]: !isOpen(team) }))}
          />
        ))}
        {idle.length > 0 && (
          <p className="mt-2 text-center text-[13px] text-gray-500 dark:text-gray-400">
            No player on the floor: {idle.map(team => team.name).join(', ')}
          </p>
        )}
      </div>
    )
  }

  if (mobileRedesign) {
    return (
      <MobileFantasyNight
        date={date}
        dateLabel={label}
        min={seasonStart}
        max={max}
        prevDate={prevDate}
        nextDate={nextDate}
        showHome={showHome}
        homeLabel={homeLabel}
        onGoTo={goTo}
        onHome={() => goTo(homeNight)}
        startersOnly={startersOnly}
        onStartersOnly={setStartersOnly}
        teamOptions={teamOptions}
        hiddenTeams={hiddenTeams}
        onHiddenTeams={setHiddenTeams}
        myTeamId={myTeamId}
        share={share}
        summary={summary}
        liveBar={liveBar('top-[calc(var(--mr-hdr-h)+6px)]')}
        weights={weightsPanel}
        ledeWeights={ledeWeights}
        body={body}
      />
    )
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-col items-start gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Fantasy Night
          </h1>
          <p className="mt-1 text-[15px] text-gray-500 dark:text-gray-400">
            Every fantasy team that played, and each of its players’ Night Z: the average of the category Z’s shown under each stat{ledeWeights}.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <StartersOnlySwitch on={startersOnly} onChange={setStartersOnly} />
          <TeamFilterMenu options={teamOptions} hidden={hiddenTeams} onChange={setHiddenTeams} myTeamId={myTeamId} />
          {share}
        </div>
      </div>

      <div className="mb-2.5 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Previous day" disabled={!prevDate} onClick={() => prevDate && goTo(prevDate)} className={NAV_BUTTON}>
          ‹
        </button>
        <SlateDatePicker date={date} label={label} min={seasonStart} max={max} onChange={goTo} />
        <button type="button" aria-label="Next day" disabled={!nextDate} onClick={() => nextDate && goTo(nextDate)} className={NAV_BUTTON}>
          ›
        </button>
        {showHome && (
          <button
            type="button"
            onClick={() => goTo(homeNight)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:border-gray-700 dark:bg-gray-900 dark:text-blue-300 dark:hover:bg-gray-800"
          >
            {homeLabel}
          </button>
        )}
      </div>
      <div className="mb-5">{summary}</div>
      {liveBar('top-[64px] mb-4')}
      {weightsPanel && <div className="mb-4">{weightsPanel}</div>}

      {body}
    </div>
  )
}
