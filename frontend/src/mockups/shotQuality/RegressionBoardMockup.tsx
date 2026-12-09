// Mockup: Player Trends → "Shooting · Season", upgraded in place. The card, tab
// strip, controls and table classes are the ones pages/Trends.tsx uses. Kept as
// today: Baseline (same numbers, same two choices), the default sort (vs Baseline,
// hot at the top, cold at the bottom) and "If it normalizes". New: a luck test drawn
// as a small picture ("How unusual"; the Form tab already has a luck column) and
// makes vs the league on the same shots, from ESPN play-by-play. Descriptive only: no projection, no z-score
// change. Sample data.
import { Fragment, useMemo, useState } from 'react'
import InfoTip from '../../components/InfoTip'
import { Caret, DeltaPill, OwnerBadge, RangeLegend, RangeStrip } from './bits'
import { luckSigma, signed, verdict } from './format'
import { BASELINE_CHOICES, BOARD, SAMPLE_AS_OF, type BoardRow } from './sampleData'

const TABS = ['Minutes Movers', 'Usage & Role', 'Categories', 'Shooting · Season', 'Shooting · Form']
const MAKES: Record<BoardRow['stat'], string> = { 'FG%': 'FGM', '3P%': '3PM', 'FT%': 'FTM' }

const seg = (on: boolean) =>
  `px-3 py-2 sm:py-1.5 whitespace-nowrap ${on ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`
const TH = 'px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 whitespace-nowrap'
const TD = 'px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap tabular-nums'

/** The luck test as a picture: the Baseline in the middle, the normal range around it (±1.5σ), this season as the dot. */
function UnusualCell({ sigma }: { sigma: number }) {
  const outside = Math.abs(sigma) >= 1.5
  return (
    <span className="inline-flex items-center gap-2" title={`${verdict(sigma)} (${signed(sigma, 1)}σ)`}>
      <RangeStrip className="h-4 w-24" min={-3} max={3} bandLo={-1.5} bandHi={1.5} baseline={0} value={sigma} outside={outside} />
      <span className={`text-[11px] tabular-nums ${outside ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-500'}`}>{signed(sigma, 1)}σ</span>
    </span>
  )
}

