import { FoldTitle } from './FoldTitle'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { Link } from 'react-router'
import InfoTip from './InfoTip'
import { CATEGORY_LABELS, type PlayerRankSummary, type RankingCategory } from '../utils/playerRankings'
import { Card, Heading } from '../ui'
import { WeightedMark } from './WeightedMark'

// Bars saturate at ±Z_CAP so one outlier category doesn't flatten the rest.
const Z_CAP = 2.5

function zTone(z: number, neutralBand = 0.5): string {
  if (z >= neutralBand) return 'text-success'
  if (z <= -neutralBand) return 'text-danger'
  return 'text-ink-4'
}

function signed(z: number): string {
  return `${z >= 0 ? '+' : ''}${z.toFixed(2)}`
}

function ZBar({ label, z, ariaLabel, punted = false }: { label: string; z: number; ariaLabel: string; punted?: boolean }) {
  const width = (Math.min(Math.abs(z), Z_CAP) / Z_CAP) * 50
  const positive = z >= 0
  return (
    <div className={`flex items-center gap-2 sm:gap-3 ${punted ? 'opacity-40' : ''}`} role="img" aria-label={ariaLabel}>
      <span className="w-10 shrink-0 text-xs font-semibold text-ink-4">{label}</span>
      <div className="relative flex-1 h-2.5 rounded-full bg-sunken-2" aria-hidden="true">
        <div className="absolute inset-y-0 left-1/2 w-px bg-track-3" />
        <div
          className={`absolute inset-y-0 rounded-full ${positive ? 'bg-success-solid/80' : 'bg-danger-solid/80'}`}
          style={positive ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
        />
      </div>
      <span className={`w-12 shrink-0 text-right font-mono text-xs tabular-nums ${zTone(z)}`}>{signed(z)}</span>
    </div>
  )
}

interface Props {
  positions: string[]
  summary: PlayerRankSummary | null
  categories: RankingCategory[]
  loading: boolean
  /** The page's time frame the rank and z-score are computed over. */
  periodLabel?: string
  /** The saved category weights, when any differs from 1: the rank and Z follow them. */
  weights?: Record<RankingCategory, number>
}

export default function PlayerFantasyValueCard({ positions, summary, categories, loading, periodLabel = 'Full Season', weights }: Props) {
  const [open, toggle] = useSectionOpen('fantasy-value')
  if (loading) {
    return (
      <Card className="mb-6 animate-pulse p-4 sm:p-6" data-testid="fantasy-value-skeleton">
        <div className="h-5 w-40 bg-track rounded mb-4" />
        <div className="grid grid-cols-3 gap-3 mb-5">
          {[0, 1, 2].map(i => <div key={i} className="h-16 bg-track rounded-lg" />)}
        </div>
        <div className="space-y-2">
          {[0, 1, 2, 3].map(i => <div key={i} className="h-3 bg-track rounded" />)}
        </div>
      </Card>
    )
  }

  const realPositions = positions.filter(p => p && p !== 'Unknown')
  const ranked = summary?.rank != null

  return (
    <Card as="section" aria-labelledby="fantasy-value-heading" className="mb-6 p-4 sm:p-6">
      <div className={`flex flex-wrap items-center justify-between gap-2 ${open ? 'mb-4' : ''}`}>
        <div className="flex items-center gap-2.5">
          <Heading id="fantasy-value-heading" className="sm:text-2xl">
            <FoldTitle open={open} onToggle={toggle}>
              Fantasy Value <span className="text-base font-normal text-muted">· {periodLabel}</span>
            </FoldTitle>
          </Heading>
          <WeightedMark />
        </div>
        {open && <Link
          to="/player-rankings"
          className="text-sm text-link hover:underline"
        >
          Full rankings →
        </Link>}
      </div>

      {open && (<>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
        <div className="col-span-2 sm:col-span-1 rounded-lg border border-line bg-sunken px-3 py-2.5">
          <div className="text-xs font-medium text-muted mb-1.5">ESPN eligibility</div>
          {realPositions.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="ESPN position eligibility">
              {realPositions.map(pos => (
                <span
                  key={pos}
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold tracking-wide bg-chip-indigo text-alt-ink border border-line-indigo"
                >
                  {pos}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-sm text-faint">—</span>
          )}
        </div>

        <div className="rounded-lg border border-line bg-sunken px-3 py-2.5">
          <div className="text-xs font-medium text-muted mb-0.5">Overall rank</div>
          {summary ? (
            ranked ? (
              <div data-testid="fantasy-rank">
                <span className="text-2xl font-bold text-ink tabular-nums">#{summary.rank}</span>
                <span className="ml-1 text-xs text-muted">of {summary.poolSize}</span>
              </div>
            ) : (
              <div data-testid="fantasy-rank" className="text-sm font-semibold text-ink-4 pt-1">
                Outside top {summary.poolSize}
              </div>
            )
          ) : (
            <div className="text-2xl font-bold text-faint">—</div>
          )}
          {summary && summary.positionRanks.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted">
              {summary.positionRanks.map(({ position, rank }) => (
                <span key={position} className="whitespace-nowrap">
                  <span className="font-semibold text-ink-3">#{rank}</span> {position}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-line bg-sunken px-3 py-2.5">
          <div className="text-xs font-medium text-muted mb-0.5 inline-flex items-center gap-1">
            Z-score
            <InfoTip
              title="Z-score"
              body="Average of this player's per-category z-scores vs. the ranked pool. 0 is average; higher is better."
              formula={`${periodLabel} · per game · ${weights ? 'your category weights' : 'equal weights'}`}
            />
          </div>
          {summary ? (
            <div data-testid="fantasy-z" className={`text-2xl font-bold tabular-nums ${zTone(summary.totalZ, 0.25)}`}>
              {signed(summary.totalZ)}
            </div>
          ) : (
            <div className="text-2xl font-bold text-faint">—</div>
          )}
        </div>
      </div>

      {summary ? (
        <>
          <div className="flex items-baseline justify-between mb-2">
            <Heading as="h3" size="small" className="font-semibold text-ink-3">Category z-scores</Heading>
            <span className="text-2xs text-faint">{periodLabel} · per game</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2">
            {categories.map(cat => {
              const label = CATEGORY_LABELS[cat] ?? cat
              const z = summary.zScores[cat] ?? 0
              const punted = weights?.[cat] === 0
              return <ZBar key={cat} label={label} z={z} punted={punted} ariaLabel={`${label} z-score ${signed(z)}${punted ? ', punted' : ''}`} />
            })}
          </div>
        </>
      ) : (
        <p className="text-sm text-faint">
          No stats in this time frame, so there's no rank or z-score for this player.
        </p>
      )}
      </>)}
    </Card>
  )
}
