import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { useMobileRedesign } from '../mobile/flag'
import { openSheetState, searchWithPlayer } from '../mobile/player/playerParam'

interface PlayerNameLinkProps {
  name: string
  playerId?: number | string | null
  className?: string
  children?: ReactNode
}

/**
 * Links to /player/:id when an ESPN athlete id is available; plain text otherwise.
 * On a phone with the mobile redesign on, the name opens the player sheet over
 * the current page instead (`?player=:id`, closed by browser back).
 */
const PlayerNameLink = ({ name, playerId, className, children }: PlayerNameLinkProps) => {
  const location = useLocation()
  const mobile = useMobileRedesign()
  const id = playerId != null && String(playerId).trim() !== '' ? String(playerId) : null
  const label = children ?? name
  if (!id) {
    return <span className={className}>{label}</span>
  }
  const cls = className ?? 'text-blue-700 dark:text-blue-300 hover:underline font-medium'
  if (mobile) {
    return (
      <Link
        to={{ pathname: location.pathname, search: searchWithPlayer(location.search, id), hash: location.hash }}
        state={openSheetState(location.state)}
        className={cls}
      >
        {label}
      </Link>
    )
  }
  return (
    <Link
      to={`/player/${id}`}
      state={{ from: `${location.pathname}${location.search}` }}
      className={cls}
    >
      {label}
    </Link>
  )
}

export default PlayerNameLink
