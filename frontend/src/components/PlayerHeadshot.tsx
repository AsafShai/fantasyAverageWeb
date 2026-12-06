import { useState } from 'react'
import { playerHeadshotUrl } from '../utils/nbaImages'

/** Round ESPN headshot for a roster row. A gray circle stands in when the photo is missing. */
export function PlayerHeadshot({ playerId, size = 28 }: { playerId?: number | string | null; size?: number }) {
  const [failed, setFailed] = useState(false)
  const src = playerId != null && playerId !== '' && !failed ? playerHeadshotUrl(playerId) : null
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 overflow-hidden rounded-full border border-gray-200 bg-gray-100 align-middle dark:border-gray-600 dark:bg-gray-700"
      style={{ width: size, height: size }}
    >
      {src && (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}
