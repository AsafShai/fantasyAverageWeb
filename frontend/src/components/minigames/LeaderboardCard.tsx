import { useGetMinigameLeaderboardQuery } from '../../store/api/fantasyApi'
import type { GameSlug } from '../../minigames/types'
import { HINTS_GAMES } from '../../minigames/types'
import { Card, Heading, Table } from '../../ui'

const PODIUM: Record<number, string> = {
  1: 'bg-tint-amber',
  2: 'bg-sunken-2',
  3: 'bg-tint-orange',
}

export default function LeaderboardCard({
  gameSlug,
  description,
}: {
  gameSlug: GameSlug
  description: string
}) {
  const { data, isLoading } = useGetMinigameLeaderboardQuery(gameSlug)
  const showHints = HINTS_GAMES.includes(gameSlug)
  const rows = data?.rows ?? []

  return (
    <Card look="outlined" className="shadow-sm p-4">
      <Heading size="card" className="font-semibold">Leaderboard</Heading>
      <p className="text-xs text-muted mb-3">{description}</p>
      {isLoading ? (
        <p className="text-sm text-faint">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-faint">No streaks yet — be the first to play.</p>
      ) : (
        <Table aria-label="Leaderboard" size="own" head="own" box={false} className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted">
              <th scope="col" className="py-1 pr-2">#</th>
              <th scope="col" className="py-1 pr-2">Player</th>
              <th scope="col" className="py-1 pr-2 text-right">Best</th>
              {showHints && <th scope="col" className="py-1 text-right">Hints</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={`${r.rank}-${r.displayName}-${r.bestStreak}`}
                className={`${PODIUM[r.rank] ?? ''} border-t border-line-soft`}
              >
                <td className="py-1.5 pr-2 font-mono text-muted">{r.rank}</td>
                <th scope="row" className="ui-row-name py-1.5 pr-2 font-medium text-ink">
                  {r.displayName}
                </th>
                <td className="py-1.5 pr-2 text-right font-semibold text-link">
                  {r.bestStreak}
                </td>
                {showHints && (
                  <td className="py-1.5 text-right text-ink-4">
                    {r.hintsUsed ?? '—'}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
