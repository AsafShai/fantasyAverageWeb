import { useEffect, useMemo } from 'react'
import {
  useGetAllPlayersQuery,
  useGetDraftReportQuery,
  useGetLeagueActivityQuery,
  useGetRankingsOverTimeQuery,
  useGetTeamDetailQuery,
} from '../../store/api/fantasyApi'
import { ShareCardButton, type ShareCardOptions } from './ShareCardButton'
import { useRecapFonts } from './useRecapFonts'
import { isWaiting, LOADING_KEY, useShareContent, type OnShareReady } from './useShareContent'
import { TeamDossierLoadingCard, TeamDossierShareCard } from './TeamDossierShareCard'
import { buildTeamDossier, teamDossierContentKey, teamShareMessage, teamShareUrl } from './teamDossierPayload'

function TeamDossierLoader({ teamId, teamCount, dark, onReady }: ShareCardOptions & {
  teamId: number
  teamCount: number
  onReady: OnShareReady
}) {
  const skip = !teamId
  const season = useGetTeamDetailQuery({ teamId, time_period: 'season' }, { skip })
  const players = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'season' }, { skip })
  const series = useGetRankingsOverTimeQuery({ source: 'rankings_avg' }, { skip })
  const totals = useGetRankingsOverTimeQuery({ source: 'snapshot' }, { skip })
  const activity = useGetLeagueActivityQuery(undefined, { skip })
  const draft = useGetDraftReportQuery(undefined, { skip })

  const { fontCss, settled: fontsSettled } = useRecapFonts()

  const coreWaiting = !fontsSettled || isWaiting(season)
  const extraWaiting = (!players.isError && isWaiting(players))
    || (!series.isError && isWaiting(series))
    || (!totals.isError && isWaiting(totals))
    || (!activity.isError && isWaiting(activity))
    || (!draft.isError && isWaiting(draft))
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

  const key = dossier ? teamDossierContentKey(dossier) : LOADING_KEY
  const text = dossier ? teamShareMessage(dossier, teamShareUrl(teamId)) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!dossier) return <TeamDossierLoadingCard dark={dark} fontCss={fontCss} />
  return <TeamDossierShareCard dark={dark} dossier={dossier} fontCss={fontCss} />
}

/** Share button for a team page. Roster ranks and the season charts load when the menu opens. */
export function TeamShareButton({ teamId, teamName, teamCount, sheet = false }: {
  teamId: number
  teamName: string
  teamCount: number
  sheet?: boolean
}) {
  const { onReady, share } = useShareContent()

  return (
    <ShareCardButton
      title={`${teamName} Report`}
      {...share}
      sheet={sheet}
      variant="neutral"
      renderCard={(options: ShareCardOptions) => (
        <TeamDossierLoader {...options} teamId={teamId} teamCount={teamCount} onReady={onReady} />
      )}
    />
  )
}
