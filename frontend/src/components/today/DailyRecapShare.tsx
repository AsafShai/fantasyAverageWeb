import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { useShareWeights } from '../../hooks/useShareWeights'
import { weightsParam, type CategoryWeights } from '../../utils/categoryWeights'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  useGetAllPlayersQuery,
  useGetBoxSlateValuesQuery,
  useGetLeagueActivityQuery,
  useGetRankChangesQuery,
  useGetRankingsQuery,
  useGetRecapNightQuery,
  useGetSurprisesForDateQuery,
  useGetTodayHubQuery,
} from '../../store/api/fantasyApi'
import { slatePlayerValues } from '../boxScores/slateValues'
import { ShareCardButton, type ShareCardOptions } from '../share/ShareCardButton'
import { useRecapFonts } from '../share/useRecapFonts'
import { DailyRecapLoadingCard, DailyRecapShareCard } from '../share/DailyRecapShareCard'
import { toLocalIso } from '../../utils/dateRange'
import {
  buildDailyRecap,
  dailyRecapMessage,
  isOffNight,
  recapNightLabel,
  recapNightNote,
  recapNightNotice,
  RECAP_SURPRISE_BAR,
  type RecapNotice,
} from '../../utils/dailyRecap'

interface QueryState {
  data?: unknown
  isError: boolean
  isLoading: boolean
  isFetching: boolean
  isUninitialized: boolean
}

/** Still waiting on a query that has not failed. A skipped query is not
 * waiting: pass the same flag the query's `skip` is the negation of, or a
 * skipped query (never loaded) holds the poster on "Loading" for good. */
function pending(query: QueryState, enabled: boolean): boolean {
  if (!enabled) return false
  return query.data == null && !query.isError && (query.isLoading || query.isFetching || query.isUninitialized)
}

/** The day after an ISO date, in the viewer's calendar. */
function dayAfter(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + 1)
  return toLocalIso(date)
}

