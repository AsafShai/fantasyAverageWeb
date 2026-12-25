import { useRef, useState } from 'react'
import type { Team } from '../../../types/api'
import { arrowKeys, SelectSheet, Button, MenuItem, useClickAway, useOpenFocus } from '../../../ui'
import { useMobileRedesign } from '../../../mobile/flag'
import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../../myTeam/display'
import { useMyTeam } from '../../../context/MyTeamContext'

const LIST_KEYS = arrowKeys({ items: '[role="option"]' })

/** Compact “+ Add team” control. Picking a team adds another side to the deal. */
export function AddTeamControl({ teams, onAdd }: { teams: Team[]; onAdd: (team: Team) => void }) {
  const mobile = useMobileRedesign()
  const { myTeamId, isMyTeam } = useMyTeam()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const ordered = leadWithMyTeam(teams, myTeamId)

  useClickAway(root, () => setOpen(false), { open })
  useOpenFocus(list, open)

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
      <Button
        className="text-ink-2 rounded-lg inline-flex items-center bg-surface font-medium shadow-sm"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen(current => !current)}
      >
        + Add team
      </Button>
      {open && (
        <ul
          ref={list}
          onKeyDown={LIST_KEYS}
          role="listbox"
          aria-label="Add a team"
          className="absolute right-0 z-40 mt-1 max-h-64 w-64 overflow-auto rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {ordered.map(team => (
            <li key={team.team_id} role="presentation">
              <MenuItem
                role="option"
                aria-selected={false}
                className="hover:bg-sunken-2 block"
                onClick={() => {
                  onAdd(team)
                  setOpen(false)
                }}
              >
                {fantasyTeamOptionLabel(team.team_name, isMyTeam(team.team_id))}
              </MenuItem>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
