import type { ReactNode } from 'react'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import PlayerNameLink from '../../components/PlayerNameLink'
import type { InjuryBadgeInfo } from '../../types/injury'
import { InjuryMark, SortButton, spokenSign } from '../../ui'
import { injuryBadgeTitle } from '../../utils/injuryBadges'

/** Header and cells the three phone roster tables share. */

// ── shared bits ────────────────────────────────────────────────────────────

export function NameCell({ name, id, tags }: { name: string; id?: number | null; tags?: ReactNode }) {
  return (
    <span className="mr-tm-namecell">
      <span className="mr-tm-face">
        <PlayerHeadshot playerId={id} size={26} />
        <PlayerNameLink name={name} playerId={id} />
      </span>
      {tags && <span className="mr-tm-tags">{tags}</span>}
    </span>
  )
}

/** Injury status in its own column, so it scrolls with the stats rather than
 *  staying pinned with the name. */
export function StatusCell({ injury }: { injury?: InjuryBadgeInfo | null }) {
  return (
    <td className="mr-l mr-tm-status">
      {injury && <InjuryMark status={injury.status} source={injury.source} title={injuryBadgeTitle(injury)} />}
    </td>
  )
}

export function Th({
  label,
  sortKey,
  sortBy,
  sortOrder,
  onSort,
  className = '',
  pinned = false,
}: {
  label: ReactNode
  sortKey?: string
  sortBy?: string | null
  sortOrder?: 'asc' | 'desc'
  onSort?: (key: string) => void
  className?: string
  pinned?: boolean
}) {
  const active = !!sortKey && sortBy === sortKey
  const cls = `${pinned ? 'mr-pin' : ''} ${className}`.trim() || undefined
  return (
    <th
      scope="col"
      className={cls}
      aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : sortKey ? 'none' : undefined}
    >
      {sortKey && onSort ? (
        <SortButton dir={active ? sortOrder ?? 'asc' : null} aria-label={spokenSign(label)} className="mr-th-btn" onClick={() => onSort(sortKey)}>
          {label}
          {active && <span aria-hidden="true">{sortOrder === 'asc' ? ' ▲' : ' ▼'}</span>}
        </SortButton>
      ) : (
        <span className="mr-th-label">{label}</span>
      )}
    </th>
  )
}
