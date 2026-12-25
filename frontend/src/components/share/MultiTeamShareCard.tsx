import type { Player, Team } from '../../types/api'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { PlayerFace, TradeVersusRow, VersusHeaderRow } from '../../pages/Trade/components/TradeVersusRow'
import { maxZGap, pillClassForLabel } from '../../pages/Trade/components/tradeVersusMath'
import { CATEGORY_Z_NOTE, EVEN_Z_GAP, signedCategoryZ } from '../../pages/Trade/utils/tradeCategoryZ'
import type { PlayerValueLookup, TradeRankingContext } from '../../pages/Trade/utils/playerValues'
import { tradeShareRows } from '../../pages/Trade/utils/tradeShare'
import { packTeamRows, type TeamLedger } from '../../pages/Trade/utils/multiTeam'
import { rowWinner, tradeShareCellLines } from './shareCardFormat'
import { ShareCard, type ShareCardTheme } from './ShareCard'
import '../../pages/Trade/trade-comparison.css'

interface MultiTeamShareCardProps extends ShareCardTheme {
  title: string
  subtitle: string
  ledgers: TeamLedger[]
  teams: Team[]
  viewMode: 'totals' | 'averages'
  tradeRanking?: TradeRankingContext
  /** Rank and z on each player. The share checkbox picks weighted or even weights. */
  playerValue?: PlayerValueLookup
  myTeamId?: number | null
  /** Category weights behind the ranks and Z. Undefined: even. */
  weights?: Record<string, number>
}

function changedWeights(weights: Record<string, number> | undefined) {
  if (!weights) return []
  return orderCategories(Object.keys(weights))
    .filter(category => weights[category] !== 1)
    .map(category => ({ category, weight: weights[category] }))
}

const nameOf = (teams: Team[], id: number, asDestination = false) => {
  if (id === -1) return asDestination ? 'Waivers' : 'Free agents'
  return teams.find(team => team.team_id === id)?.team_name ?? 'Another team'
}

function PlayerChip({
  player,
  note,
  playerValue,
}: {
  player: Player
  note: string
  playerValue?: PlayerValueLookup
}) {
  const value = playerValue?.(player)
  return (
    <li className="tc-player-chip">
      <PlayerFace name={player.player_name} playerId={player.player_id} size="chip" />
      <span className="tc-player-chip__text">
        <span className="tc-player-chip__name">{player.player_name}</span>
        <span className="tc-player-chip__note">{note}</span>
        {value && <span className="tc-player-chip__value">#{value.rank} · Z {signedCategoryZ(value.z)}</span>}
      </span>
    </li>
  )
}

/** One stacked card per team: leaving versus receiving, same rows as a two-team share. */
export function MultiTeamShareCard({
  dark, title, subtitle, ledgers, teams, viewMode, tradeRanking, playerValue, myTeamId, weights,
}: MultiTeamShareCardProps) {
  const adjusted = changedWeights(weights)
  const hasValues = Boolean(playerValue)
  const rowsOfTeams = packTeamRows(ledgers)
  const across = Math.max(1, ...rowsOfTeams.map(row => row.length))
  return (
    <ShareCard
      dark={dark}
      kicker="Trade Analyzer"
      title={title}
      subtitle={subtitle}
      wide
      className={across > 1 ? `share-card--across-${across}` : ''}
      footer={<>
        <span>{CATEGORY_Z_NOTE}</span>
        <span>Bar = Z gap, toward the better side · within {EVEN_Z_GAP.toFixed(2)} = even</span>
        {hasValues && (
          <span>
            {adjusted.length > 0
              ? '#rank · Z with your category weights, per game'
              : '#rank · Z among all players, per game, equal category weights'}
          </span>
        )}
      </>}
    >
      <div className="tc-multi-share">
        <div className="tc-team-board tc-team-board--share">
        {rowsOfTeams.map(row => (
          <div
            key={row.map(ledger => ledger.team.team_id).join('-')}
            className="tc-team-board__row"
            style={{ ['--cols' as string]: row.length, width: `${(row.length / across) * 100}%` }}
          >
        {row.map(ledger => {
          const leaving = ledger.leaving.map(item => item.player)
          const getting = ledger.getting.map(item => item.player)
          const rows = tradeShareRows(leaving, getting, viewMode, tradeRanking)
          const zGapScale = maxZGap(rows.map(row => [row.zValues?.[0], row.zValues?.[1]]))
          return (
            <section
              key={ledger.team.team_id}
              className={`tc-multi-team${ledger.team.team_id === myTeamId ? ' share-card__tile--me' : ''}`}
              aria-label={ledger.team.team_name}
            >
              <h3 className="tc-multi-team__name">{ledger.team.team_name}</h3>
              <div className="tc-share-teams mt-2">
                <div className="tc-team-card">
                  <div className="tc-team-card__name">Leaving</div>
                  {leaving.length === 0 ? <p className="mt-1 text-xs text-faint">No players going out</p> : (
                    <ul className="tc-player-list">
                      {ledger.leaving.map(item => (
                        <PlayerChip
                          key={item.player.player_name}
                          player={item.player}
                          note={`→ ${nameOf(teams, item.toTeamId, true)}`}
                          playerValue={playerValue}
                        />
                      ))}
                    </ul>
                  )}
                </div>
                <div className="tc-team-card">
                  <div className="tc-team-card__name">Getting</div>
                  {getting.length === 0 ? <p className="mt-1 text-xs text-faint">No players coming in</p> : (
                    <ul className="tc-player-list">
                      {ledger.getting.map(item => (
                        <PlayerChip
                          key={`${item.fromTeamId}-${item.player.player_name}`}
                          player={item.player}
                          note={`from ${nameOf(teams, item.fromTeamId)}`}
                          playerValue={playerValue}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="tc-share-versus" role="table" aria-label={`${ledger.team.team_name} comparison`}>
                <VersusHeaderRow valueLabel={viewMode === 'averages' ? 'Avg / player' : 'Total'} />
                {rows.map(row => {
                  const left = tradeShareCellLines(row, 0, viewMode)
                  const right = tradeShareCellLines(row, 1, viewMode)
                  return (
                    <TradeVersusRow
                      key={row.category}
                      label={row.category}
                      pillClass={pillClassForLabel(row.category)}
                      vsStyle="slider"
                      mainWinner={rowWinner(row)}
                      maxZGap={zGapScale}
                      left={{ main: left.main, sub: left.attempts, z: row.zValues?.[0] ?? null }}
                      right={{ main: right.main, sub: right.attempts, z: row.zValues?.[1] ?? null }}
                    />
                  )
                })}
              </div>
            </section>
          )
        })}
          </div>
        ))}
        </div>
        {adjusted.length > 0 && (
          <section className="tc-share-weights" aria-label="Adjusted weights">
            <div className="tc-share-weights__title">Adjusted weights</div>
            <ul className="tc-share-weights__list">
              {adjusted.map(({ category, weight }) => {
                const label = CATEGORY_LABELS[category] ?? category
                const punt = weight === 0
                return (
                  <li key={category} className={`tc-share-weights__chip${punt ? ' is-punt' : ''}`}>
                    {punt ? <span>PUNT <b>{label}</b></span> : <><span>{label}</span><b>{weight.toFixed(1)}</b></>}
                  </li>
                )
              })}
            </ul>
            <p className="tc-share-weights__note">All other weights are normal.</p>
          </section>
        )}
      </div>
    </ShareCard>
  )
}
