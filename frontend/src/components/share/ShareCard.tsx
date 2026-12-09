import type { ReactNode } from 'react'
import './ShareCard.css'

export interface ShareCardTheme {
  dark: boolean
}

interface ShareCardProps extends ShareCardTheme {
  /** Top-right label in the brand row, e.g. "8-cat roto". */
  kicker: string
  title: string
  subtitle: string
  /** Live standings: replaces the kicker with a LIVE / FINAL stamp. */
  stamp?: { label: string; tone: 'live' | 'final' }
  footer?: ReactNode
  /** Wider card for tables with many columns (e.g. 8 categories + Tot + GP). */
  wide?: boolean
  /** Wider still, for tables that carry a change next to each number. */
  extraWide?: boolean
  /** Round headshot shown beside the title. */
  photo?: string | null
  /** Short label on the right of the title, e.g. a fantasy team or "FA". */
  badge?: string | null
  className?: string
  children: ReactNode
}

/** Frame every share card uses: branded header, body, optional footer. */
export const ShareCard = ({ dark, kicker, title, subtitle, stamp, footer, wide = false, extraWide = false, photo, badge, className = '', children }: ShareCardProps) => {
  const heading = (
    <>
      <div className="share-card__nameline">
        <div className="share-card__title">{title}</div>
        {badge && <span className="share-card__badge">{badge}</span>}
      </div>
      <div className="share-card__subtitle">{subtitle}</div>
    </>
  )
  return (
  <div className={`share-card${wide ? ' share-card--wide' : ''}${extraWide ? ' share-card--xwide' : ''}${dark ? ' share-card--dark' : ''}${className ? ` ${className}` : ''}`}>
    <div className="share-card__head">
      <div className="share-card__brand">
        <span>🏀 Fantasy League</span>
        {stamp
          ? <span className={`share-card__stamp share-card__stamp--${stamp.tone}`}>{stamp.label}</span>
          : <span>{kicker}</span>}
      </div>
      {photo ? (
        <div className="share-card__who">
          <img className="share-card__avatar" src={photo} alt="" />
          <div className="share-card__id">{heading}</div>
        </div>
      ) : heading}
    </div>
    {children}
    {footer && <div className="share-card__foot">{footer}</div>}
  </div>
  )
}
