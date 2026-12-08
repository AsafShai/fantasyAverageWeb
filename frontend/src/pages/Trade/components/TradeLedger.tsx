import type { Player, Team } from '../../../types/api'
import { useMyTeam } from '../../../context/MyTeamContext'
import { samePlayer } from '../utils/tradeShare'
import { packTeamRows, type TeamLedger } from '../utils/multiTeam'
import type { PlayerValueLookup, TradeRankingContext } from '../utils/playerValues'
import type { DisplayColumn } from './tradeComparisonColumns'
import { TradeVersusComparison } from './TradeVersusComparison'

function teamName(teams: Team[], id: number): string {
  return teams.find(team => team.team_id === id)?.team_name ?? 'Another team'
}

/**
 * One card per team in a 3+ deal. Leaving faces receiving the same way a
 * two-team summary faces the two sides: stat line, category z, and the gain bar.
 */
export function TradeLedger({
  ledgers,
  teams,
  viewMode,
  playerValue,
  tradeRanking,
  scoringColumns,
}: {
  ledgers: TeamLedger[]
  teams: Team[]
  viewMode: 'totals' | 'averages'
  playerValue?: PlayerValueLookup
  tradeRanking?: TradeRankingContext
  scoringColumns: DisplayColumn[]
}) {
  const { isMyTeam } = useMyTeam()
  const rows = packTeamRows(ledgers)
  const across = Math.max(1, ...rows.map(row => row.length))
  return (
    <div className="tc-team-board tc-team-board--page">
      {rows.map(row => (
        <div
          key={row.map(ledger => ledger.team.team_id).join('-')}
          className="tc-team-board__row"
          style={{ ['--cols' as string]: row.length, width: `${(row.length / across) * 100}%` }}
        >
      {row.map(ledger => {
        const note = (player: Player) => {
          const leaving = ledger.leaving.find(item => samePlayer(item.player, player))
          if (leaving) return `→ ${teamName(teams, leaving.toTeamId)}`
          const getting = ledger.getting.find(item => samePlayer(item.player, player))
          if (getting) return `from ${teamName(teams, getting.fromTeamId)}`
          return null
        }
        return (
          <section
            key={ledger.team.team_id}
            className={`rounded-xl border p-3 max-md:p-2 ${isMyTeam(ledger.team.team_id) ? 'border-blue-300 dark:border-blue-700' : 'border-gray-200 dark:border-gray-700'}`}
            aria-label={ledger.team.team_name}
          >
            <h3 className="mb-2 text-base font-semibold text-gray-900 dark:text-gray-100">{ledger.team.team_name}</h3>
            <TradeVersusComparison
              embedded
              proLayout
              tradeMode="team"
              teamA={ledger.team}
              teamB={ledger.team}
              playersA={[]}
              playersB={[]}
              viewMode={viewMode}
              playerValue={playerValue}
              tradeRanking={tradeRanking}
              scoringColumns={scoringColumns}
              compositeShooting
              packages={{
                leftTitle: 'Leaving',
                leftHint: '',
                leftPlayers: ledger.leaving.map(item => item.player),
                rightTitle: 'Getting',
                rightHint: '',
                rightPlayers: ledger.getting.map(item => item.player),
                playerNote: note,
              }}
            />
          </section>
        )
      })}
        </div>
      ))}
    </div>
  )
}
