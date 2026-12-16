import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import BoxScorePanel from '../components/boxScores/BoxScorePanel'
import SlateDatePicker from '../components/boxScores/SlateDatePicker'
import LinesOfTheNight from '../components/boxScores/LinesOfTheNight'
import MyPlayers from '../components/boxScores/MyPlayers'
import { ScoreboardGames } from '../components/boxScores/ScoreboardGameTile'
import FantasyLineupLegend from '../components/boxScores/FantasyLineupLegend'
import NoSpoilersSwitch from '../components/boxScores/NoSpoilersSwitch'
import { filterMineAppearances, groupAppearances, livePlayersByGame, minePlayersFromRosterDay, myAppearances, playedMinutesByGame } from '../components/boxScores/myPlayerGroups'
import { mineCount, rosterSide } from '../components/boxScores/pregameRoster'
import { nbaTeamId } from '../components/boxScores/proTeam'
import { slatePlayerValues, slateReferencePool } from '../components/boxScores/slateValues'
import type { ZScoreSource } from '../components/boxScores/ZScoreBreakdown'
import ErrorMessage from '../components/ErrorMessage'
import LoadingSpinner from '../components/LoadingSpinner'
import { useMyTeam } from '../context/MyTeamContext'
import { usePersistedState } from '../hooks/usePersistedState'
import { useGetAllPlayersQuery, useGetBoxScoreboardQuery, useGetBoxSlateValuesQuery, useGetGameBoxScoreQuery, useGetInjuryBadgesQuery, useGetNbaSeasonWindowQuery, useGetNbaTeamDepthChartQuery, useGetTeamRosterDayQuery, useGetTeamsListQuery } from '../store/api/fantasyApi'
import type { BoxScoreGame, SlatePlayerValue } from '../types/boxScore'
import { getErrorMessage } from '../utils/errorMessage'
import { useMobileRedesign } from '../mobile/flag'
import MobileBoxScores from '../mobile/nba/MobileBoxScores'
import { buildInjuryBadgeMap, injuryBadgeFor } from '../utils/injuryBadges'
import { easternToday, nbaSlateToday } from '../utils/slateWindow'

function shiftDate(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day))
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

function formatSlateLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

// Games revealed one at a time while No spoilers is on. Only the most recent
// few are kept: a game id is never reused, so old ones are dead weight.
const MAX_REVEALED = 60

function slatePoll(games: BoxScoreGame[] | undefined, date: string): number {
  if (!games) return 0
  if (games.some(game => game.status === 'live')) return 60_000
  if (date === nbaSlateToday() && games.some(game => game.status === 'scheduled')) return 60_000
  return 0
}

// Z-scores and lines of the night read every started box. Refresh them much
// more slowly than the open game so a live slate is not fetched in full.
function valuesPoll(games: BoxScoreGame[] | undefined, date: string, valuesComplete: boolean | undefined): number {
  if (!games || !games.some(game => game.status !== 'scheduled')) return 0
  if (games.some(game => game.status === 'live')) return 120_000
  if (date === nbaSlateToday() && (valuesComplete === false || games.some(game => game.status === 'scheduled'))) return 120_000
  return 0
}

