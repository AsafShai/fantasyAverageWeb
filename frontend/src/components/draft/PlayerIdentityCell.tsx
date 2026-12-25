import { memo } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import PositionPills from './PositionPills'
import { toListHeadshotUrl } from '../../utils/adp'

function PlayerIdentityCell({
  name,
  playerId,
  photoUrl,
  teamAbbr,
  positions,
  wrapName = false,
  rowSelectOnMobile = false,
  splitMetaOnMobile = false,
  link = true,
  photoSize = 'list',
}: {
  name: string
  playerId?: number | string | null
  photoUrl?: string | null
  teamAbbr?: string | null
  positions: string[]
  wrapName?: boolean
  rowSelectOnMobile?: boolean
  splitMetaOnMobile?: boolean
  /** When false, the name is plain text (e.g. mock draft, where leaving the page would lose the session). */
  link?: boolean
  photoSize?: 'list' | 'full'
}) {
  const src = photoSize === 'full' ? photoUrl || null : toListHeadshotUrl(photoUrl)
  return (
    <div className="flex items-center gap-2 min-w-0 w-full">
      <div aria-hidden="true" className="shrink-0 w-8 h-8 rounded-full overflow-hidden bg-track border border-line">
        {src ? (
          <>
            <img
              src={src}
              alt=""
              width={32}
              height={32}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-top"
              onError={(e) => {
                e.currentTarget.style.display = 'none'
                const fallback = e.currentTarget.nextElementSibling
                if (fallback instanceof HTMLElement) fallback.hidden = false
              }}
            />
            <div hidden className="w-full h-full flex items-center justify-center text-sm">
              🏀
            </div>
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-sm">🏀</div>
        )}
      </div>
      <div
        className={
          splitMetaOnMobile
            ? 'min-w-0 flex-1 flex items-center justify-between gap-2 lg:block'
            : 'min-w-0'
        }
      >
        <div className={wrapName ? 'whitespace-normal break-words leading-tight' : 'truncate'}>
          {link ? (
            <PlayerNameLink
              name={name}
              playerId={playerId}
              className={
                rowSelectOnMobile
                  ? 'text-link-strong hover:underline font-medium pointer-events-none lg:pointer-events-auto'
                  : undefined
              }
            />
          ) : (
            <span className="font-medium text-ink-2">{name}</span>
          )}
        </div>
        <div
          className={`flex items-center gap-1.5 ${
            splitMetaOnMobile ? 'shrink-0 justify-end lg:justify-start lg:mt-0.5' : 'mt-0.5'
          }`}
        >
          {teamAbbr ? (
            <span className="text-2xs font-semibold text-muted">{teamAbbr}</span>
          ) : null}
          <PositionPills positions={positions} />
        </div>
      </div>
    </div>
  )
}

export default memo(PlayerIdentityCell)
