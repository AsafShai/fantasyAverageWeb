import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import type { WithWithoutGame } from '../../types/withWithout'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { formatDelta, formatZ, type GameKind } from '../../utils/withWithout'
import { matchupText, shortDate } from './format'

const paths = {
  split: 'M4 6h13m-4-4 4 4-4 4M20 18H7m4-4-4 4 4 4',
  chevron: 'm6 9 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  search: 'M15.5 15.5 21 21M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  calendar: 'M4 8h16M8 3v4m8-4v4M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
  arrow: 'M6 18 18 6M8 6h10v10',
} as const

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="ww-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}

export function TeamMark({ abbr }: { abbr: string }) {
  const [failed, setFailed] = useState(false)
  return <span className="ww-team-mark" aria-hidden="true">
    {failed ? abbr : <img src={nbaTeamLogoUrl(abbr, 64)} alt="" width="24" height="24" decoding="async" onError={() => setFailed(true)} />}
  </span>
}

export function Portrait({ player, size }: { player: { name: string; player_id?: number }; size: number }) {
  const initials = player.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')
  return <PlayerHeadshot playerId={player.player_id} size={size} fallback={initials} frameless />
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (value: T) => void
}) {
  return (
    <div className="ww-segment" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  )
}

const gameKindLabel: Record<GameKind, string> = { with: 'With', without: 'Without', unused: 'Not used' }

export function Kind({ kind, children }: { kind: GameKind; children?: ReactNode }) {
  return <span className="ww-kind" data-tone={kind}>{children ?? gameKindLabel[kind]}</span>
}

export function Delta({ cat, value, reverse }: { cat: string; value: number; reverse: Set<string> }) {
  const { text, dir } = formatDelta(cat, value)
  const positive = reverse.has(cat) ? dir === 'down' : dir === 'up'
  return <span className="ww-num ww-delta" data-tone={dir === 'flat' ? 'neutral' : positive ? 'positive' : 'negative'}>{text}</span>
}

export function ZChange({ value }: { value: number | null }) {
  const tone = value == null || Math.abs(value) < .01 ? 'neutral' : value > 0 ? 'positive' : 'negative'
  return <span className="ww-badge ww-z-change ww-num" data-tone={tone}>{formatZ(value)}</span>
}

export function BoxScoreLink({ game }: { game: WithWithoutGame }) {
  return (
    <Link className="ww-action ww-box-score" to={`/box-scores?date=${game.date}&game=${game.game_id}`}
      state={{ from: '/with-without' }} aria-label={`Box score for ${shortDate(game.date)} ${matchupText(game)}`}>
      Box score <Icon name="arrow" />
    </Link>
  )
}
