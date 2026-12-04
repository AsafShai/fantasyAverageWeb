// Mockup: the player page's Fantasy Value card with a "To date | Rest of season"
// switch. Same markup and classes as components/PlayerFantasyValueCard.tsx; the
// only additions are the switch, the faint marker for the other view, and the
// note under the bars. Sample data only.
import { useState } from 'react'
import { FoldTitle } from '../../components/FoldTitle'
import InfoTip from '../../components/InfoTip'
import { useSectionOpen } from '../../hooks/useSectionOpen'
import { signed } from './format'
import { NAW_RANK, NAW_Z } from './sampleData'

const Z_CAP = 2.5

function zTone(z: number, neutralBand = 0.5): string {
  if (z >= neutralBand) return 'text-green-600 dark:text-green-400'
  if (z <= -neutralBand) return 'text-red-500 dark:text-red-400'
  return 'text-gray-600 dark:text-gray-300'
}

const pos = (z: number) => 50 + (Math.max(-Z_CAP, Math.min(Z_CAP, z)) / Z_CAP) * 50

function ZBar({ label, z, other, moved }: { label: string; z: number; other: number; moved: boolean }) {
  const width = (Math.min(Math.abs(z), Z_CAP) / Z_CAP) * 50
  const positive = z >= 0
  return (
    <div className="flex items-center gap-2 sm:gap-3" aria-label={`${label} z-score ${signed(z)}`}>
      <span className="w-10 shrink-0 text-xs font-semibold text-gray-600 dark:text-gray-300">{label}</span>
      <div className="relative flex-1 h-2.5 rounded-full bg-gray-100 dark:bg-gray-800" aria-hidden="true">
        <div className="absolute inset-y-0 left-1/2 w-px bg-gray-300 dark:bg-gray-600" />
        <div
          className={`absolute inset-y-0 rounded-full ${positive ? 'bg-green-500/80 dark:bg-green-500/70' : 'bg-red-500/80 dark:bg-red-500/70'}`}
          style={positive ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
        />
        {moved && (
          <div
            className="absolute -inset-y-1 w-0.5 rounded bg-gray-500/70 dark:bg-gray-300/70"
            style={{ left: `calc(${pos(other)}% - 1px)` }}
            title={`Other view: ${signed(other)}`}
          />
        )}
      </div>
      <span className={`w-12 shrink-0 text-right font-mono text-xs tabular-nums ${zTone(z)}`}>{signed(z)}</span>
      <span className={`w-12 shrink-0 text-right font-mono text-[11px] tabular-nums ${moved ? 'text-gray-500 dark:text-gray-400' : 'text-transparent'}`}>
        {moved ? `${z - other >= 0 ? '▲' : '▼'}${Math.abs(z - other).toFixed(2)}` : '·'}
      </span>
    </div>
  )
}

export default function RegressedValueCard() {
  const [open, toggle] = useSectionOpen('mock-fantasy-value')
  const [view, setView] = useState<'now' | 'ros'>('ros')
  const ros = view === 'ros'
  const totalNow = NAW_Z.reduce((s, c) => s + c.now, 0) / NAW_Z.length
  const totalRos = NAW_Z.reduce((s, c) => s + c.ros, 0) / NAW_Z.length
  const total = ros ? totalRos : totalNow
  const rank = ros ? NAW_RANK.ros : NAW_RANK.now
  const periodLabel = ros ? 'Rest of season · regressed shooting' : 'Full Season'

  return (
    <section aria-labelledby="mock-fv-heading" className="mb-6 bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-4 sm:p-6">
      <div className={`flex flex-wrap items-center justify-between gap-2 ${open ? 'mb-4' : ''}`}>
        <h2 id="mock-fv-heading" className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100">
          <FoldTitle open={open} onToggle={toggle}>
            Fantasy Value <span className="text-base font-normal text-gray-500 dark:text-gray-400">· {periodLabel}</span>
          </FoldTitle>
        </h2>
        {open && (
          <div className="flex items-center gap-3">
            <div className="flex border border-gray-300 dark:border-gray-600 rounded overflow-hidden" role="group" aria-label="Shooting view">
              {([['now', 'To date'], ['ros', 'Rest of season']] as const).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1.5 text-sm whitespace-nowrap border-r last:border-r-0 border-gray-300 dark:border-gray-600 ${
                    view === v ? 'bg-blue-600 text-white font-medium' : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-sm text-blue-600 dark:text-blue-400">Full rankings →</span>
          </div>
        )}
      </div>

      {open && (<>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
          <div className="col-span-2 sm:col-span-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">ESPN eligibility</div>
            <div className="flex flex-wrap gap-1.5">
              {['SG', 'SF'].map(p => (
                <span key={p} className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold tracking-wide bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-800">{p}</span>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-0.5">Overall rank</div>
            <span className="text-2xl font-bold text-gray-900 dark:text-gray-100 tabular-nums">#{rank}</span>
            <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">of {NAW_RANK.pool}</span>
            {ros && <span className="ml-2 text-xs font-semibold text-green-600 dark:text-green-400">▲{NAW_RANK.now - NAW_RANK.ros} vs to date</span>}
          </div>
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-0.5 inline-flex items-center gap-1">
              Z-score
              <InfoTip
                title="Rest-of-season view"
                body="FG%, FT% and 3P% are replaced by their rest-of-season projections: this season's makes blended with his track record, weighted by attempts. 3PM and PTS follow the projected makes at his current volume. Every other category is unchanged, and the pool's mean and spread stay those of the to-date view, so the two numbers are comparable."
                formula="proj = (makes + prior × K) / (attempts + K)"
              />
            </div>
            <div className={`text-2xl font-bold tabular-nums ${zTone(total, 0.25)}`}>{signed(total)}</div>
            {ros && <div className="text-[11px] text-gray-500 dark:text-gray-400">to date {signed(totalNow)}</div>}
          </div>
        </div>

        <div className="flex items-baseline justify-between mb-2">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200">Category z-scores</h3>
          <span className="text-[11px] text-gray-400 dark:text-gray-500">{periodLabel} · per game · thin mark = the other view</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2">
          {NAW_Z.map(c => (
            <ZBar key={c.cat} label={c.cat} z={ros ? c.ros : c.now} other={ros ? c.now : c.ros} moved={c.now !== c.ros} />
          ))}
        </div>
        <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">
          Only the shooting categories move: FG%, FT% and 3P% regress toward his track record, and 3PM and PTS follow the extra makes.
          Rebounds, assists, steals and blocks stay as they are.
        </p>
      </>)}
    </section>
  )
}
