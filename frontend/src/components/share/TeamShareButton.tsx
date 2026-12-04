import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  useGetAllPlayersQuery,
  useGetDraftReportQuery,
  useGetLeagueActivityQuery,
  useGetRankingsOverTimeQuery,
  useGetTeamDetailQuery,
} from '../../store/api/fantasyApi'
import { ShareCardButton, type ShareCardOptions } from './ShareCardButton'
import { TeamDossierLoadingCard, TeamDossierShareCard } from './TeamDossierShareCard'
import { buildTeamDossier, teamDossierContentKey, teamShareMessage, teamShareUrl } from './teamDossierPayload'

interface QueryState {
  data?: unknown
  isError: boolean
  isLoading: boolean
  isFetching: boolean
  isUninitialized: boolean
}

function waiting(query: QueryState): boolean {
  return query.data == null && !query.isError && (query.isLoading || query.isFetching || query.isUninitialized)
}

function TeamDossierLoader({ teamId, teamCount, dark, onReady }: ShareCardOptions & {
  teamId: number
  teamCount: number
  onReady: (key: string, text: string | undefined) => void
}) {
  const skip = !teamId
  const season = useGetTeamDetailQuery({ teamId, time_period: 'season' }, { skip })
  const players = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'season' }, { skip })
  const series = useGetRankingsOverTimeQuery({ source: 'rankings_avg' }, { skip })
  const totals = useGetRankingsOverTimeQuery({ source: 'snapshot' }, { skip })
  const activity = useGetLeagueActivityQuery(undefined, { skip })
  const draft = useGetDraftReportQuery(undefined, { skip })

  const [fontCss, setFontCss] = useState<string | null>(null)
  const [fontsSettled, setFontsSettled] = useState(false)
  useEffect(() => {
    let live = true
    import('./recapFonts')
      .then((fonts) => { if (live) setFontCss(fonts.RECAP_FONT_CSS) })
      .catch(() => undefined)
      .finally(() => { if (live) setFontsSettled(true) })
    return () => { live = false }
  }, [])

  const coreWaiting = !fontsSettled || waiting(season)
  const extraWaiting = (!players.isError && waiting(players))
    || (!series.isError && waiting(series))
    || (!totals.isError && waiting(totals))
    || (!activity.isError && waiting(activity))
    || (!draft.isError && waiting(draft))
  const pending = coreWaiting || extraWaiting

  const seasonData = season.data
  const playersData = players.data
  const seriesData = series.data
  const totalsData = totals.data
  const activityData = activity.data
  const draftData = draft.data

  const dossier = useMemo(() => {
    if (pending) return null
    return buildTeamDossier({
      teamId,
      teamCount,
      periods: [{ key: 'season', detail: seasonData ?? null }],
      players: playersData?.players ?? null,
      series: seriesData?.data ?? null,
      totals: totalsData?.data ?? null,
      moves: activityData?.moves ?? null,
      draftPicks: draftData?.picks ?? null,
    })
  }, [pending, teamId, teamCount, seasonData, playersData, seriesData, totalsData, activityData, draftData])

  const key = dossier ? teamDossierContentKey(dossier) : 'loading'
  const text = dossier ? teamShareMessage(dossier, teamShareUrl(teamId)) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!dossier) return <TeamDossierLoadingCard dark={dark} fontCss={fontCss ?? undefined} />
  return <TeamDossierShareCard dark={dark} dossier={dossier} fontCss={fontCss ?? undefined} />
}

/** Share button for a team page. Roster ranks and the season charts load when the menu opens. */
export function TeamShareButton({ teamId, teamName, teamCount, sheet = false }: {
  teamId: number
  teamName: string
  teamCount: number
  sheet?: boolean
}) {
  const [contentKey, setContentKey] = useState('loading')
  const [shareText, setShareText] = useState<string | undefined>()
  const onReady = useCallback((key: string, text: string | undefined) => {
    setContentKey((prev) => (prev === key ? prev : key))
    setShareText((prev) => (prev === text ? prev : text))
  }, [])

  return (
    <ShareCardButton
      title={`${teamName} Report`}
      contentKey={contentKey}
      pending={contentKey === 'loading'}
      shareText={shareText}
      sheet={sheet}
      variant="neutral"
      renderCard={(options: ShareCardOptions) => (
        <TeamDossierLoader {...options} teamId={teamId} teamCount={teamCount} onReady={onReady} />
      )}
    />
  )
}
