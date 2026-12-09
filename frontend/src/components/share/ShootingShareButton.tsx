// "Share shooting" on the player page's Shooting tab: the tab as it stands (time
// frame and Baseline choice included) as a poster. The data is already on the
// page; only the poster's fonts load when the menu opens. A new pick makes the
// image again; while a new time frame loads, nothing can be shared.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useGetNbaPlayerQuery } from '../../store/api/fantasyApi'
import type { ShootingBreakdownResponse } from '../../types/api'
import { ShareCardButton, type ShareCardOptions } from './ShareCardButton'
import { ShootingShareCard, ShootingShareLoadingCard } from './ShootingShareCard'
import { buildShootingShare, shootingShareKey, shootingShareMessage } from './shootingSharePayload'

function ShootingShareLoader({ playerId, data, baselineSeasons, onReady }: ShareCardOptions & {
  playerId: string
  data: ShootingBreakdownResponse
  baselineSeasons: number
  onReady: (key: string, text: string | undefined) => void
}) {
  const bio = useGetNbaPlayerQuery(playerId, { skip: !playerId })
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

  const bioWaiting = bio.data == null && !bio.isError && (bio.isLoading || bio.isFetching)
  const ready = fontsSettled && !bioWaiting
  const bioData = bio.data
  const share = useMemo(() => (ready ? buildShootingShare(playerId, data, baselineSeasons, bioData) : null), [ready, playerId, data, baselineSeasons, bioData])
  const key = share ? shootingShareKey(share, baselineSeasons) : 'loading'
  const text = share ? shootingShareMessage(share, `${window.location.origin}/player/${playerId}?tab=shooting`) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!share) return <ShootingShareLoadingCard fontCss={fontCss ?? undefined} />
  return <ShootingShareCard share={share} fontCss={fontCss ?? undefined} />
}

export function ShootingShareButton({ playerId, data, baselineSeasons, refreshing = false, sheet = false }: {
  playerId: string
  data: ShootingBreakdownResponse
  baselineSeasons: number
  /** the tab is loading a new time frame: hold the image until it lands */
  refreshing?: boolean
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
      title={`${data.player_name} Shooting`}
      label="Share shooting"
      contentKey={contentKey}
      pending={contentKey === 'loading' || refreshing}
      shareText={shareText}
      sheet={sheet}
      variant="neutral"
      renderCard={(options: ShareCardOptions) => (
        <ShootingShareLoader {...options} playerId={playerId} data={data} baselineSeasons={baselineSeasons} onReady={onReady} />
      )}
    />
  )
}
