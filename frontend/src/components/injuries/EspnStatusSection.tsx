import type { InjuryBadgeInfo } from '../../types/injury'
import InjuryBadge from '../InjuryBadge'
import PlayerNameLink from '../PlayerNameLink'
import { sortEspnBadges } from '../../utils/injuryBadges'
import type { InjuryPlayerIdLookup } from './injuryVisualHooks'
import { InjuryPlayerPhoto } from './injuryVisuals'

/** Players today's NBA report does not cover (no game, or team's report not in
 *  yet), with ESPN's status: kept apart from the report table so the two
 *  sources are never mixed. */
export default function EspnStatusSection({ badges, playerIdFor }: {
  badges: InjuryBadgeInfo[]
  playerIdFor: InjuryPlayerIdLookup
}) {
  if (badges.length === 0) return null
  return (
    <details open className="mt-4 rounded-lg border border-dashed border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800" data-testid="espn-status-section">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-800 dark:text-gray-100">
        Not on today's NBA report · ESPN status ({badges.length})
        <span className="mt-0.5 block text-xs font-normal text-gray-500 dark:text-gray-400">
          Their team has no game today or hasn't submitted its report yet, so these come from ESPN.
        </span>
      </summary>
      <ul className="max-h-96 overflow-y-auto divide-y divide-gray-100 border-t border-gray-200 dark:divide-gray-700 dark:border-gray-700" data-testid="espn-status-list">
        {sortEspnBadges(badges).map(b => (
          <li key={`${b.team}|${b.player}`} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2.5">
              <InjuryPlayerPhoto name={b.player} playerId={playerIdFor(b.player, b.team)} />
              <span className="min-w-0">
                <PlayerNameLink name={b.player} />{' '}
                <span className="text-gray-400 dark:text-gray-500">{b.team_name || b.team || 'FA'}</span>
              </span>
            </span>
            <InjuryBadge info={b} />
          </li>
        ))}
      </ul>
    </details>
  )
}
