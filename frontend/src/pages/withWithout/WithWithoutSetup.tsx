import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import InjuryBadge from '../../components/InjuryBadge'
import TimePeriodSelector from '../../components/TimePeriodSelector'
import { useMobileRedesign } from '../../mobile/flag'
import { formatShort } from '../../utils/dateRange'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { normalizePlayerName } from '../../utils/playerName'
import { MAX_PICKS } from '../../utils/withWithout'
import { Icon, Portrait, Segmented, TeamMark } from './primitives'
import type { PickOption, WithWithoutState } from './useWithWithout'
import { PeriodChips, useClickAway } from '../../ui'

function PickerSearch({ label, placeholder, clearLabel, value, onChange, inputRef, controls }: {
  label: string
  placeholder: string
  clearLabel: string
  value: string
  onChange: (value: string) => void
  inputRef?: RefObject<HTMLInputElement | null>
  controls?: string
}) {
  const localRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? localRef
  return (
    <div className="ww-search">
      <label className="ww-search-field">
        <Icon name="search" />
        <input ref={ref} type="search" value={value} onChange={event => onChange(event.target.value)}
          aria-label={label} aria-controls={controls} placeholder={placeholder} autoComplete="off" autoCorrect="off" spellCheck={false} />
      </label>
      {value.length > 0 && (
        <button type="button" className="ww-search-clear" aria-label={clearLabel} onClick={() => { onChange(''); ref.current?.focus() }}>
          <Icon name="close" />
        </button>
      )}
    </div>
  )
}

