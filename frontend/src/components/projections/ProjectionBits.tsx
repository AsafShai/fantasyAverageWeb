import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { NbaTeamLogo } from '../NbaTeamSelect'
import { NBA_TEAMS } from '../playerRankings/nbaTeams'
import { Button, ClearableSelectButton, MenuItem, SearchMenu, SwitchTrack, TextInput, arrowKeys, clearOnEscape, useClickAway, useOpenFocus } from '../../ui'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { PlayerZBreakdownButton } from '../boxScores/ZScoreBreakdown'
import type { ScoreExplanation } from '../../utils/playerRankings'
import type { CategoryWeights } from '../../utils/categoryWeights'
import { matchupLabel, projectionZHeat, PROJECTION_STATUS, PROJECTION_Z_TITLE, signedProjectionZ, toggleTeam } from '../../utils/projectionDisplay'

const TEAM_LIST_KEYS = arrowKeys({ items: '[role="option"]' })

function nbaTeamName(abbr: string) {
  return NBA_TEAMS.find(team => team.abbr === abbr)?.name ?? abbr
}

function nbaTeamMatches(abbr: string, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const team = NBA_TEAMS.find(entry => entry.abbr === abbr)
  const name = team?.name ?? abbr
  const aliases = team?.aliases ?? ''
  return abbr.toLowerCase().includes(q) || name.toLowerCase().includes(q) || aliases.toLowerCase().includes(q)
}

