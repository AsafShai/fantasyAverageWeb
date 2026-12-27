import type { Player, RosterDay } from '../../types/api'
import type { ZScoreSource } from '../boxScores/ZScoreBreakdown'
import { PlayerZBreakdownButton } from '../boxScores/ZScoreBreakdown'
import { startersDayLabel, pct, type StarterTotals } from '../../utils/rosterDay'
import { explainRosterDayTotals, rosterDayTotalsZ } from '../../utils/rosterDayZ'

/** The starters' combined Z. Hover or click opens the category breakdown of that line. */
export function RosterDayTotalsZ({
  totals,
  seasonPlayers,
  zSource,
}: {
  totals: StarterTotals
  seasonPlayers?: Player[]
  zSource?: ZScoreSource
}) {
  const z = rosterDayTotalsZ(totals, seasonPlayers, zSource)
  const explanation = zSource ? explainRosterDayTotals(totals, zSource) : null
  if (z == null || !explanation || !zSource) return <span className="text-faint">—</span>
  const weighted = zSource.categories.some(cat => (zSource.weights?.[cat] ?? 1) !== 1)
  const n = totals.games
  const vs = n === 1 ? 'the league average' : `the league average × ${n} who played`
  return (
    <PlayerZBreakdownButton
      z={z}
      name="Starters"
      weights={zSource.weights}
      explanation={explanation}
      about={`Starters combined vs ${vs} · ${weighted ? 'your category weights' : 'equal weights'}`}
    />
  )
}

/** The starters total line, as a table row and as a card. */

export function RosterDayDesktopStartersTotalsRow({
  day,
  totals,
  showStatColumns,
  showZ = false,
  seasonPlayers,
  zSource,
}: {
  day: RosterDay
  totals: StarterTotals
  showStatColumns: boolean
  showZ?: boolean
  seasonPlayers?: Player[]
  zSource?: ZScoreSource
}) {
  return (
    <tr
      className="bg-gradient-to-r from-tint-blue to-tint-indigo font-bold [&_td]:border-t-2 [&_td]:border-t-focus [&_td]:border-b-0"
      data-testid="roster-day-totals"
    >
      <td className="whitespace-nowrap text-link-strong">-</td>
      <td className="sticky left-0 z-10 border-r border-line-card bg-gradient-to-r from-tint-blue to-tint-indigo font-bold whitespace-nowrap text-title-blue">
        Starters<span className="hidden sm:inline"> ({startersDayLabel(day)})</span>
      </td>
      <td className="whitespace-nowrap text-link-strong">
        {totals.games} {totals.games === 1 ? 'game' : 'games'}
      </td>
      <td className="whitespace-nowrap text-link-strong">-</td>
      <td className="whitespace-nowrap text-link-strong">-</td>
      {/* Today's table has Status and Matchup columns too. */}
      {day.is_today && [0, 1].map(i => (
        <td key={`today-${i}`} className="whitespace-nowrap text-link-strong">-</td>
      ))}
      {showStatColumns &&
        (totals.games
          ? [
              totals.minutes,
              <>{pct(totals.fgm, totals.fga)}<span className="ml-1.5 text-xs font-normal text-link-strong">{totals.fgm}/{totals.fga}</span></>,
              <>{pct(totals.ftm, totals.fta)}<span className="ml-1.5 text-xs font-normal text-link-strong">{totals.ftm}/{totals.fta}</span></>,
              totals.three_pm,
              totals.reb,
              totals.ast,
              totals.stl,
              totals.blk,
              totals.pts,
            ]
          : Array(9).fill('—')
        ).map((value, i) => (
          <td key={i} className="w-px whitespace-nowrap text-center text-title-blue">
            {value}
          </td>
        ))}
      {showZ && (
        <td className="w-px whitespace-nowrap text-center">
          <RosterDayTotalsZ totals={totals} seasonPlayers={seasonPlayers} zSource={zSource} />
        </td>
      )}
    </tr>
  )
}

export function RosterDayMobileStartersTotals({
  day,
  totals,
  showZ = false,
  seasonPlayers,
  zSource,
}: {
  day: RosterDay
  totals: StarterTotals
  showZ?: boolean
  seasonPlayers?: Player[]
  zSource?: ZScoreSource
}) {
  const hasGames = totals.games > 0
  const label = 'block text-5xs uppercase text-on-chip-blue/80'
  const val = 'font-bold tabular-nums text-ink'
  const sub = 'block text-4xs tabular-nums text-on-chip-blue/70'
  return (
    <div
      className="rounded-xl border border-line-blue bg-gradient-to-r from-tint-blue to-tint-indigo p-3"
      data-testid="roster-day-mobile-totals"
    >
      <p className="text-2xs font-bold text-title-blue">
        Starters ({startersDayLabel(day)}) · {totals.games} {totals.games === 1 ? 'game' : 'games'}
      </p>
      {hasGames ? (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center text-3xs tabular-nums">
            <div>
              <span className={label}>MIN</span>
              <span className={val}>{totals.minutes}</span>
            </div>
            <div>
              <span className={label}>FG%</span>
              <span className={val}>{pct(totals.fgm, totals.fga)}</span>
              <span className={sub}>
                {totals.fgm}/{totals.fga}
              </span>
            </div>
            <div>
              <span className={label}>FT%</span>
              <span className={val}>{pct(totals.ftm, totals.fta)}</span>
              <span className={sub}>
                {totals.ftm}/{totals.fta}
              </span>
            </div>
            <div>
              <span className={label}>3PM</span>
              <span className={val}>{totals.three_pm}</span>
            </div>
            <div>
              <span className={label}>REB</span>
              <span className={val}>{totals.reb}</span>
            </div>
            <div>
              <span className={label}>AST</span>
              <span className={val}>{totals.ast}</span>
            </div>
            <div>
              <span className={label}>STL</span>
              <span className={val}>{totals.stl}</span>
            </div>
            <div>
              <span className={label}>BLK</span>
              <span className={val}>{totals.blk}</span>
            </div>
            <div>
              <span className={label}>PTS</span>
              <span className={val}>{totals.pts}</span>
            </div>
            {showZ && (
              <div>
                <span className={label}>Z</span>
                <RosterDayTotalsZ totals={totals} seasonPlayers={seasonPlayers} zSource={zSource} />
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="mt-1 text-2xs text-on-chip-blue/80">No starter minutes this day</p>
      )}
    </div>
  )
}