function TeamPicker({ s }: { s: WithWithoutState }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const listId = useId()
  const labelId = useId()
  const valueId = useId()
  const q = query.trim().toLowerCase()
  const groups = [
    { title: 'Your players’ teams', teams: s.nbaTeams.filter(team => team.mine > 0) },
    { title: 'A player out today', teams: s.nbaTeams.filter(team => !team.mine && team.has_out_today) },
    { title: 'Other teams', teams: s.nbaTeams.filter(team => !team.mine && !team.has_out_today) },
  ].map(group => ({ ...group, teams: group.teams.filter(team => !q || `${team.name} ${team.abbr}`.toLowerCase().includes(q)) }))
    .filter(group => group.teams.length)

  useClickAway(root, () => setOpen(false), { open })
  useEffect(() => {
    // Keep the keyboard closed when a phone user opens the list to browse.
    if (open && window.matchMedia?.('(pointer: fine)').matches) search.current?.focus()
  }, [open])

  const dismiss = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    if (!open) {
      setOpen(true)
      return
    }
    const options = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])]
    const active = options.indexOf(document.activeElement as HTMLButtonElement)
    const index = event.key === 'ArrowDown' ? Math.min(options.length - 1, active + 1) : active <= 0 ? options.length - 1 : active - 1
    options[index]?.focus()
  }

  return (
    <div className="ww-field ww-team-picker" ref={root} onKeyDown={onKeyDown}
      onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
      <span className="ww-label" id={labelId}>NBA team</span>
      <button type="button" className="ww-team-trigger" ref={trigger} aria-labelledby={`${labelId} ${valueId}`}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen(!open)}>
        {s.team ? <TeamMark key={s.team.abbr} abbr={s.team.abbr} /> : <span className="ww-team-mark"><Icon name="split" /></span>}
        <span className="ww-team-value" id={valueId}>
          <strong>{s.team?.name ?? 'Pick an NBA team'}</strong>
          {s.team && <span>{s.team.abbr}{s.team.mine > 0 ? ` · ${s.team.mine} of yours` : ''}</span>}
        </span>
        <Icon name="chevron" />
      </button>
      {open && (
        <div className="ww-team-menu">
          <PickerSearch inputRef={search} controls={listId} value={query} onChange={setQuery} label="Search NBA teams"
            placeholder="Search by team name" clearLabel="Clear team search" />
          {!groups.length && <p className="ww-muted ww-option-empty" role="status">No teams match.</p>}
          <div className="ww-team-options" id={listId} role="listbox" aria-label="NBA teams">
            {groups.map(group => (
              <div key={group.title} role="group" aria-label={group.title}>
                <p className="ww-label ww-menu-label" aria-hidden="true">{group.title}</p>
                {group.teams.map(team => (
                  <button type="button" role="option" aria-selected={team.team_id === s.teamId} key={team.team_id}
                    className="ww-team-option" onClick={() => { s.pickTeam(team.team_id); setQuery(''); dismiss() }}>
                    <TeamMark abbr={team.abbr} />
                    <span className="ww-team-value"><strong>{team.name}</strong><span>{team.abbr}{team.mine ? ` · ${team.mine} of yours` : ''}</span></span>
                    {team.has_out_today && <span className="ww-badge" data-tone="negative">Out today</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function AbsenceOption({ option, position, onPick }: { option: PickOption; position: string; onPick?: () => void }) {
  const { name, player, missed, badge } = option
  const content = (
    <>
      <Portrait player={player ?? { name }} size={40} />
      <span className="ww-pick-info">
        <strong>{name}</strong>
        <span className="ww-meta-line">
          {position && <span>{position}</span>}
          <InjuryBadge info={badge} />
        </span>
      </span>
      <span className="ww-missed ww-num">{missed === null ? 'No game data' : missed === 0 ? 'No missed games' : `Missed ${missed}`}</span>
    </>
  )
  return onPick ? (
    <button className="ww-pick-option" type="button" onClick={onPick}>
      {content}
      <span className="ww-add-icon"><Icon name="plus" /></span>
    </button>
  ) : <div className="ww-pick-option ww-pick-note">{content}</div>
}

function AbsencePicker({ s, onPick }: { s: WithWithoutState; onPick: (id: number) => void }) {
  const [query, setQuery] = useState('')
  const q = normalizePlayerName(query)
  const options = s.pickOptions.filter(option => normalizePlayerName(option.name).includes(q))
  const groups = [
    { title: 'Out', options: options.filter(o => o.badge?.status === 'Out') },
    { title: 'Previous absences', options: options.filter(o => o.badge?.status !== 'Out') },
  ]
  return (
    <div className="ww-absence-picker">
      {s.pickOptions.length > 0 && (
        <PickerSearch value={query} onChange={setQuery} label="Search players"
          placeholder="Search by player name" clearLabel="Clear player search" />
      )}
      {!options.length && <p className="ww-muted ww-option-empty" role="status">{
        s.pickOptions.length ? 'No players match.'
          : !s.teamHasGames ? 'No game data is available for this team.'
            : s.season?.games.length === 0 ? 'This team has no games in this period.'
              : s.dates ? 'No players on this team missed a game in this period.'
                : 'No players on this team have missed a game yet.'
      }</p>}
      {groups.filter(group => group.options.length > 0).map(group => (
        <div className="ww-option-group" key={group.title}>
          <h3 className="ww-label">{group.title} <span className="ww-count">{group.options.length}</span></h3>
          <div className="ww-option-grid">
            {group.options.map(option => {
              const { player, missed } = option
              return <AbsenceOption key={player ? player.player_id : option.name} option={option} position={s.positionLabel(player?.player_id)}
                onPick={s.canPickMore && player && missed ? () => onPick(player.player_id) : undefined} />
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function PeriodField({ s }: { s: WithWithoutState }) {
  const phone = useMobileRedesign()
  const Picker = phone ? PeriodChips : TimePeriodSelector
  const games = s.season?.games.length ?? 0
  return (
    <div className="ww-field">
      <span className="ww-label">Period</span>
      <div className={phone ? 'min-w-0' : 'flex'}>
        <Picker value={s.period} onChange={s.setPeriod} customRange={s.customRange} onCustomRangeChange={s.setCustomRange} />
      </div>
      {s.dates && (
        <p className="ww-muted ww-auto-note" role="status">
          {formatShort(s.dates.start)} – {formatShort(s.dates.end)} · {games} team {games === 1 ? 'game' : 'games'}
        </p>
      )}
    </div>
  )
}

export default function WithWithoutSetup({ s }: { s: WithWithoutState }) {
  const title = useId()
  const pickerId = useId()
  const selections = useRef<HTMLHeadingElement>(null)
  const open = !!s.season && (!s.picked.length || (s.pickOptions.length > 0 && s.pickerOpen))
  return (
    <section className="ww-panel ww-setup" aria-labelledby={title}>
      <div className="ww-section-title">
        <h2 id={title}>Set up comparison</h2>
        {s.season && <span className="ww-count">{s.picked.length} of {MAX_PICKS} selected</span>}
      </div>
      <div className="ww-setup-controls">
        <TeamPicker s={s} />
        {s.season && (
          <div className="ww-field ww-selected-field">
            <h3 className="ww-label" tabIndex={-1} ref={selections}>Players to compare</h3>
            {s.picked.length === 0 ? (
              s.canAdd && <p className="ww-setup-hint">Choose up to {MAX_PICKS} players below.</p>
            ) : (
              <div className="ww-selected">
                {s.picked.map(player => (
                  <div className="ww-selected-player" key={player.player_id}>
                    <Portrait player={player} size={30} />
                    <span className="ww-selected-name">
                      {player.name}
                      <InjuryBadge info={injuryBadgeFor(s.injuryByName, player.name)} />
                    </span>
                    <button className="ww-icon-button" type="button" aria-label={`Remove ${player.name}`} onClick={() => { s.removePick(player.player_id); selections.current?.focus() }}><Icon name="close" /></button>
                  </div>
                ))}
                {s.pickOptions.length > 0 && (
                  <button className="ww-action ww-add-player" type="button" aria-expanded={s.pickerOpen} aria-controls={open ? pickerId : undefined} onClick={() => s.setPickerOpen(!s.pickerOpen)}>
                    <Icon name={s.pickerOpen ? 'close' : s.canAdd ? 'plus' : 'chevron'} />{s.pickerOpen ? 'Close player picker' : s.canAdd ? 'Add player' : 'View out players'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {s.picked.length > 1 && (
          <div className="ww-field ww-match-field">
            <span className="ww-label">Count as “without” when</span>
            <Segmented label="Which games count as without" value={s.mode} onChange={s.setMode}
              options={[['all', s.picked.length > 2 ? 'All sat' : 'Both sat'], ['any', s.picked.length > 2 ? 'Any sat' : 'Either sat']]} />
          </div>
        )}
      </div>
      {s.season && s.teamHasGames && <PeriodField s={s} />}
      {s.autoNote && <p className="ww-muted ww-auto-note">{s.autoNote}</p>}
      {open && (
        <div id={pickerId}>
          <AbsencePicker key={s.teamId} s={s} onPick={id => { s.addPick(id); selections.current?.focus() }} />
        </div>
      )}
    </section>
  )
}