/** Desktop NBA-team menu: tick as many as you like, none = all. */
export function NbaTeamMenu({ value, options, onChange }: {
  value: string[]
  options: string[]
  onChange: (teams: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  useClickAway(root, () => setOpen(false), { open })
  useOpenFocus(menu, open)
  const searching = query.trim() !== ''
  const teams = options
    .map(abbr => ({ abbr, name: nbaTeamName(abbr) }))
    .filter(team => nbaTeamMatches(team.abbr, query))
    .sort((a, b) => a.name.localeCompare(b.name))
  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    clearOnEscape(event, query, setQuery)
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (!searching || !teams[0]) return
    onChange(toggleTeam(value, teams[0].abbr))
    setQuery('')
  }

  return (
    <div ref={root} className="relative">
      <ClearableSelectButton
        aria-label={`NBA team: ${value.length ? value.map(nbaTeamName).join(', ') : 'all'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        active={value.length > 0}
        onClear={value.length > 0 ? () => onChange([]) : undefined}
        clearLabel="Clear NBA teams"
        clearClassName="text-focus hover:text-accent-hover"
        caret={<span aria-hidden="true" className="text-faint">▾</span>}
        onClick={() => {
          setOpen(current => !current)
          setQuery('')
        }}
        className="min-w-48"
      >
        {value.length === 1 && <NbaTeamLogo abbr={value[0]} size={16} />}
        <span className="min-w-0 flex-1 truncate">
          {value.length === 0 ? 'All NBA Teams' : value.length === 1 ? nbaTeamName(value[0]) : `${value.length} NBA teams`}
        </span>
      </ClearableSelectButton>
      {open && (
        <div
          ref={menu}
          onKeyDown={TEAM_LIST_KEYS}
          className="absolute left-0 top-full z-30 w-64 overflow-hidden rounded-lg border border-line bg-surface shadow-lg"
        >
          <TextInput
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Lakers, BOS, sixers…"
            aria-label="Search NBA team"
            aria-controls={listId}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-none border-0 border-b border-line bg-transparent px-3 py-2 shadow-none"
          />
          <div
            id={listId}
            role="listbox"
            aria-label="NBA team"
            aria-multiselectable="true"
            tabIndex={-1}
            className="max-h-72 overflow-y-auto p-1 focus:outline-none"
          >
            {!searching && (
              <MenuItem role="option" aria-selected={value.length === 0} on={value.length === 0} onClick={() => onChange([])} className="flex items-center gap-2">
                All NBA Teams
              </MenuItem>
            )}
            {teams.length === 0 && <p role="status" className="px-3 py-2 text-sm text-faint">No teams match</p>}
            {teams.map(team => (
              <MenuItem
                key={team.abbr}
                role="option"
                aria-selected={value.includes(team.abbr)}
                on={value.includes(team.abbr)}
                onClick={() => onChange(toggleTeam(value, team.abbr))}
                className="flex items-center gap-2"
              >
                <NbaTeamLogo abbr={team.abbr} size={18} />
                <span className="min-w-0 flex-1 truncate">{team.name}</span>
                <span className="shrink-0 text-xs font-medium text-faint">{team.abbr}</span>
              </MenuItem>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Desktop fantasy-team menu: several teams, free agents included, none = all. */
export function FantasyTeamsMenu({ value, teams, onChange }: {
  value: string[]
  teams: { id: string; name: string; mine: boolean }[]
  onChange: (ids: string[]) => void
}) {
  const choices = [
    { key: '', label: 'All Fantasy Teams' },
    { key: '0', label: 'Free Agents / Waivers' },
    ...teams.map(team => ({ key: team.id, label: fantasyTeamOptionLabel(team.name, team.mine) })),
  ]
  return (
    <SearchMenu
      name="Fantasy teams"
      summary={value.length === 0
        ? 'All Fantasy Teams'
        : value.length === 1
          ? choices.find(choice => choice.key === value[0])?.label ?? '1 fantasy team'
          : `${value.length} fantasy teams`}
      onClear={value.length > 0 ? () => onChange([]) : undefined}
      placeholder="Waivers, team…"
      options={query => choices
        .filter(choice => choice.label.toLowerCase().includes(query.trim().toLowerCase()))
        .map(choice => ({ ...choice, selected: choice.key === '' ? value.length === 0 : value.includes(choice.key) }))}
      onPick={choice => onChange(choice.key === '' ? [] : toggleTeam(value, choice.key))}
      multiple
      empty="No teams match"
      className="min-w-44"
    />
  )
}

export function IntegerSwitch({ on, onChange, compact = false }: {
  on: boolean
  onChange: (next: boolean) => void
  compact?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Integer projections"
      onClick={() => onChange(!on)}
      className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${compact ? 'text-mr-text-2' : 'text-ink-3'}`}
    >
      <span>Integer projections</span>
      <SwitchTrack size="sm" on={on} />
    </button>
  )
}

export function ProjectionStatus({ status, reason }: {
  status: keyof typeof PROJECTION_STATUS
  reason?: string | null
}) {
  const copy = PROJECTION_STATUS[status]
  const tone = status === 'green'
    ? 'bg-chip-green text-on-chip-green'
    : status === 'amber'
      ? 'bg-chip-amber text-on-chip-amber'
      : 'bg-chip-red text-on-chip-red'
  return (
    <span
      role="img"
      aria-label={reason ? `Projection status: ${status}. ${reason}` : `Projection status: ${status}`}
      title={reason || copy.hint}
      className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-3xs font-semibold ${tone}`}
    >
      {copy.label}
    </span>
  )
}

export function ProjectionStatusDot({ status, reason }: {
  status: keyof typeof PROJECTION_STATUS
  reason?: string | null
}) {
  const copy = PROJECTION_STATUS[status]
  const tone = status === 'green' ? 'bg-good-solid' : status === 'amber' ? 'bg-warning-solid' : 'bg-bad-solid'
  return (
    <span
      role="img"
      aria-label={reason ? `Projection status: ${status}. ${reason}` : `Projection status: ${status}`}
      title={reason || copy.hint}
      className={`absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-surface ${tone}`}
    />
  )
}

export function DesktopMinutes({ value, playerName, adjusted, defaultMinutes, onChange, onReset }: {
  value: number
  playerName: string
  adjusted: boolean
  defaultMinutes: number
  onChange: (minutes: number) => void
  onReset: () => void
}) {
  const clamp = (n: number) => Math.min(48, Math.max(0, n))
  return (
    <div className="inline-flex items-center gap-1 whitespace-nowrap">
      <div
        role="group"
        aria-label={`Minutes for ${playerName}`}
        data-adjusted={adjusted || undefined}
        className={`inline-flex h-8 items-center rounded-lg border shadow-sm ${adjusted ? 'border-line-amber-strong bg-chip-amber' : 'border-line bg-surface'}`}
      >
        <Button size="bare" aria-label={`Fewer minutes for ${playerName}`} disabled={value <= 0}
          onClick={() => onChange(clamp(value - 1))}
          className={`h-8 w-7 rounded-l-lg text-sm hover:bg-sunken disabled:opacity-40 ${adjusted ? 'text-on-chip-amber' : 'text-ink-3'}`}>−</Button>
        <span className={`min-w-8 px-0.5 text-center text-sm font-semibold tabular-nums ${adjusted ? 'text-on-chip-amber' : 'text-ink'}`}>{value}</span>
        <Button size="bare" aria-label={`More minutes for ${playerName}`} disabled={value >= 48}
          onClick={() => onChange(clamp(value + 1))}
          className={`h-8 w-7 rounded-r-lg text-sm hover:bg-sunken disabled:opacity-40 ${adjusted ? 'text-on-chip-amber' : 'text-ink-3'}`}>+</Button>
      </div>
      <Button size="bare"
        onClick={onReset}
        aria-label={`Reset ${playerName} to default minutes`}
        title={`Reset to default (${defaultMinutes} min)`}
        className={`rounded-md px-1 py-0.5 text-xs leading-none text-muted hover:text-ink ${adjusted ? '' : 'invisible'}`}
      >
        ↺
      </Button>
    </div>
  )
}

export function ProjectionHeat({ z, label, look = 'desktop', className, children }: {
  z?: number
  label: string
  look?: 'desktop' | 'phone'
  className?: string
  children: ReactNode
}) {
  const heat = projectionZHeat(z)
  const surface = look === 'phone' ? 'var(--mr-sunken)' : 'var(--ui-surface)'
  const tint = look === 'phone'
    ? (heat?.direction === 'above' ? 'var(--mr-up)' : 'var(--mr-down)')
    : (heat?.direction === 'above' ? 'var(--ui-good-solid)' : 'var(--ui-bad-solid)')
  const strength = heat ? 12 + 26 * heat.strength : 0
  const zLabel = z != null && Number.isFinite(z) ? `Z-score ${signedProjectionZ(z)}` : undefined
  return (
    <div
      className={className}
      data-z-heat={heat?.direction}
      title={zLabel ? `${label} · ${zLabel}` : undefined}
      style={heat ? { backgroundColor: `color-mix(in srgb, ${tint} ${strength}%, ${surface})` } as CSSProperties : undefined}
    >
      {children}
      {zLabel && <span className="sr-only"> {zLabel}</span>}
    </div>
  )
}

export function MatchupMark({ team, opponent, home, size = 16 }: {
  team: string
  opponent: string
  home: boolean
  size?: number
}) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs" title={matchupLabel({ pro_team: team, opponent, is_home: home })}>
      <span className="rounded-full bg-sunken px-1.5 py-0.5 text-3xs font-semibold uppercase tracking-wide text-muted">{home ? 'vs' : '@'}</span>
      <NbaTeamLogo abbr={opponent} size={size} />
      <span className="font-semibold text-ink-2">{opponent}</span>
    </span>
  )
}

export function ProjectionZ({
  z, look = 'desktop', name, playerId, explanation, weights,
}: {
  z?: number
  look?: 'desktop' | 'phone'
  name: string
  playerId?: number
  explanation: ScoreExplanation | null
  weights?: CategoryWeights
}) {
  if (z == null || !Number.isFinite(z)) {
    return <span className={look === 'phone' ? 'text-mr-faint' : 'text-faint'}>—</span>
  }
  return (
    <span title={PROJECTION_Z_TITLE}>
      <PlayerZBreakdownButton
        z={z}
        displayZ={signedProjectionZ(z)}
        name={name}
        playerId={playerId != null ? String(playerId) : undefined}
        explanation={explanation}
        sheetOnPhone={look === 'phone'}
        weights={weights}
        about={`This projection vs the season average · ${weights ? 'your category weights' : 'equal weights'}`}
        className={look === 'phone' ? 'text-base font-bold' : 'text-sm font-semibold'}
      />
    </span>
  )
}

export function ProjectionHeatKey() {
  const swatch = (tint: string) => ({
    backgroundColor: `color-mix(in srgb, ${tint} 32%, var(--ui-surface))`,
  })
  return (
    <p className="inline-flex flex-wrap items-center gap-2 text-2xs text-muted">
      <span>Heat vs season</span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2.5 rounded-sm ring-1 ring-line" style={swatch('var(--ui-bad-solid)')} aria-hidden="true" />
        Below
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2.5 rounded-sm bg-surface ring-1 ring-line" aria-hidden="true" />
        Even
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="size-2.5 rounded-sm ring-1 ring-line" style={swatch('var(--ui-good-solid)')} aria-hidden="true" />
        Above
      </span>
    </p>
  )
}
