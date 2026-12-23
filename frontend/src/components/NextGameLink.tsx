import { Link } from 'react-router'
import { useNextGame } from '../hooks/useNextGame'
import { nextGameText } from '../utils/nextGame'
import { boxScoreHref } from '../utils/teamSchedule'

interface Props {
  proTeam: string | null | undefined
  /** Full-width row (phone) instead of a pill sized to its text. */
  row?: boolean
  /** Takes over navigation, for links that also have to close what they sit in. */
  onGo?: (path: string) => void
}

/** A player's next game, opening its box score. Nothing when his team has none. */
export function NextGameLink({ proTeam, row = false, onGo }: Props) {
  const game = useNextGame(proTeam)
  if (!game) return null
  const { when, time } = nextGameText(game)
  const text = [when, time].filter(Boolean).join(' · ')
  const href = boxScoreHref(game)
  return (
    <Link
      to={href}
      aria-label={`Next game: ${text}. Open box score`}
      onClick={onGo && (e => {
        e.preventDefault()
        onGo(href)
      })}
      className={`flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg text-sm font-semibold text-blue-700 no-underline bg-blue-50 hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300 dark:hover:bg-blue-900 ${
        row ? 'flex min-h-[44px] w-full content-center justify-between px-3.5 py-2.5' : 'inline-flex border border-blue-200 px-3 py-1.5 dark:border-blue-800'
      }`}
    >
      <span className="text-blue-900 dark:text-blue-100">Next game</span>
      <span>{text} <span aria-hidden="true" className="text-base leading-none">›</span></span>
    </Link>
  )
}