function ShotMakingCell({ row }: { row: BoardRow }) {
  if (row.shotMaking === undefined) return <span className="text-gray-300 dark:text-gray-600">—</span>
  const quality = row.xefgChange ?? 0
  const qLabel = Math.abs(quality) < 1 ? 'same shots' : quality > 0 ? 'easier' : 'harder'
  return (
    <span className="whitespace-nowrap">
      <span className={`font-semibold tabular-nums ${row.shotMaking >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
        {signed(row.shotMaking, 1)}
      </span>
      <span className="ml-1.5 text-[11px] text-gray-400 dark:text-gray-500">{qLabel}</span>
    </span>
  )
}

/** Today's "If it normalizes": makes a game if he went straight back to his Baseline, at his current volume. */
function IfNormalizes({ row, base }: { row: BoardRow; base: number }) {
  const d = ((base - row.seasonPct) / 100) * row.attPerGame
  return (
    <span className={`whitespace-nowrap tabular-nums font-semibold ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
      {signed(d)} <span className="text-[11px] font-normal text-gray-400 dark:text-gray-500">{MAKES[row.stat]}/g</span>
    </span>
  )
}

type Row = BoardRow & { b: number; dev: number; sigma: number }

export default function RegressionBoardMockup() {
  const [hideNoise, setHideNoise] = useState(false)
  const [choice, setChoice] = useState(0)

  // Today's default order: each player sits at his biggest gap (signed), hottest first.
  const groups = useMemo(() => BOARD
    .map(p => ({
      ...p,
      rows: p.rows
        .map((r): Row => ({ ...r, b: r.base[choice], dev: r.seasonPct - r.base[choice], sigma: luckSigma(r.seasonPct, r.base[choice], r.att) }))
        .filter(r => !hideNoise || Math.abs(r.sigma) >= 1.5)
        .sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev)),
    }))
    .filter(p => p.rows.length > 0)
    .sort((a, b) => b.rows[0].dev - a.rows[0].dev), [hideNoise, choice])

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-4 mb-6 space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm">
          {TABS.map(t => <span key={t} className={seg(t === 'Shooting · Season')}>{t}</span>)}
        </div>
        <span className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-400 sm:min-w-[150px]">Search player…</span>
        <span className="px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200">All positions ▾</span>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-3 items-center text-sm">
        <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm">
          {['All players', 'Free agents', 'Rostered', 'My team'].map((t, i) => <span key={t} className={seg(i === 0)}>{t}</span>)}
        </div>
        <span className="text-gray-500 dark:text-gray-400">Baseline</span>
        <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm">
          {BASELINE_CHOICES.map((t, i) => (
            <button key={t} type="button" onClick={() => setChoice(i)} aria-pressed={choice === i} className={seg(choice === i)}>{t}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-3 items-center text-sm border-t border-gray-100 dark:border-gray-700 pt-3">
        <label className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-200">
          <input type="checkbox" checked={hideNoise} onChange={e => setHideNoise(e.target.checked)} className="h-4 w-4 accent-blue-600" />
          Hide normal ups and downs
        </label>
        <div className="sm:ml-auto">
          <RangeLegend tip={<InfoTip title="How unusual" body="His season % against his Baseline, for this many attempts. The grey band is the normal range: where luck alone puts a player who still shoots his Baseline about 7 times in 8 (±1.5 standard deviations, σ). Outside it the dot turns dark." />} />
        </div>
      </div>

      <div className="overflow-auto rounded-lg">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className={`${TH} sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700`}>Player</th>
              <th className={TH}>Stat</th>
              <th className={TH} title="Season to date">Season%</th>
              <th className={TH} title="What he shot before this season.">Baseline ({BASELINE_CHOICES[choice]})</th>
              <th className={TH} title="Season% minus Baseline%. Negative = cold, positive = hot.">vs Baseline ▼</th>
              <th className={TH} title="Season% against the Baseline for this many attempts; σ = binomial standard deviations">
                How unusual <span className="ml-1 rounded bg-blue-100 dark:bg-blue-900/40 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">new</span>
              </th>
              <th className={`${TH} hidden md:table-cell`} title="His eFG% minus the league's on shots like his (same area and distance), in eFG% points, and whether his shots got easier or harder than last season. eFG%: FG% with a made three counting as 1.5 makes.">Makes vs league</th>
              <th className={`${TH} hidden sm:table-cell`} title="Makes/game change if he reverts to baseline, at current volume (today's column, unchanged)">If it normalizes</th>
              <th className={TH}>Owner</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(p => (
              <Fragment key={p.id}>
                {p.rows.map((r, i) => (
                  <tr key={`${p.id}-${r.stat}`} className={`border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 ${i > 0 ? 'bg-gray-50/50 dark:bg-gray-900/30' : ''}`}>
                    {i === 0 && (
                      <>
                        <td rowSpan={p.rows.length} className="align-top px-1.5 sm:px-3 py-1.5 sm:py-2 font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap sticky left-0 z-10 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700">
                          <Caret />{p.name}
                          <span className="ml-1.5 text-xs font-normal text-gray-400 dark:text-gray-500">{p.team}</span>
                          {p.injured && <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">OUT</span>}
                        </td>
                      </>
                    )}
                    <td className={`${TD} ${i > 0 ? 'pl-5' : ''}`}>
                      {i > 0 && <span className="text-gray-400 dark:text-gray-500">↳ </span>}{r.stat}
                      <span className="block text-[10px] leading-3 text-gray-400 dark:text-gray-500">{r.attPerGame.toFixed(1)} att/g</span>
                    </td>
                    <td className={TD}>{r.seasonPct.toFixed(1)}%<span className="block text-[10px] leading-3 text-gray-400 dark:text-gray-500">{r.made}/{r.att}</span></td>
                    <td className={TD}>{r.b.toFixed(1)}%</td>
                    <td className={TD}><DeltaPill value={r.dev} /></td>
                    <td className={TD}><UnusualCell sigma={r.sigma} /></td>
                    <td className={`${TD} hidden md:table-cell`}><ShotMakingCell row={r} /></td>
                    <td className={`${TD} hidden sm:table-cell`}><IfNormalizes row={r} base={r.b} /></td>
                    {i === 0 && <td rowSpan={p.rows.length} className="align-top px-1.5 sm:px-3 py-1.5 sm:py-2"><OwnerBadge owner={p.owner} myTeam={p.myTeam} /></td>}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-gray-400 dark:text-gray-500">
        Hover a column name for its definition. Makes vs league: ESPN play-by-play, FG% only. If it normalizes: today's column, unchanged.
        Sample: real Hawks box scores and ESPN shots, {SAMPLE_AS_OF}; owners made up.
      </p>
    </div>
  )
}
