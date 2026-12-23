import { useCallback, useId, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import SlateDatePicker from '../components/boxScores/SlateDatePicker'
import ErrorMessage from '../components/ErrorMessage'
import { CategoryWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import LoadingSpinner from '../components/LoadingSpinner'
import { FantasyNightPlayersTable } from '../components/fantasyNight/FantasyNightPlayersTable'
import { FantasyNightTeamCard } from '../components/fantasyNight/FantasyNightTeamCard'
import { FantasyNightViewTabs, type FantasyNightView } from '../components/fantasyNight/FantasyNightViewTabs'
import { NightScatterSection } from '../components/fantasyNight/NightScatterSection'
import { DEFAULT_NIGHT_MAP } from '../components/fantasyNight/nightScatter'
import { NightListHead, NightLiveBar, TeamFilterMenu } from '../components/fantasyNight/NightControls'
import { buildFantasyNight, buildNightPlayerRows, DEFAULT_MIN_MINUTES, fantasyNightMessage, finishedGamesOnly, playersStillPlaying, sortNightPlayerRows, visibleTeams, withPlayersInProgress, type NightPlayerFilter, type NightPlayerStatView, type NightTeamRef } from '../components/fantasyNight/fantasyNight'
import { FantasyNightPoster } from '../components/share/FantasyNightShareCard'
import { ShareCardButton } from '../components/share/ShareCardButton'
import { useMyTeam } from '../context/MyTeamContext'
import { useCurrentNight } from '../hooks/useCurrentNight'
import { usePersistedState } from '../hooks/usePersistedState'
import MobileFantasyNight from '../mobile/pages/fantasyNight/MobileFantasyNight'
import { useMobileRedesign } from '../mobile/flag'
import { Segmented } from '../mobile/ui/Segmented'
import type { SortState } from '../mobile/ui/DataTable'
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
import { orderCategories } from '../utils/statOrder'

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
const PLAYER_WEIGHTS_NOTE = 'Night Z follows your Player Rankings category weights. Set a category to 0 to punt it; the box score stats don’t change.'
const PLAYER_FILTERS = [
  { value: 'all', label: 'All' }, { value: 'rostered', label: 'Rostered' }, { value: 'starters', label: 'Started' }, { value: 'fa', label: 'FA' },
] as const
const modeIcon = (d: string) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0"><path d={d} /></svg>
)
const PLAYER_MODES = [
  { value: 'table', label: 'Table', icon: modeIcon('M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9') },
  { value: 'graph', label: 'Graph', icon: modeIcon('M4 4v16h16M9 15h.01M12 9h.01M15 13h.01M18 7h.01') },
] as const
const TEAM_PLAYER_FILTERS = [{ value: 'all', label: 'All players' }, { value: 'starters', label: 'Starters only' }] as const
const DEFAULT_PLAYER_SORT: SortState = { key: 'nightZ', dir: 'desc' }
const ALWAYS_SORTABLE = new Set(['rank', 'player', 'nightZ', 'ownership', 'minutes', 'usage'])

const EMPTY_BOX = 'rounded-xl border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400'

const NAV_BUTTON = 'grid h-10 w-10 place-items-center rounded-lg border border-gray-200 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:text-gray-600 dark:disabled:hover:bg-gray-900'

/**
 * Fantasy Night: every fantasy team that played on a night, ranked by the
 * mean Night Z of the players it started, with each player's line and the
 * category Z's behind it. Opens on the night the backend calls current (the
 * latest one a game has tipped off on, so tonight from its first tip, last
 * night until then); ?date= picks another.
 */
export default function FantasyNight() {
  const [searchParams, setSearchParams] = useSearchParams()
  const today = easternToday()
  const lastNight = addDays(today, -1)
  const picked = searchParams.get('date')
  // With no date picked the page follows the night the backend calls current,
  // and moves on by itself at the next night's first tip. Wait for it rather
  // than flash another night; if it fails, last night.
  const current = useCurrentNight(!!picked)
  const deciding = !picked && !current.data && !current.isError
  const homeNight = current.data?.date ?? lastNight
  const date = picked || homeNight
  const label = formatNightLabel(date)
  const { myTeamId } = useMyTeam()
  const mobileRedesign = useMobileRedesign()
  const viewId = useId()
  const [view, setView] = useState<FantasyNightView>('team')
  const [playerFilter, setPlayerFilter] = useState<NightPlayerFilter>('all')
  const [playerSort, setPlayerSort] = useState<SortState>(DEFAULT_PLAYER_SORT)
  const [playerStatView, setPlayerStatView] = useState<NightPlayerStatView>('stats')
  const [playerMinMinutes, setPlayerMinMinutes] = useState(DEFAULT_MIN_MINUTES)
  const [playerMode, setPlayerMode] = usePersistedState<'table' | 'graph'>('fantasyNight.playerMode', 'table')
  const [mapSettings, setMapSettings] = useState(DEFAULT_NIGHT_MAP)
  const byPlayers = view === 'players'
  const graph = byPlayers && playerMode === 'graph'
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
  const latest = [nbaSlateToday(), lastNight, homeNight].reduce((a, b) => (b > a ? b : a))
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
    if (byPlayers || !values || !slateValues || !seasonPlayers || !teamsSettled) return null
    const counted = buildFantasyNight(values, seasonPlayers, teamsList.data ?? [], pageWeights)
    if (!finishedOnly) return counted
    // Players still in a game stay on show, under their own rule, like the bench.
    return withPlayersInProgress(counted, buildFantasyNight(slateValues, seasonPlayers, teamsList.data ?? [], pageWeights))
  }, [byPlayers, values, slateValues, finishedOnly, seasonPlayers, teamsSettled, teamsList.data, pageWeights])
  // The share image stays on equal weights; the page follows the sliders.
  const evenNight = useMemo(
    () => (!byPlayers && (pageWeights || finishedOnly) && values && seasonPlayers && teamsSettled ? buildFantasyNight(values, seasonPlayers, teamsList.data ?? []) : night),
    [byPlayers, pageWeights, finishedOnly, values, seasonPlayers, teamsSettled, teamsList.data, night],
  )
  const playerRows = useMemo(() => (
    byPlayers && slateValues && seasonPlayers && teamsSettled
      ? buildNightPlayerRows(slateValues, seasonPlayers, teamsList.data ?? [], pageWeights)
      : null
  ), [byPlayers, slateValues, seasonPlayers, teamsSettled, teamsList.data, pageWeights])
  const playerCategories = useMemo(() => orderCategories(slateValues?.categories ?? NO_CATEGORIES), [slateValues?.categories])
  const displayedSort = ALWAYS_SORTABLE.has(playerSort.key) || playerCategories.includes(playerSort.key) ? playerSort : DEFAULT_PLAYER_SORT
  const shownPlayers = useMemo(
    () => {
      if (!playerRows) return []
      const eligible = playerMinMinutes > 0 ? playerRows.filter(row => row.seconds >= playerMinMinutes * 60) : playerRows
      return sortNightPlayerRows(eligible, playerFilter, displayedSort, playerStatView)
    },
    [playerRows, playerFilter, displayedSort, playerStatView, playerMinMinutes],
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
  const homeLabel = homeNight === today ? 'Tonight' : homeNight === lastNight ? 'Last night' : 'Latest night'

  const summary = byPlayers ? (playerRows && playerRows.length > 0 && (
    <p className="text-center text-[13px] text-gray-500 dark:text-gray-400" data-testid="night-player-summary">
      {gameCount} {gameCount === 1 ? 'game' : 'games'} · {graph ? playerRows.length : shownPlayers.length}
      {!graph && shownPlayers.length !== playerRows.length && ` of ${playerRows.length}`} {playerRows.length === 1 ? 'player' : 'players'}
      {liveNow && ' · includes live games'}
    </p>
  )) : night && night.playerCount > 0 && games && games.length > 0 ? (
    <p className="text-center text-[13px] text-gray-500 dark:text-gray-400" data-testid="night-summary">
      {gameCount} game{gameCount === 1 ? '' : 's'} · {night.rankedCount} of {leagueTeamCount} teams had a starter play
      {' · '}{night.playerCount} rostered player{night.playerCount === 1 ? '' : 's'} on the floor
      {inProgress && (finishedOnly ? ' · finished games' : ' · so far')}
    </p>
  ) : null

  // The poster's typefaces load when Share opens; the image waits for them.
  const [posterFonts, setPosterFonts] = useState(false)
  const onPosterFonts = useCallback(() => setPosterFonts(true), [])

  const share = !byPlayers && (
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
      note={byPlayers ? PLAYER_WEIGHTS_NOTE : WEIGHTS_NOTE}
    />
  ) : null
  const ledeWeights = weighted ? ', each times your category weight' : ''

  const isMine = (team: NightTeamRef) => myTeamId != null && team.teamId === myTeamId
  // Closed by default, so the whole league fits on a screen; only the one
  // team left by the filter opens itself.
  const isOpen = (team: NightTeamRef) => opened[team.key] ?? shown.length === 1

  const liveBar = (className: string) => (!byPlayers && liveNow && started ? (
    <NightLiveBar liveGames={liveGames} stillPlaying={stillPlaying} on={countLive} onChange={setCountLive} className={className} />
  ) : null)

  const switchClass = mobileRedesign ? 'mr-nba-grow-0' : 'mr-fit'
  const viewTabs = <FantasyNightViewTabs id={viewId} view={view} onChange={setView} />
  const viewControl = byPlayers ? (
    // What to look at, up by the tabs; who is in it is a filter, down with the table's or the graph's own.
    <Segmented label="Show players as" options={PLAYER_MODES} value={playerMode} onChange={setPlayerMode} className={switchClass} />
  ) : (
    <Segmented
      label="Players shown"
      options={TEAM_PLAYER_FILTERS}
      value={startersOnly ? 'starters' : 'all'}
      onChange={value => setStartersOnly(value === 'starters')}
      className={switchClass}
    />
  )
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
  } else if (byPlayers) {
    body = !playerRows ? <LoadingSpinner /> : (
      <>
        {playerRows.some(row => row.ownership === 'unknown') && (
          <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">Fantasy rosters are unavailable for this date.</p>
        )}
        {!graph ? <FantasyNightPlayersTable
          rows={shownPlayers}
          categories={playerCategories}
          sort={displayedSort}
          onSortChange={setPlayerSort}
          myTeamId={myTeamId}
          empty={playerRows.length ? `No players match the selected filters.${playerMinMinutes > 0 ? ' Try lowering the minimum minutes.' : ''}` : 'No players have logged playing time yet.'}
          weights={pageWeights}
          statView={playerStatView}
          onStatViewChange={setPlayerStatView}
          minMinutes={playerMinMinutes}
          onMinMinutesChange={setPlayerMinMinutes}
          filter={<Segmented label="Players shown" options={PLAYER_FILTERS} value={playerFilter} onChange={setPlayerFilter} size={mobileRedesign ? 'md' : 'sm'} className={mobileRedesign ? '' : 'mr-fit'} />}
        /> : playerRows.length === 0 ? <div className={EMPTY_BOX}>No players have logged playing time yet.</div> : (
          <NightScatterSection
            players={playerRows}
            categories={playerCategories}
            reverseCategories={slateValues?.reverse_categories ?? NO_CATEGORIES}
            myTeamId={myTeamId}
            date={date}
            dateLabel={label}
            weights={pageWeights}
            settings={mapSettings}
            onSettingsChange={setMapSettings}
          />
        )}
      </>
    )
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

  const viewPanels = (['team', 'players'] as const).map(option => (
    <div
      key={option}
      role="tabpanel"
      id={`${viewId}-panel-${option}`}
      aria-labelledby={`${viewId}-tab-${option}`}
      hidden={view !== option}
      tabIndex={view === option ? 0 : undefined}
      className="min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
    >
      {view === option ? body : null}
    </div>
  ))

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
        byPlayers={byPlayers}
        viewSwitch={viewTabs}
        playersShownSwitch={viewControl}
        teamOptions={teamOptions}
        hiddenTeams={hiddenTeams}
        onHiddenTeams={setHiddenTeams}
        myTeamId={myTeamId}
        share={share}
        summary={summary}
        liveBar={liveBar('top-[calc(var(--mr-hdr-h)+6px)]')}
        weights={weightsPanel}
        ledeWeights={ledeWeights}
        body={viewPanels}
      />
    )
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mb-5">
        <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
          Fantasy Night
        </h1>
        <p className="mt-1 text-[15px] text-gray-500 dark:text-gray-400">
          {byPlayers
            ? `Every player who got on the floor, ranked by Night Z${weighted ? ' using your category weights' : ''}.`
            : <>Every fantasy team that played, and each of its players’ Night Z: the average of the category Z’s shown under each stat{ledeWeights}.</>}
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {viewTabs}
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          {viewControl}
          {!byPlayers && (
            <>
              <TeamFilterMenu options={teamOptions} hidden={hiddenTeams} onChange={setHiddenTeams} myTeamId={myTeamId} />
              {share}
            </>
          )}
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

      {viewPanels}
    </div>
  )
}
