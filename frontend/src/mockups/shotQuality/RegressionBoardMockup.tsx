// Mockup: Player Trends → "Shooting · Season", upgraded in place. The card, tab
// strip, controls and table classes are the ones pages/Trends.tsx uses. What
// changes: a rest-of-season projection, a luck test, shot-making from PBP
// Stats, the move in *your* category z-scores, and a call per row. Sample data.
import { Fragment, useMemo, useState } from 'react'
import { CallBadge, Caret, DeltaPill, OwnerBadge } from './bits'
import { signed } from './format'
import { BOARD, SAMPLE_AS_OF, type BoardRow, type Call } from './sampleData'

const TABS = ['Minutes Movers', 'Usage & Role', 'Categories', 'Shooting · Season', 'Shooting · Form']
const WEIGHTS: Record<BoardRow['cat'], number> = { 'FG%': 1.5, 'FT%': 1.5, '3PM': 0.5 }

const seg = (on: boolean) =>
  `px-3 py-2 sm:py-1.5 whitespace-nowrap ${on ? 'bg-blue-600 text-white' : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200'}`
const TH = 'px-1.5 sm:px-3 py-2 text-left text-[10px] sm:text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 whitespace-nowrap'
const TD = 'px-1.5 sm:px-3 py-1.5 sm:py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap tabular-nums'

