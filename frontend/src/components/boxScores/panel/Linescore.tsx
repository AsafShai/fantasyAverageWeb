import type { GameBoxScore, BoxTeamBox } from '../../../types/boxScore'
import { StatCell } from './playerMarks'
import { Table } from '../../../ui'

export function Linescore({ game, hideScores }: { game: GameBoxScore; hideScores: boolean }) {
  if (game.periods.length === 0 || hideScores) return null
  const row = (team: BoxTeamBox) => (
    <tr className="border-t border-line-soft">
      <th scope="row" className="px-2 py-1.5 text-left font-semibold text-ink-3">{team.abbreviation}</th>
      {game.periods.map((_, index) => (
        <td key={index} className="px-2 py-1.5 text-center tabular-nums text-ink-4">
          <StatCell value={team.linescores[index] ?? ''} hide={false} />
        </td>
      ))}
      <td className={`px-2 py-1.5 text-center font-bold tabular-nums ${team.winner ? 'text-ink' : 'text-muted'}`}>
        <StatCell value={team.score == null ? '' : String(team.score)} hide={false} />
      </td>
    </tr>
  )
  return (
    <Table size="own" head="own" caption="Score by period" className="mx-auto min-w-0 text-xs">
      <thead>
        <tr className="text-2xs uppercase tracking-wide text-faint">
          <th scope="col" className="px-2 py-1"><span className="sr-only">Team</span></th>
          {game.periods.map(period => (
            <th scope="col" key={period} className="px-2 py-1 text-center font-medium">{period}</th>
          ))}
          <th scope="col" className="px-2 py-1 text-center font-semibold text-muted">T</th>
        </tr>
      </thead>
      <tbody>
        {row(game.away)}
        {row(game.home)}
      </tbody>
    </Table>
  )
}