export default function BoxScores() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { myTeamId } = useMyTeam()
  const date = searchParams.get('date') || nbaSlateToday()
  const gameId = searchParams.get('game') ?? ''
  const [noSpoilers, setNoSpoilers] = usePersistedState('boxScores.noSpoilers', false)
  const [revealed, setRevealed] = usePersistedState<string[]>('boxScores.revealedGames', [])
  const today = nbaSlateToday()
  const mobileRedesign = useMobileRedesign()
  const season = useGetNbaSeasonWindowQuery()
  const seasonStart = season.data?.start
  const seasonEnd = season.data?.end

  const [boardPoll, setBoardPoll] = useState(0)
  const [boxPoll, setBoxPoll] = useState(0)
  const [slateValuesPoll, setSlateValuesPoll] = useState(0)
  const board = useGetBoxScoreboardQuery(date, { pollingInterval: boardPoll })
  const games = board.data?.date === date ? board.data.games : undefined
  const nextBoardPoll = slatePoll(games, date)
  if (nextBoardPoll !== boardPoll) setBoardPoll(nextBoardPoll)
  const selectedId = games?.some(game => game.game_id === gameId) ? gameId : ''
  const boxScore = useGetGameBoxScoreQuery(selectedId, {
    skip: !selectedId,
    pollingInterval: boxPoll,
  })
  const boxReady = boxScore.data?.game_id === selectedId ? boxScore.data : undefined
  const nextBoxPoll = boxReady?.status === 'live' ? 60_000 : 0
  if (nextBoxPoll !== boxPoll) setBoxPoll(nextBoxPoll)
  const slateValues = useGetBoxSlateValuesQuery(date, { skip: !games?.length, pollingInterval: slateValuesPoll })
  const values = slateValues.currentData?.date === date ? slateValues.currentData : undefined
  const nextValuesPoll = valuesPoll(games, date, values?.complete)
  if (nextValuesPoll !== slateValuesPoll) setSlateValuesPoll(nextValuesPoll)
  const { refetch: refetchSlateValues } = slateValues
  const previousGames = useRef<{ date: string; games: BoxScoreGame[] } | null>(null)
  useEffect(() => {
    if (!games) return
    const previous = previousGames.current
    previousGames.current = { date, games }
    if (previous?.date !== date) return
    const previousStatuses = new Map(previous.games.map(game => [game.game_id, game.status]))
    // The scoreboard sees tipoff and the final whistle before the slower stats feed.
    if (games.some(game => game.status !== 'scheduled' && previousStatuses.get(game.game_id) !== game.status)) {
      refetchSlateValues()
    }
  }, [date, games, refetchSlateValues])
  const playedByGame = useMemo(() => values ? playedMinutesByGame(values) : undefined, [values])
  const liveByGame = useMemo(() => livePlayersByGame(values, boxReady), [values, boxReady])
  const fantasyPlayers = values?.fantasy_players
  // Z comes from the Player Rankings page's own code, against the season's pool.
  // No Z shows until that list has loaded, and none if it fails: a number
  // measured against the night's own players would not match the game log.
  const seasonList = useGetAllPlayersQuery({ limit: 1200, time_period: 'season' })
  const seasonPlayers = seasonList.data?.players
  const ranked = useMemo(
    () => (values?.categories != null && seasonPlayers ? slatePlayerValues(values, seasonPlayers) : []),
    [values, seasonPlayers],
  )
  const zSource = useMemo<ZScoreSource | undefined>(() => {
    if (!values?.categories?.length || !seasonPlayers) return undefined
    const pool = slateReferencePool(values, seasonPlayers)
    if (pool.length === 0) return undefined
    return { pool, categories: values.categories, reverseCategories: values.reverse_categories }
  }, [values, seasonPlayers])
  const valueMap = useMemo(() => {
    const map = new Map<string, SlatePlayerValue>()
    for (const player of ranked) map.set(player.player_id, player)
    return map
  }, [ranked])
  const selected = games?.find(game => game.game_id === selectedId)
  const awaitingRoster = selected?.status === 'scheduled'
  const awayTeamId = awaitingRoster && selected ? nbaTeamId(selected.away.abbreviation) : ''
  const homeTeamId = awaitingRoster && selected ? nbaTeamId(selected.home.abbreviation) : ''
  const awayChart = useGetNbaTeamDepthChartQuery(awayTeamId, { skip: !awayTeamId })
  const homeChart = useGetNbaTeamDepthChartQuery(homeTeamId, { skip: !homeTeamId })
  const injuryToday = easternToday()
  const futureSlate = date > today
  const { currentData: rosterDay } = useGetTeamRosterDayQuery(
    { teamId: myTeamId ?? 0, date: futureSlate ? undefined : date },
    { skip: myTeamId == null },
  )
  const slateRoster = useMemo(() => {
    if (!rosterDay || (!futureSlate && rosterDay.date !== date)) return undefined
    return minePlayersFromRosterDay(rosterDay.players, futureSlate)
  }, [rosterDay, date, futureSlate])
  const mineIds = useMemo(() => {
    const ids = new Set<string>()
    for (const player of slateRoster ?? []) {
      if (player.player_id != null) ids.add(String(player.player_id))
    }
    return ids
  }, [slateRoster])
  const { currentData: injuries } = useGetInjuryBadgesQuery(date, {
    skip: myTeamId == null || date < injuryToday || date > shiftDate(injuryToday, 1)
      || !games?.some(game => game.status === 'scheduled'),
    pollingInterval: 5 * 60_000,
  })
  const outIds = useMemo(() => {
    const ids = new Set<string>()
    if (injuries?.date !== date) return ids
    const badges = buildInjuryBadgeMap(injuries.badges.filter(badge => badge.source === 'report'))
    for (const player of slateRoster ?? []) {
      const badge = injuryBadgeFor(badges, player.player_name)
      if (player.player_id != null && badge?.status.trim().toLowerCase() === 'out') ids.add(String(player.player_id))
    }
    return ids
  }, [date, injuries, slateRoster])
  const mineSlate = useMemo(() => {
    if (myTeamId == null || !slateRoster || !games) return null
    const rows = filterMineAppearances(myAppearances(slateRoster, games), outIds)
    return groupAppearances(rows)
  }, [myTeamId, slateRoster, games, outIds])
  const teams = useGetTeamsListQuery(undefined, { skip: !awaitingRoster })
  const pregame = useMemo(() => {
    if (!awaitingRoster || !seasonPlayers || !awayChart.data || !homeChart.data) return null
    const abbrev = new Map<number, string>()
    const names = new Map<number, string>()
    for (const team of teams.data ?? []) {
      names.set(team.team_id, team.team_name)
      if (team.abbrev) abbrev.set(team.team_id, team.abbrev)
    }
    return {
      away: rosterSide(awayChart.data, seasonPlayers, abbrev, names),
      home: rosterSide(homeChart.data, seasonPlayers, abbrev, names),
    }
  }, [awaitingRoster, seasonPlayers, teams.data, awayChart.data, homeChart.data])
  const rosterLoading = seasonList.isLoading || awayChart.isLoading || homeChart.isLoading
  const rosterError = seasonList.isError || awayChart.isError || homeChart.isError

  function toggleReveal(id: string) {
    setRevealed(current => current.includes(id)
      ? current.filter(item => item !== id)
      : [...current, id].slice(-MAX_REVEALED))
  }

  function inSeason(next: string) {
    if (seasonStart && next < seasonStart) return false
    if (seasonEnd && next > seasonEnd) return false
    return true
  }

  function goTo(next: string) {
    if (!inSeason(next)) return
    const params = new URLSearchParams()
    params.set('date', next)
    setSearchParams(params, { replace: true })
  }

  function selectGame(id: string) {
    const params = new URLSearchParams()
    params.set('date', date)
    params.set('game', id)
    setSearchParams(params, { replace: true })
  }

  function toggleGame(id: string) {
    if (id === selectedId) {
      const params = new URLSearchParams()
      params.set('date', date)
      setSearchParams(params, { replace: true })
      return
    }
    selectGame(id)
  }

  function openFromMyPlayers(id: string) {
    selectGame(id)
    const panelId = mobileRedesign ? 'mr-nba-box-panel' : 'box-score-game-panel'
    requestAnimationFrame(() => document.getElementById(panelId)?.scrollIntoView?.({ block: 'start' }))
  }

  const cards = games?.map(game => ({
    game,
    selected: game.game_id === selectedId,
    hideScores: noSpoilers && !revealed.includes(game.game_id),
    mineCount: slateRoster ? mineCount(game, slateRoster, outIds, playedByGame, liveByGame) : null,
  }))

  if (mobileRedesign) {
    return (
      <MobileBoxScores
        noSpoilers={noSpoilers}
        onNoSpoilers={setNoSpoilers}
        date={date}
        dateLabel={formatSlateLabel(date)}
        min={seasonStart}
        max={seasonEnd}
        prevDate={inSeason(shiftDate(date, -1)) ? shiftDate(date, -1) : null}
        nextDate={inSeason(shiftDate(date, 1)) ? shiftDate(date, 1) : null}
        showToday={date !== today && inSeason(today)}
        onGoTo={goTo}
        onGoToday={() => goTo(today)}
        status={
          <>
            {board.isLoading && <LoadingSpinner />}
            {board.isError && <ErrorMessage message={getErrorMessage(board.error, 'Could not load this slate')} />}
            {games && games.length === 0 && (
              <div className="mr-card mr-nba-empty">No NBA games on {formatSlateLabel(date)}.</div>
            )}
            {games && games.length > 0 && (
              <>
                <FantasyLineupLegend className="mb-2 px-1" />
              </>
            )}
          </>
        }
        cards={cards ?? null}
        onToggleGame={toggleGame}
        panel={
          <div id="mr-nba-box-panel" className="mr-nba-panel">
            {selectedId && !boxReady && (boxScore.isLoading || boxScore.isFetching) && <LoadingSpinner />}
            {boxScore.isError && <ErrorMessage message={getErrorMessage(boxScore.error, 'Could not load this box score')} />}
            {boxReady && (
              <BoxScorePanel
                key={boxReady.game_id}
                game={boxReady}
                hideScores={noSpoilers}
                revealed={revealed.includes(boxReady.game_id)}
                onToggleReveal={() => toggleReveal(boxReady.game_id)}
                values={values ? valueMap : undefined}
                fantasyPlayers={fantasyPlayers}
                pregame={awaitingRoster ? pregame : undefined}
                pregameLoading={Boolean(awaitingRoster && !pregame && rosterLoading)}
                pregameError={Boolean(awaitingRoster && rosterError)}
                mineIds={myTeamId != null ? mineIds : undefined}
                zSource={zSource}
              />
            )}
          </div>
        }
        extras={
          <>
            {games && ranked.length > 0 && (
              <LinesOfTheNight
                key={`${date}-${noSpoilers}`}
                players={ranked}
                spoilerGuard={noSpoilers}
                inProgress={!values?.complete}
                dateLabel={formatSlateLabel(date)}
                games={games.length}
                zSource={zSource}
              />
            )}
            {mineSlate && (
              <MyPlayers
                key={`my-players-${date}-${noSpoilers}`}
                groups={mineSlate}
                spoilerGuard={noSpoilers}
                fantasyPlayers={fantasyPlayers}
                playerValues={valueMap}
                slateComplete={values?.complete}
                zSource={zSource}
                onOpenGame={openFromMyPlayers}
              />
            )}
          </>
        }
      />
    )
  }

  return (
    <div className="mx-auto max-w-screen-2xl px-4 pb-12 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
            Box Scores
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {noSpoilers ? 'Names only. Scores and stats stay hidden.' : 'Every NBA game on the slate, with the full box.'}
          </p>
          {games && games.length > 0 && <FantasyLineupLegend className="mt-2 max-w-2xl" />}
        </div>
        <NoSpoilersSwitch on={noSpoilers} onChange={setNoSpoilers} />
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          aria-label="Previous day"
          disabled={!inSeason(shiftDate(date, -1))}
          onClick={() => goTo(shiftDate(date, -1))}
          className="grid h-10 w-10 place-items-center rounded-lg border border-gray-200 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:text-gray-600 dark:disabled:hover:bg-gray-900"
        >
          ‹
        </button>
        <SlateDatePicker
          date={date}
          label={formatSlateLabel(date)}
          min={seasonStart}
          max={seasonEnd}
          onChange={goTo}
        />
        <button
          type="button"
          aria-label="Next day"
          disabled={!inSeason(shiftDate(date, 1))}
          onClick={() => goTo(shiftDate(date, 1))}
          className="grid h-10 w-10 place-items-center rounded-lg border border-gray-200 bg-white text-lg text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:text-gray-300 disabled:hover:bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800 dark:disabled:text-gray-600 dark:disabled:hover:bg-gray-900"
        >
          ›
        </button>
        {date !== today && inSeason(today) && (
          <button
            type="button"
            onClick={() => goTo(today)}
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:border-gray-700 dark:bg-gray-900 dark:text-blue-300 dark:hover:bg-gray-800"
          >
            Today
          </button>
        )}
      </div>

      {board.isLoading && <LoadingSpinner />}
      {board.isError && <ErrorMessage message={getErrorMessage(board.error, 'Could not load this slate')} />}

      {games && games.length === 0 && (
        <div className="rounded-xl border border-dashed border-gray-300 px-4 py-16 text-center text-sm text-gray-500 dark:border-gray-600">
          No NBA games on {formatSlateLabel(date)}.
        </div>
      )}

      {cards && cards.length > 0 && (
        <>
          {ranked.length > 0 && (
            <LinesOfTheNight
              key={`${date}-${noSpoilers}`}
              players={ranked}
              spoilerGuard={noSpoilers}
              inProgress={!values?.complete}
              dateLabel={formatSlateLabel(date)}
              games={cards.length}
              zSource={zSource}
            />
          )}
          {mineSlate && (
            <MyPlayers
              key={`my-players-${date}-${noSpoilers}`}
              groups={mineSlate}
              spoilerGuard={noSpoilers}
              fantasyPlayers={fantasyPlayers}
              playerValues={valueMap}
              slateComplete={values?.complete}
              zSource={zSource}
              onOpenGame={openFromMyPlayers}
            />
          )}
          <ScoreboardGames key={date} cards={cards} onToggleGame={toggleGame} />

          <div id="box-score-game-panel" className="mt-4 scroll-mt-20">
            {selectedId && !boxReady && (boxScore.isLoading || boxScore.isFetching) && <LoadingSpinner />}
            {boxScore.isError && <ErrorMessage message={getErrorMessage(boxScore.error, 'Could not load this box score')} />}
            {boxReady && (
              <BoxScorePanel
                key={boxReady.game_id}
                game={boxReady}
                hideScores={noSpoilers}
                revealed={revealed.includes(boxReady.game_id)}
                onToggleReveal={() => toggleReveal(boxReady.game_id)}
                values={values ? valueMap : undefined}
                fantasyPlayers={fantasyPlayers}
                pregame={awaitingRoster ? pregame : undefined}
                pregameLoading={Boolean(awaitingRoster && !pregame && rosterLoading)}
                pregameError={Boolean(awaitingRoster && rosterError)}
                mineIds={myTeamId != null ? mineIds : undefined}
                zSource={zSource}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
