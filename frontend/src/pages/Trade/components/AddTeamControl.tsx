import { useEffect, useRef, useState } from 'react'
import type { Team } from '../../../types/api'
import { SelectSheet } from '../../../mobile/ui'
import { useMobileRedesign } from '../../../mobile/flag'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../../myTeam/display'
import { useMyTeam } from '../../../context/MyTeamContext'

/** Compact “+ Add team” control. Picking a team adds another side to the deal. */
export function AddTeamControl({ teams, onAdd }: { teams: Team[]; onAdd: (team: Team) => void }) {
  const mobile = useMobileRedesign()
  const { myTeamId, isMyTeam } = useMyTeam()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const ordered = leadWithMyTeam(teams, myTeamId)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (teams.length === 0) return null

  if (mobile) {
    return (
      <SelectSheet
        id="trade-add-team"
        label="Add a team"
        options={ordered.map(team => ({ value: String(team.team_id), label: fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id)) }))}
        value=""
        display="+ Add team"
        onChange={(value) => {
          const team = ordered.find(item => String(item.team_id) === value)
          if (team) onAdd(team)
        }}
      />
    )
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen(current => !current)}
      >
        + Add team
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Add a team"
          className="absolute right-0 z-40 mt-1 max-h-64 w-64 overflow-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800"
        >
          {ordered.map(team => (
            <li key={team.team_id}>
              <button
                type="button"
                role="option"
                className="block w-full px-3 py-1.5 text-left text-sm text-gray-800 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700"
                onClick={() => {
                  onAdd(team)
                  setOpen(false)
                }}
              >
                {fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
