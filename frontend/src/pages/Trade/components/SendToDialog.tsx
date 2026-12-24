import { createPortal } from 'react-dom'
import type { Team } from '../../../types/api'
import { BottomSheet, Dialog } from '../../../ui'
import { useMobileRedesign } from '../../../mobile/flag'

/** Pick which other team a player is sent to. Phone uses a sheet; desktop a small dialog. */
export function SendToDialog({ playerName, teams, currentTeamId, onChoose, onCancel }: {
  playerName: string
  teams: Team[]
  /** Where the player goes now, when moving one already in the deal. */
  currentTeamId?: number | null
  onChoose: (teamId: number) => void
  onCancel: () => void
}) {
  const mobile = useMobileRedesign()
  const rows = (
    <ul className={mobile ? 'divide-y divide-line-soft' : 'mt-2 space-y-1'}>
      {teams.map(team => (
        <li key={team.team_id}>
          <button
            type="button"
            onClick={() => onChoose(team.team_id)}
            aria-current={team.team_id === currentTeamId ? 'true' : undefined}
            className={mobile
              ? 'flex w-full items-center justify-between gap-2 px-1 py-3 text-left text-base font-medium text-ink'
              : 'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-ink hover:bg-sunken'}
          >
            <span>{team.team_name}</span>
            {team.team_id === currentTeamId && <span className="text-xs font-semibold text-link">Current ✓</span>}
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
    <Dialog label={`Send ${playerName} to`} size="sm" onClose={onCancel} className="p-4">
      <p className="text-sm font-semibold text-ink">Send {playerName} to</p>
      {rows}
      <button type="button" onClick={onCancel} className="mt-3 text-sm text-muted hover:text-ink-2">
        Cancel
      </button>
    </Dialog>,
    document.body,
  )
}