function DailyRecapLoader({ dark, seasonStart, weights, onReady }: ShareCardOptions & {
  seasonStart?: string | null
  /** Undefined: every category counts the same. */
  weights: CategoryWeights | undefined
  onReady: (key: string, text: string | undefined, notice: RecapNotice) => void
}) {
  // Opening Share asks the backend again which night is finished: every game
  // final and stored, its Boom or Bust scored and the standings (the night's
  // ranking, riser and faller) holding it. Until the newest night is, the
  // backend names the night before it, so the poster never mixes the two.
  const recapNight = useGetRecapNightQuery(undefined, { refetchOnMountOrArgChange: true })
  // A backend without recap-night: the hub's newest ledger night, as before.
  const hub = useGetTodayHubQuery(undefined, { skip: !recapNight.isError })
  const fallback = recapNight.isError
  const nightWaiting = fallback
    ? !hub.isError && (hub.isUninitialized || hub.isLoading || hub.isFetching || hub.data == null)
    : recapNight.isUninitialized || recapNight.isLoading || recapNight.isFetching || recapNight.data == null
  const nightly = (fallback ? hub.data?.last_nightly : recapNight.data?.night) ?? null
  const newest = fallback ? null : (recapNight.data?.newest ?? null)
  const night = nightly?.game_date ?? null
  // An off night has no slate and no new standings. Rank changes would
  // otherwise repeat the previous scoring period on this poster.
  const offNight = isOffNight(nightly?.status)
  // One flag per group of queries, used for both its `skip` and its `pending`:
  // a query skipped on an off night must not be waited for.
  const nightGames = !nightWaiting && !offNight
  const withNight = nightGames && night != null
  const start = night == null ? '' : (seasonStart && night < seasonStart ? seasonStart : night)
  const end = night == null ? '' : dayAfter(night)
  const rangeOk = withNight && start !== '' && start < end
  // A team with no games that night is left out of the ranking: the others
  // share the points among themselves.
  const rankings = useGetRankingsQuery({ startDate: start, endDate: end, settled: true, playedOnly: true }, { skip: !rangeOk })
  // The riser and faller of this night, named: not whatever pair of
  // standings is newest when the request lands.
  const moves = useGetRankChangesQuery({ mode: 'averages', settled: true, night: night ?? undefined }, { skip: !nightGames })
  const surprises = useGetSurprisesForDateQuery(night ?? '', { skip: !withNight })
  const slate = useGetBoxSlateValuesQuery(night ?? '', { skip: !withNight })
  // Who was picked up when, for the best pickup of the night. If it fails the poster goes out without that block.
  const activity = useGetLeagueActivityQuery(undefined, { skip: !nightGames })

  // The season's players: every night Z on the poster is measured against
  // their pool. If the list fails the poster goes out without the night's lines.
  const season = useGetAllPlayersQuery({ page: 1, limit: 1200 }, { skip: !nightGames })
  const seasonPlayers = season.data?.players

  const players = useMemo(
    () => (slate.data?.categories != null && seasonPlayers ? slatePlayerValues(slate.data, seasonPlayers, weights) : []),
    [slate.data, seasonPlayers, weights],
  )
  const recap = useMemo(() => buildDailyRecap(offNight ? {
    rankings: [],
    categories: [],
    moves: [],
    players: [],
    good: [],
    bad: [],
    thresholds: RECAP_SURPRISE_BAR,
  } : {
    rankings: rankings.data?.averages_rankings ?? [],
    categories: rankings.data?.categories ?? [],
    moves: moves.data?.teams ?? [],
    players,
    good: surprises.data?.good ?? [],
    bad: surprises.data?.bad ?? [],
    thresholds: RECAP_SURPRISE_BAR,
    activity: activity.data ?? null,
    night,
  }), [offNight, rankings.data, moves.data, players, surprises.data, activity.data, night])

  // The poster's typefaces ride inside the card (see recapFonts.ts). Loaded
  // here so they cost nothing until someone opens Share; if the chunk fails
  // the poster still goes out, in the system's condensed faces.
  const { fontCss, settled: fontsSettled } = useRecapFonts()

  const waiting = nightWaiting
    || !fontsSettled
    || pending(rankings, rangeOk)
    || pending(moves, nightGames)
    || pending(surprises, withNight)
    || pending(slate, withNight)
    || pending(activity, nightGames)
    || pending(season, nightGames)
  const label = recapNightLabel(
    offNight ? null : rankings.data?.actual_start_date,
    offNight ? null : rankings.data?.actual_end_date,
    night,
  )
  const subtitle = label.linesNote ? `${label.headline} · lines ${label.linesNote}` : label.headline
  const nightNote = recapNightNote(
    offNight ? null : slate.data?.games_counted,
    offNight ? null : rankings.data?.averages_rankings.length,
    offNight ? null : rankings.data?.league_team_count,
  )
  const key = waiting ? 'loading' : [
    offNight ? 'off' : '',
    label.headline,
    label.linesNote ?? '',
    nightNote.note ?? '',
    recap.best?.teamId, recap.best?.averageZ,
    recap.worst?.teamId, recap.worst?.averageZ,
    recap.rise.map(move => move.teamId).join(','), recap.rise[0]?.totalDelta,
    recap.fall.map(move => move.teamId).join(','), recap.fall[0]?.totalDelta,
    weightsParam(weights) ?? '',
    recap.lines.map(player => player.id).join(','),
    recap.freeAgents.map(player => player.id).join(','),
    recap.started?.id ?? '',
    recap.benched?.id ?? '',
    recap.pickup?.id ?? '',
    recap.boom.shown.map(row => row.id).join(','),
    recap.bust.shown.map(row => row.id).join(','),
    recap.boom.more.map(row => row.id).join(','),
    recap.bust.more.map(row => row.id).join(','),
  ].join('|')
  const text = waiting ? undefined : dailyRecapMessage(label.headline, recap.best, `${window.location.origin}/`, offNight)
  const notice = useMemo(
    () => recapNightNotice({ resolving: nightWaiting, night: nightly, newest }),
    [nightWaiting, nightly, newest],
  )

  useEffect(() => { onReady(key, text, notice) }, [key, text, notice, onReady])

  if (waiting) return <DailyRecapLoadingCard dark={dark} fontCss={fontCss} />
  return (
    <DailyRecapShareCard
      dark={dark}
      subtitle={subtitle}
      note={nightNote.note ?? undefined}
      teamsLeftOut={nightNote.teamsLeftOut}
      offNight={offNight}
      recap={recap}
      weights={weights}
      fontCss={fontCss}
    />
  )
}

/** Share button for the Today page. Requests start when the menu opens.
 * The night is the newest one the backend calls finished, never the live
 * slate, and the menu names it before anything is sent. */
export function DailyRecapShare({ sheet = false, seasonStart }: { sheet?: boolean; seasonStart?: string | null }) {
  const [contentKey, setContentKey] = useState('loading')
  const [shareText, setShareText] = useState<string | undefined>()
  const [notice, setNotice] = useState<RecapNotice | null>(null)
  const weights = useShareWeights(useFollowedWeights())
  const onReady = useCallback((key: string, text: string | undefined, next: RecapNotice) => {
    setContentKey(prev => (prev === key ? prev : key))
    setShareText(prev => (prev === text ? prev : text))
    setNotice(prev => (prev && prev.headline === next.headline && prev.detail === next.detail ? prev : next))
  }, [])

  return (
    <ShareCardButton
      title="Fantasy Daily Recap"
      contentKey={contentKey}
      pending={contentKey === 'loading'}
      shareText={shareText}
      weights={weights}
      sheet={sheet}
      variant="neutral"
      notice={notice && (
        <>
          <p className="font-semibold">{notice.headline}</p>
          {notice.detail && <p className="mt-0.5 text-xs text-warning-strong">{notice.detail}</p>}
        </>
      )}
      renderCard={options => (
        <DailyRecapLoader {...options} seasonStart={seasonStart} weights={weights.weights} onReady={onReady} />
      )}
    />
  )
}
