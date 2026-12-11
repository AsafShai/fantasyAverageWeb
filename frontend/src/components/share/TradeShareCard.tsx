import { ShareCard, type ShareCardTheme } from './ShareCard'
import { rowWinner, tradeShareCellLines, type TradeShareRow } from './shareCardFormat'
import { PlayerFace, TradeVersusRow, VersusHeaderRow } from '../../pages/Trade/components/TradeVersusRow'
import { maxZGap, pillClassForLabel } from '../../pages/Trade/components/tradeVersusMath'
import { CATEGORY_Z_NOTE, EVEN_Z_GAP } from '../../pages/Trade/utils/tradeCategoryZ'
import { CATEGORY_LABELS } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import '../../pages/Trade/trade-comparison.css'

export interface TradeSharePlayer {
  name: string
  playerId?: number | null
  /** Rank and z-score among every player over the same dates, when known. */
  value?: { rank: number; z: number }
}

export interface TradeShareSide {
  /** Card heading: team name then its move, e.g. "Brick City gets" or "Brick City drops". */
  heading: string
  players: TradeSharePlayer[]
}

/** "Brick City gets" → name "Brick City", move "gets" (also drops / adds). */
const splitHeading = (heading: string) => {
  const m = heading.match(/^(.*) (gets|drops|adds)$/i)
  return m ? { name: m[1], move: m[2] } : { name: heading, move: '' }
}

const signedZ = (z: number) => `${z >= 0 ? '+' : ''}${z.toFixed(2)}`

/** Mean Z of the players a side gets, as the page's "Avg Z" under each card. */
function sideAverageZ(players: { value?: { z: number } | null }[]): number | null {
  const scores = players.flatMap(player => (player.value ? [player.value.z] : []))
  return scores.length === 0 ? null : scores.reduce((sum, z) => sum + z, 0) / scores.length
}

interface TradeShareCardProps extends ShareCardTheme {
  /** Top-right label in the brand row. */
  kicker?: string
  title: string
  subtitle: string
  sides: [TradeShareSide, TradeShareSide]
  rows: TradeShareRow[]
  mode: 'averages' | 'totals'
  /** Side to outline as the user's own team, if any. */
  highlightSide: 0 | 1 | null
  /** Player ranks and Z on the card follow the category-weight sliders. */
  adjustedWeights?: boolean
  /** Category weights behind those ranks. Only values other than 1 are printed. */
  weights?: Record<string, number>
}

/** Weights the sliders moved off 1, in the same order as the sliders. */
function changedWeights(weights: Record<string, number> | undefined): { category: string; weight: number }[] {
  if (!weights) return []
  return orderCategories(Object.keys(weights))
    .filter(category => weights[category] !== 1)
    .map(category => ({ category, weight: weights[category] }))
}

const weightText = (weight: number) => weight.toFixed(1)

export const TradeShareCard = ({ kicker = 'Trade Analyzer', title, subtitle, sides, rows, mode, highlightSide, dark, adjustedWeights = false, weights }: TradeShareCardProps) => {
  const hasValues = sides.some(side => side.players.some(p => p.value))
  const hasCategoryZ = rows.some(row => row.zValues)
  const zGapScale = maxZGap(rows.map(row => [row.zValues?.[0], row.zValues?.[1]]))
  const adjusted = adjustedWeights ? changedWeights(weights) : []

  return (
    <ShareCard
      dark={dark}
      kicker={kicker}
      title={title}
      subtitle={subtitle}
      wide
      footer={<>
        {hasCategoryZ && <span>{CATEGORY_Z_NOTE}</span>}
        {hasCategoryZ && <span>Bar = Z gap, toward the better side · within {EVEN_Z_GAP.toFixed(2)} = even</span>}
        {hasValues && (
          <span>
            {adjustedWeights
              ? '#rank · Z with your category weights, per game'
              : '#rank · Z among all players, per game'}
          </span>
        )}
      </>}
    >
      <div className="tc-share-versus-wrap">
        <div className="tc-share-teams">
          {sides.map((side, i) => (
            <div
              key={side.heading}
              className={`tc-team-card${highlightSide === i ? ' share-card__tile--me' : ''}`}
            >
              <div className="tc-team-card__head">
                <div>
                  <div className="tc-team-card__name">{splitHeading(side.heading).name}</div>
                  {splitHeading(side.heading).move && (
                    <div className="tc-team-card__gets">{splitHeading(side.heading).move}</div>
                  )}
                </div>
              </div>
              <ul className="tc-player-list">
                {side.players.map(({ name, playerId, value }) => (
                  <li key={name} className="tc-player-chip">
                    <PlayerFace name={name} playerId={playerId} size="chip" />
                    <span className="tc-player-chip__text">
                      <span className="tc-player-chip__name">{name}</span>
                      {value && (
                        <span className="tc-player-chip__value">#{value.rank} · Z {signedZ(value.z)}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {sideAverageZ(side.players) != null && (
                <div className="tc-team-card__avg-meta">Avg Z {signedZ(sideAverageZ(side.players) as number)}</div>
              )}
            </div>
          ))}
        </div>
        <div className="tc-share-versus" role="table">
          <VersusHeaderRow valueLabel={mode === 'averages' ? 'Avg / player' : 'Total'} />
          {rows.map(row => {
            const left = tradeShareCellLines(row, 0, mode)
            const right = tradeShareCellLines(row, 1, mode)
            return (
              <TradeVersusRow
                key={row.category}
                label={row.category}
                pillClass={pillClassForLabel(row.category)}
                vsStyle="slider"
                mainWinner={rowWinner(row)}
                maxZGap={zGapScale}
                left={{
                  main: left.main,
                  sub: left.attempts,
                  z: row.zValues?.[0] ?? null,
                }}
                right={{
                  main: right.main,
                  sub: right.attempts,
                  z: row.zValues?.[1] ?? null,
                }}
              />
            );
          })}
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
                    {punt ? <span>PUNT <b>{label}</b></span> : <><span>{label}</span><b>{weightText(weight)}</b></>}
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