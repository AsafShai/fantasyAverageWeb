import { createPortal } from 'react-dom'
import type { Team } from '../../../types/api'
import { BottomSheet } from '../../../mobile/ui/BottomSheet'
import { useMobileRedesign } from '../../../mobile/flag'

/** Pick which other team a player is sent to. Phone uses a sheet; desktop a small dialog. */
export function SendToDialog({ playerName, teams, onChoose, onCancel }: {
  playerName: string
  teams: Team[]
  onChoose: (teamId: number) => void
  onCancel: () => void
}) {
  const mobile = useMobileRedesign()
  const rows = (
    <ul className={mobile ? 'divide-y divide-gray-100 dark:divide-gray-700' : 'mt-2 space-y-1'}>
      {teams.map(team => (
        <li key={team.team_id}>
          <button
            type="button"
            onClick={() => onChoose(team.team_id)}
            className={mobile
              ? 'w-full px-1 py-3 text-left text-base font-medium text-gray-900 dark:text-gray-100'
              : 'w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-gray-900 hover:bg-gray-50 dark:text-gray-100 dark:hover:bg-gray-700'}
          >
            {team.team_name}
          </button>
        </li>
      ))}
    </ul>
  )
  if (mobile) {
    return (
      <BottomSheet open onClose={onCancel} title={`Send ${playerName} to`}>
        {rows}
      </BottomSheet>
    )
  }
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onCancel}>
      <div
        role="dialog"
        aria-label={`Send ${playerName} to`}
        className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-gray-800"
        onMouseDown={event => event.stopPropagation()}
      >
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Send {playerName} to</p>
        {rows}
        <button type="button" onClick={onCancel} className="mt-3 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  )
}
