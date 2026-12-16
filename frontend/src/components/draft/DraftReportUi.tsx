import type { ReactNode } from 'react'
import type { DraftBadge } from '../../utils/draftReport'
import { SelectSheet } from '../../mobile/ui'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'

export function ReportPlayer({ player, size = 32 }: {
  player: { player_name: string; player_id?: number | null }
  size?: number
}) {
  const id = player.player_id && player.player_id > 0 ? player.player_id : undefined
  return (
    <PlayerNameLink name={player.player_name} playerId={id} className="dr-player">
      <PlayerHeadshot key={id} playerId={id} size={size} />
      <span>{player.player_name}</span>
    </PlayerNameLink>
  )
}

export function ReportSection({ id, title, description, action, children }: {
  id: string
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="dr-section" aria-labelledby={`dr-${id}`}>
      <header className="dr-section-head">
        <div>
          <h2 id={`dr-${id}`}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export function ReportSelect({ id, label, options, value, onChange, sheet }: {
  id: string
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  sheet: boolean
}) {
  if (sheet) return <SelectSheet id={id} label={label} options={options} value={value} onChange={onChange} wide />
  return (
    <label className="dr-select" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function ReportVerdict({ badge }: { badge: DraftBadge }) {
  return <span className="dr-verdict" data-verdict={badge}>{badge}</span>
}

export function ReportDiff({ value, digits = 0 }: { value: number | null; digits?: number }) {
  return (
    <span className="dr-diff" data-sign={value === null || value === 0 ? undefined : value > 0 ? 'positive' : 'negative'}>
      {value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}`}
    </span>
  )
}
