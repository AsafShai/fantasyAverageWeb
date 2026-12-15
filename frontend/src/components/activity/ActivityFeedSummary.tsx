import type { ActivityMove } from '../../types/activity'
import { moveMatchesKind } from '../../utils/leagueActivity'

const COUNT_LABELS = [
  ['add', 'add'],
  ['drop', 'drop'],
  ['waiver', 'waiver claim'],
  ['trade', 'trade'],
] as const

const quantity = (n: number, label: string) => `${n} ${label}${n === 1 ? '' : 's'}`

export default function ActivityFeedSummary({ moves, visibleCount }: {
  moves: ActivityMove[]
  visibleCount: number
}) {
  const total = quantity(moves.length, 'move')
  const counts = COUNT_LABELS.map(([kind, label]) => quantity(moves.filter(m => moveMatchesKind(m.kind, kind)).length, label))
  const summary = visibleCount < moves.length ? `Showing ${visibleCount} of ${total}` : total
  return <p className="px-0.5 text-xs text-gray-600 tabular-nums dark:text-gray-300">{summary} · {counts.join(' · ')}</p>
}
