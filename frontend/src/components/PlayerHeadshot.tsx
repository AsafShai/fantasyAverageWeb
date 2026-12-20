import { useState } from 'react'
import { playerHeadshotUrl } from '../utils/nbaImages'

function TeamBadge({ src, size }: { src: string; size: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="eager"
      decoding="async"
      className="absolute bottom-0 right-0 rounded-full bg-white object-contain p-px ring-1 ring-white dark:bg-gray-900 dark:ring-gray-900"
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  )
}

/** ESPN headshot with optional initials when the photo is missing.
 * The default is round; `frameless` shows the full image without a background.
 * `teamLogo` sits on the bottom-right corner of the photo. */
export function PlayerHeadshot({ playerId, size = 28, loading = 'lazy', teamLogo, className = '', fallback, frameless = false }: {
  playerId?: number | string | null
  size?: number
  loading?: 'lazy' | 'eager'
  teamLogo?: string | null
  className?: string
  fallback?: string
  frameless?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const src = playerId != null && playerId !== '' && !failed ? playerHeadshotUrl(playerId) : null
  const badge = teamLogo ? Math.max(14, Math.round(size * 0.44)) : 0
  return (
    <span className={`relative inline-flex shrink-0 align-middle ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <span className={`inline-flex h-full w-full ${frameless ? '' : 'overflow-hidden rounded-full border border-gray-200 bg-gray-100 dark:border-gray-600 dark:bg-gray-700'}`}>
        {src ? (
          <img
            src={src}
            alt=""
            width={size}
            height={size}
            loading={loading}
            decoding="async"
            className={`h-full w-full ${frameless ? 'object-contain' : 'object-cover object-top'}`}
            onError={() => setFailed(true)}
          />
        ) : fallback && <span className="m-auto text-[10px] font-semibold text-slate-500 dark:text-slate-200">{fallback}</span>}
      </span>
      {teamLogo && <TeamBadge src={teamLogo} size={badge} />}
    </span>
  )
}
