import { useId, type ReactNode } from 'react'
import type { ActivityPlayer } from '../../types/activity'
import ActivityPlayerLink from './ActivityPlayerLink'

export default function TransactionPackage({ label, players, tone }: {
  label: ReactNode
  players: ActivityPlayer[]
  tone: 'add' | 'drop' | 'waiver' | 'side-a' | 'side-b'
}) {
  const labelId = useId()
  return (
    <div className="la-package" data-tone={tone} role="group" aria-labelledby={labelId}>
      <div className="la-package-label" id={labelId}>{label}</div>
      {players.length ? (
        <ul className="la-package-list" role="list">
          {players.map(p => <li key={p.player_id}><ActivityPlayerLink player={p} /></li>)}
        </ul>
      ) : <p className="la-meta">No players</p>}
    </div>
  )
}
