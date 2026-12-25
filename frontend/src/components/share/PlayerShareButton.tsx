import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { useShareWeights } from '../../hooks/useShareWeights'
import type { CategoryWeights } from '../../utils/categoryWeights'
import { useEffect, useMemo } from 'react'
import {
  useGetAllPlayersQuery,
  useGetNbaPlayerGamesQuery,
  useGetNbaPlayerQuery,
  useGetNbaPlayerStatsQuery,
} from '../../store/api/fantasyApi'
import { ShareCardButton, type ShareCardOptions } from './ShareCardButton'
import { useRecapFonts } from './useRecapFonts'
import { isWaiting, LOADING_KEY, useShareContent, type OnShareReady } from './useShareContent'
import { PlayerDossierLoadingCard, PlayerDossierShareCard } from './PlayerDossierShareCard'
import { buildPlayerDossier, playerDossierContentKey, DOSSIER_PERIODS, type DossierPeriodKey } from './playerDossierPayload'
import { playerShareMessage, playerShareUrl } from './playerShareMessage'

function PlayerDossierLoader({ playerId, dark, weights, onReady }: ShareCardOptions & {
  playerId: string
  weights: CategoryWeights | undefined
  onReady: OnShareReady
}) {
  const bio = useGetNbaPlayerQuery(playerId, { skip: !playerId })
  const seasonStats = useGetNbaPlayerStatsQuery({ playerId, time_period: 'season' }, { skip: !playerId })
  const last7Stats = useGetNbaPlayerStatsQuery({ playerId, time_period: 'last_7' }, { skip: !playerId })
  const last15Stats = useGetNbaPlayerStatsQuery({ playerId, time_period: 'last_15' }, { skip: !playerId })
  const last30Stats = useGetNbaPlayerStatsQuery({ playerId, time_period: 'last_30' }, { skip: !playerId })
  const seasonPlayers = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'season' }, { skip: !playerId })
  const last7Players = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'last_7' }, { skip: !playerId })
  const last15Players = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'last_15' }, { skip: !playerId })
  const last30Players = useGetAllPlayersQuery({ page: 1, limit: 1200, time_period: 'last_30' }, { skip: !playerId })
  const games = useGetNbaPlayerGamesQuery(playerId, { skip: !playerId })

  const { fontCss, settled: fontsSettled } = useRecapFonts()

  const statsByPeriod: Record<DossierPeriodKey, typeof seasonStats> = {
    season: seasonStats,
    last_7: last7Stats,
    last_15: last15Stats,
    last_30: last30Stats,
  }
  const playersByPeriod: Record<DossierPeriodKey, typeof seasonPlayers> = {
    season: seasonPlayers,
    last_7: last7Players,
    last_15: last15Players,
    last_30: last30Players,
  }

  const coreWaiting = !fontsSettled
    || isWaiting(bio)
    || DOSSIER_PERIODS.some((key) => isWaiting(statsByPeriod[key]) || isWaiting(playersByPeriod[key]))
  const extraWaiting = !games.isError && isWaiting(games)
  const pending = coreWaiting || extraWaiting

  const seasonStatsData = seasonStats.data
  const last7StatsData = last7Stats.data
  const last15StatsData = last15Stats.data
  const last30StatsData = last30Stats.data
  const seasonPlayersData = seasonPlayers.data
  const last7PlayersData = last7Players.data
  const last15PlayersData = last15Players.data
  const last30PlayersData = last30Players.data
  const gamesData = games.data
  const bioData = bio.data

  const dossier = useMemo(() => {
    if (pending) return null
    const id = Number(playerId)
    const statsData = { season: seasonStatsData, last_7: last7StatsData, last_15: last15StatsData, last_30: last30StatsData }
    const playerData = { season: seasonPlayersData, last_7: last7PlayersData, last_15: last15PlayersData, last_30: last30PlayersData }
    return buildPlayerDossier({
      playerId,
      bio: bioData ?? null,
      fantasy: seasonPlayersData?.players.find((player) => player.player_id === id) ?? null,
      periods: DOSSIER_PERIODS.map((key) => ({
        key,
        stats: statsData[key] ?? null,
        players: playerData[key]?.players ?? null,
        categories: key === 'season' ? seasonPlayersData?.categories ?? null : null,
        reverseCategories: key === 'season' ? seasonPlayersData?.reverse_categories ?? null : null,
      })),
      games: gamesData?.games ?? null,
      weights,
    })
  }, [pending, playerId, weights, bioData, seasonStatsData, last7StatsData, last15StatsData, last30StatsData, seasonPlayersData, last7PlayersData, last15PlayersData, last30PlayersData, gamesData])

  const key = dossier ? playerDossierContentKey(dossier) : LOADING_KEY
  const text = dossier ? playerShareMessage(dossier, playerShareUrl(playerId)) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!dossier) return <PlayerDossierLoadingCard dark={dark} fontCss={fontCss} />
  return <PlayerDossierShareCard dark={dark} dossier={dossier} fontCss={fontCss} />
}

/** Share button for a player profile. Requests start when the menu opens. */
export function PlayerShareButton({ playerId, playerName, sheet = false }: {
  playerId: string
  playerName: string
  sheet?: boolean
}) {
  const { onReady, share } = useShareContent()
  const weights = useShareWeights(useFollowedWeights())

  return (
    <ShareCardButton
      title={`${playerName} Report`}
      {...share}
      weights={weights}
      sheet={sheet}
      variant="neutral"
      renderCard={(options: ShareCardOptions) => (
        <PlayerDossierLoader {...options} playerId={playerId} weights={weights.weights} onReady={onReady} />
      )}
    />
  )
}
