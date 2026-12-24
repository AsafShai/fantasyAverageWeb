// "Share shooting" on the player page's Shooting tab: the tab as it stands (time
// frame and Baseline choice included) as a poster. The data is already on the
// page; only the poster's fonts load when the menu opens. A new pick makes the
// image again; while a new time frame loads, nothing can be shared.
import { useEffect, useMemo } from 'react'
import { useGetNbaPlayerQuery } from '../../store/api/fantasyApi'
import type { ShootingBreakdownResponse } from '../../types/api'
import { ShareCardButton, type ShareCardOptions } from './ShareCardButton'
import { useRecapFonts } from './useRecapFonts'
import { isWaiting, LOADING_KEY, useShareContent, type OnShareReady } from './useShareContent'
import { ShootingShareCard, ShootingShareLoadingCard } from './ShootingShareCard'
import { buildShootingShare, shootingShareKey, shootingShareMessage } from './shootingSharePayload'

function ShootingShareLoader({ playerId, data, baselineSeasons, onReady }: ShareCardOptions & {
  playerId: string
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onReady: OnShareReady
}) {
  const bio = useGetNbaPlayerQuery(playerId, { skip: !playerId })
  const { fontCss, settled: fontsSettled } = useRecapFonts()

  const ready = fontsSettled && !isWaiting(bio)
  const bioData = bio.data
  const share = useMemo(() => (ready ? buildShootingShare(playerId, data, baselineSeasons, bioData) : null), [ready, playerId, data, baselineSeasons, bioData])
  const key = share ? shootingShareKey(share, baselineSeasons) : LOADING_KEY
  const text = share ? shootingShareMessage(share, `${window.location.origin}/player/${playerId}?tab=shooting`) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!share) return <ShootingShareLoadingCard fontCss={fontCss} />
  return <ShootingShareCard share={share} fontCss={fontCss} />
}

export function ShootingShareButton({ playerId, data, baselineSeasons, refreshing = false, sheet = false }: {
  playerId: string
  data: ShootingBreakdownResponse
  baselineSeasons: number
  /** the tab is loading a new time frame: hold the image until it lands */
  refreshing?: boolean
  sheet?: boolean
}) {
  const { onReady, share } = useShareContent()

  return (
    <ShareCardButton
      title={`${data.player_name} Shooting`}
      label="Share shooting"
      {...share}
      pending={share.pending || refreshing}
      sheet={sheet}
      variant="neutral"
      renderCard={(options: ShareCardOptions) => (
        <ShootingShareLoader {...options} playerId={playerId} data={data} baselineSeasons={baselineSeasons} onReady={onReady} />
      )}
    />
  )
}
