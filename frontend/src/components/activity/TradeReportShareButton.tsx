import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Trade } from '../../types/activity'
import type { TradeOverrides } from '../../utils/leagueActivity'
import { ShareCardButton, type ShareCardOptions } from '../share/ShareCardButton'
import { TradeReportLoadingCard, TradeReportShareCard } from '../share/TradeReportShareCard'
import { buildTradeReport, tradeReportContentKey, tradeReportMessage, tradeReportUrl } from '../share/tradeReportPayload'
import { useRecapFonts } from '../share/useRecapFonts'
import { LOADING_KEY, useShareContent, type OnShareReady } from '../share/useShareContent'
import { teamAbbrev, type TeamLookup } from './teams'

interface TradeReportShareButtonProps {
  trade: Trade
  /** Every trade of the league, to date the one a player left in. */
  trades: Trade[]
  teams: TeamLookup
  categories: string[]
  seasonOver: boolean
  /** The viewer's Count choices: the poster shows the trade as they see it. */
  overrides: TradeOverrides
}

/** The poster itself. Mounted when the menu opens, so the typefaces load then. */
function TradeReportPoster({ dark, onReady, noPhoto, onPhotoError, ...input }: ShareCardOptions & TradeReportShareButtonProps & {
  onReady: OnShareReady
  noPhoto: ReadonlySet<number>
  onPhotoError: (playerId: number) => void
}) {
  const { trade, trades, teams, categories, seasonOver, overrides } = input
  const { fontCss, settled } = useRecapFonts()
  const report = useMemo(
    () => buildTradeReport({ trade, trades, teams, categories, seasonOver, overrides }),
    [trade, trades, teams, categories, seasonOver, overrides],
  )
  const ready = settled && report !== null
  // A photo that failed is part of the key: the image is made again with his initials.
  const key = ready ? `${tradeReportContentKey(report)}|${[...noPhoto].sort((a, b) => a - b).join(',')}` : LOADING_KEY
  const text = ready ? tradeReportMessage(report, tradeReportUrl(report.tradeId)) : undefined
  useEffect(() => { onReady(key, text) }, [key, text, onReady])

  if (!report) return <TradeReportLoadingCard dark={dark} fontCss={fontCss} />
  return <TradeReportShareCard dark={dark} report={report} fontCss={fontCss} noPhoto={noPhoto} onPhotoError={onPhotoError} />
}

/** Shares one completed trade as a poster: who each side received, how he did
 * there and what became of him. Trades between two teams only. */
export function TradeReportShareButton(props: TradeReportShareButtonProps) {
  const { onReady, share } = useShareContent()
  // Kept here, not in the poster: the poster is mounted anew each time the menu
  // opens, and a photo that failed once should not break the first image again.
  const [noPhoto, setNoPhoto] = useState<ReadonlySet<number>>(() => new Set())
  const onPhotoError = useCallback((playerId: number) => {
    setNoPhoto(prev => (prev.has(playerId) ? prev : new Set(prev).add(playerId)))
  }, [])
  const { trade, teams } = props
  if (trade.sides.length !== 2) return null
  const [a, b] = trade.sides.map(side => teamAbbrev(teams, side.team_id))

  return (
    <ShareCardButton
      title={`Trade Report ${a} ${b}`}
      {...share}
      variant="neutral"
      copyLinkUrl={tradeReportUrl(trade.id)}
      renderCard={(options: ShareCardOptions) => <TradeReportPoster {...options} {...props} onReady={onReady} noPhoto={noPhoto} onPhotoError={onPhotoError} />}
    />
  )
}
