import { useId, useState } from 'react'
import { Chip, ChipRow, SearchMenu } from '../../ui'
import { filterNbaTeams, NBA_TEAMS, toggleNbaTeam } from './nbaTeams'

interface Props {
  selected: string[]
  onChange: (next: string[]) => void
  /**
   * menu: a button that opens the search, for the desktop filter row.
   * inline: the search and the list sit in the phone filters sheet.
   */
  variant?: 'menu' | 'inline'
}

function teamName(abbr: string): string {
  return NBA_TEAMS.find((team) => team.abbr === abbr)?.name ?? abbr
}

function summary(selected: string[]): string {
  if (selected.length === 0) return 'All teams'
  if (selected.length === 1) return `${selected[0]} · ${teamName(selected[0])}`
  if (selected.length === 2) return selected.join(', ')
  return `${selected.length} teams`
}

function TeamLabel({ abbr, name }: { abbr: string; name: string }) {
  return (
    <>
      <span className="w-9 shrink-0 font-semibold tabular-nums">{abbr}</span>
      <span className="min-w-0 truncate">{name}</span>
    </>
  )
}

/** Search the 30 NBA teams by name or abbreviation, then keep only the ones you pick. */
export function NbaTeamFilter({ selected, onChange, variant = 'menu' }: Props) {
  const [query, setQuery] = useState('')
  const listId = useId()
  const toggle = (abbr: string) => onChange(toggleNbaTeam(selected, abbr))

  if (variant === 'menu') {
    return (
      <SearchMenu
        name="NBA teams"
        summary={summary(selected)}
        onClear={selected.length > 0 ? () => onChange([]) : undefined}
        placeholder="Lakers, BOS, sixers…"
        options={text => filterNbaTeams(text).map(team => ({ key: team.abbr, label: <TeamLabel {...team} />, selected: selected.includes(team.abbr) }))}
        onPick={option => toggle(option.key)}
        multiple
        empty="No teams match"
      />
    )
  }

  const teams = filterNbaTeams(query)
  return (
    <div className="flex flex-col gap-2">
      {selected.length > 0 && (
        <ChipRow label="Selected NBA teams" wrap>
          {selected.map((abbr) => (
            <Chip key={abbr} removable aria-label={`Remove ${abbr}`} onClick={() => toggle(abbr)}>
              {abbr}
            </Chip>
          ))}
        </ChipRow>
      )}
      <label className="mr-search">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Lakers, BOS, sixers…"
          aria-label="Search NBA teams"
          aria-controls={listId}
        />
      </label>
      {query.trim() && (
        <div id={listId} role="listbox" aria-label="NBA teams" aria-multiselectable="true" className="mr-pr-teams">
          {teams.length === 0 && <p className="px-3 py-2 text-sm text-faint">No teams match</p>}
          {teams.map((team) => (
            <button key={team.abbr} type="button" role="option" aria-selected={selected.includes(team.abbr)} onClick={() => toggle(team.abbr)} className="mr-opt">
              <TeamLabel {...team} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