function SigmaCell({ sigma }: { sigma: number }) {
  const beyond = Math.abs(sigma) >= 1.5
  return (
    <span className={`tabular-nums ${beyond ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-500'}`}>
      {signed(sigma, 1)}σ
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

function ZMove({ row }: { row: BoardRow }) {
  const d = row.zRos - row.zNow
  return (
    <span className="whitespace-nowrap tabular-nums">
      {row.cat !== row.stat && <span className="text-[11px] text-gray-400 dark:text-gray-500 mr-1">{row.cat}</span>}
      <span className="text-gray-500 dark:text-gray-400">{signed(row.zNow)}</span>
      <span className="mx-1 text-gray-300 dark:text-gray-600">→</span>
      <span className="font-semibold text-gray-900 dark:text-gray-100">{signed(row.zRos)}</span>
      <span className={`ml-2 text-xs font-bold ${d >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
        {d >= 0 ? '▲' : '▼'}{Math.abs(d).toFixed(2)}
      </span>
    </span>
  )
}

export default function RegressionBoardMockup() {
  const [weighted, setWeighted] = useState(true)
  const [hideNoise, setHideNoise] = useState(false)
  const [only, setOnly] = useState<'all' | Call>('all')

  const groups = useMemo(() => {
    const score = (r: BoardRow) => Math.abs(r.zRos - r.zNow) * (weighted ? WEIGHTS[r.cat] : 1)
    return BOARD
      .map(p => ({ ...p, rows: p.rows.filter(r => (!hideNoise || r.call !== 'noise') && (only === 'all' || r.call === only)) }))
      .filter(p => p.rows.length > 0)
      .map(p => ({ ...p, rows: [...p.rows].sort((a, b) => score(b) - score(a)) }))
      .sort((a, b) => score(b.rows[0]) - score(a.rows[0]))
  }, [weighted, hideNoise, only])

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
          {['Prior 2 seasons', 'Last season only'].map((t, i) => <span key={t} className={seg(i === 0)}>{t}</span>)}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-3 items-center text-sm border-t border-gray-100 dark:border-gray-700 pt-3">
        <span className="text-gray-500 dark:text-gray-400 inline-flex items-center gap-1.5">
          Rank by
          <span className="rounded bg-blue-100 dark:bg-blue-900/40 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">new</span>
        </span>
        <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm" role="group" aria-label="Rank by">
          <button type="button" aria-pressed={weighted} onClick={() => setWeighted(true)} className={seg(weighted)}>z move · my weights</button>
          <button type="button" aria-pressed={!weighted} onClick={() => setWeighted(false)} className={seg(!weighted)}>z move · equal</button>
        </div>
        <div className="flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden text-xs sm:text-sm" role="group" aria-label="Show calls">
          {([['all', 'All calls'], ['buy', 'Buy low'], ['sell', 'Sell high']] as const).map(([v, t]) => (
            <button key={v} type="button" aria-pressed={only === v} onClick={() => setOnly(v)} className={seg(only === v)}>{t}</button>
          ))}
        </div>
        <label className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-200">
          <input type="checkbox" checked={hideNoise} onChange={e => setHideNoise(e.target.checked)} className="h-4 w-4 accent-blue-600" />
          Hide noise
        </label>
        {weighted && (
          <span className="text-xs text-gray-400 dark:text-gray-500">FG% ×1.5 · FT% ×1.5 · 3PM ×0.5, from your Player Rankings weights</span>
        )}
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        Each row: his season %, his level on this season's shot mix, and the rest-of-season projection between them. Ranked by how far
        the projection moves his z-score in that category, on your weights. Calls need a gap past ±1.5σ; shot-making is PBP Stats' and
        only for FG%.
      </p>

      <div className="overflow-auto rounded-lg">
        <table className="w-full text-xs sm:text-sm">
          <thead className="bg-gray-50 dark:bg-gray-900">
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className={`${TH} sticky left-0 z-10 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700`}>Player</th>
              <th className={TH}>Stat</th>
              <th className={TH} title="Season to date">Season%</th>
              <th className={TH} title="Prior seasons' 2-pt and 3-pt accuracy on this season's mix of twos and threes">His level</th>
              <th className={`${TH} text-blue-700 dark:text-blue-300`} title="Rest-of-season projection">ROS proj ▼</th>
              <th className={`${TH} hidden sm:table-cell`} title="Season% minus his level, in binomial standard deviations">Luck test</th>
              <th className={`${TH} hidden md:table-cell`} title="PBP Stats: actual eFG% − expected eFG%, and how expected eFG% moved vs last season">Shot-making</th>
              <th className={TH} title="His z-score in that category: to date → with the projection">Your z · now → ROS</th>
              <th className={TH}>Call</th>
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
                    <td className={TD}>{r.baselinePct.toFixed(1)}%</td>
                    <td className={TD}>
                      <span className="font-semibold text-gray-900 dark:text-gray-100">{r.projPct.toFixed(1)}%</span>
                      <span className="ml-1.5"><DeltaPill value={r.projPct - r.seasonPct} /></span>
                    </td>
                    <td className={`${TD} hidden sm:table-cell`}><SigmaCell sigma={r.sigma} /></td>
                    <td className={`${TD} hidden md:table-cell`}><ShotMakingCell row={r} /></td>
                    <td className={TD}><ZMove row={r} /></td>
                    <td className={TD}><CallBadge call={r.call} /></td>
                    {i === 0 && <td rowSpan={p.rows.length} className="align-top px-1.5 sm:px-3 py-1.5 sm:py-2"><OwnerBadge owner={p.owner} myTeam={p.myTeam} /></td>}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-gray-500 dark:text-gray-400">
        <div className="space-y-1.5">
          <div><CallBadge call="buy" /> below his level past ±1.5σ, on shots no harder than before (expected eFG% not down by 1+ pt).</div>
          <div><CallBadge call="sell" /> above his level past ±1.5σ, on shots no easier than before.</div>
          <div><CallBadge call="diet" /> the gap comes from what he shoots, not how well; expect it to last. None in this sample.</div>
          <div><CallBadge call="noise" /> inside ±1.5σ. The projection still moves a little; the call doesn't.</div>
        </div>
        <div className="space-y-1.5">
          <p>
            Replaces "If it normalizes", which assumes a full snap-back to the baseline. The projection only moves part of the way,
            more on small samples: Kispert's 85 shots move a lot, Alexander-Walker's 355 less so.
          </p>
          <p>
            Sample: real PBP Stats rows for the Hawks, run through the proposed method on {SAMPLE_AS_OF}. Owners are made up, and the
            z-scores use placeholder pool numbers, so only their direction and order matter here.
          </p>
        </div>
      </div>
    </div>
  )
}
