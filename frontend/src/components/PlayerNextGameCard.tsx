import { useEffect, useRef, useState } from 'react'
import { useGetPlayerNextGameProjectionQuery, usePredictProjectionMutation } from '../store/api/fantasyApi'
import { usePersistedState } from '../hooks/usePersistedState'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { FoldTitle } from './FoldTitle'
import { FF_PAST_SLATES } from '../config/featureFlags'
import type { ProjectionStats } from '../types/api'
import { coherentInts } from '../utils/coherentRound'
import { fmtStat, formatGameDate, pctCell, relativeDay } from '../utils/nextGameFormat'
import { Card, Heading, Button, Checkbox } from '../ui'
import { StatusDot } from './StatusDot'

function Skeleton() {
  return (
    <Card className="mt-4 px-3 py-2.5 animate-pulse">
      <div className="flex items-center gap-2 mb-2">
        <div className="h-4 w-16 bg-track rounded" />
        <div className="h-3 w-40 bg-track rounded" />
        <div className="h-3 w-24 bg-track rounded ml-2" />
      </div>
      <div className="h-8 bg-track rounded" />
    </Card>
  )
}

const PlayerNextGameCard = ({ playerId }: { playerId: string }) => {
  const [open, toggle] = useSectionOpen('next-game')
  const { data, isLoading, isError } = useGetPlayerNextGameProjectionQuery(playerId, { skip: !playerId })
  const [predict] = usePredictProjectionMutation()
  const [integerMode, setIntegerMode] = usePersistedState('playerProjection.integerMode', true)
  const [minutes, setMinutes] = useState(0)
  const [stats, setStats] = useState<ProjectionStats | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // Keyed on stable primitives, not the response object — a background
  // revalidation must not wipe an adjusted slider.
  const defaultMinutes = data?.default_minutes ?? 0
  const opponent = data?.opponent ?? null
  const slateKey = `${opponent}|${defaultMinutes}`
  const [syncedSlateKey, setSyncedSlateKey] = useState<string | null>(null)
  if (slateKey !== syncedSlateKey) {
    setSyncedSlateKey(slateKey)
    setMinutes(defaultMinutes)
    setStats(data?.stats ?? null)
  }
  // A slider re-predict still pending from the previous game must not land on this one.
  useEffect(() => () => clearTimeout(timer.current), [slateKey])

  // No line to show = no block at all. Covers every "can't project" case the
  // backend can return: unknown player, insufficient history (<10 games,
  // status 'red'), and no game found at all (brand-new team with no past
  // games either). The unscheduled-fallback line (offseason: shows the
  // team's last played game instead of a real "next" one) is a debug view,
  // gated behind the same flag as the Projections page's past-slates picker.
  if (isLoading) return <Skeleton />
  const hasLine = !!data?.opponent && data.status !== 'red' && !!data.stats
  if (isError || !data || !hasLine) return null
  if (!data.scheduled && !FF_PAST_SLATES) return null

  const onSlider = (v: number) => {
    setMinutes(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const res = await predict({
          player_name: data.player_name, opponent: data.opponent as string,
          is_home: data.is_home, minutes: v,
        }).unwrap()
        setStats(res.stats)
      } catch { /* ignore transient predict errors */ }
    }, 350)
  }

  const resetToDefault = () => {
    clearTimeout(timer.current)
    setMinutes(data.default_minutes)
    setStats(data.stats)
  }

  const isAdjusted = Math.round(minutes) !== Math.round(data.default_minutes)
  const shown = stats ?? data.stats!
  const coherent = integerMode ? coherentInts(shown) : null
  const fg = pctCell(shown.fg_pct, coherent ? coherent.fgm : shown.fgm, coherent ? coherent.fga : shown.fga, integerMode)
  const ft = pctCell(shown.ft_pct, coherent ? coherent.ftm : shown.ftm, coherent ? coherent.fta : shown.fta, integerMode)
  const val = (key: keyof ProjectionStats) =>
    coherent && (key === 'pts' || key === 'three_pm')
      ? String(coherent[key])
      : fmtStat(shown[key] as number, integerMode)
  const fgm = coherent ? String(coherent.fgm) : shown.fgm.toFixed(1)
  const fga = coherent ? String(coherent.fga) : shown.fga.toFixed(1)
  const ftm = coherent ? String(coherent.ftm) : shown.ftm.toFixed(1)
  const fta = coherent ? String(coherent.fta) : shown.fta.toFixed(1)

  const rel = data.game_date ? relativeDay(data.game_date) : null
  const dateLabel = data.game_date ? ` · ${formatGameDate(data.game_date)}${rel ? ` (${rel})` : ''}` : ''
  const when = data.scheduled
    ? `Next game: ${data.is_home ? 'vs' : '@'} ${data.opponent}${dateLabel}`
    : `Next game unavailable — showing ${data.is_home ? 'vs' : '@'} ${data.opponent}${dateLabel} (last played, debug)`

  return (
    <Card className="mt-4 px-4 py-3.5">
      <Heading size="base" className={open ? 'mb-2' : ''}>
        <FoldTitle open={open} onToggle={toggle}>Next game</FoldTitle>
      </Heading>
      {open && (<>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 mb-3">
        <span className="inline-flex items-center text-4xs font-bold uppercase tracking-wide text-link-strong bg-chip-blue border border-line-blue-strong rounded px-1.5 py-0.5">
          Projected
        </span>
        <StatusDot status={data.status} reason={data.reason} />
        <span className="text-xs text-ink-4" title={data.status === 'amber' ? data.reason : undefined}>
          {when}
        </span>

        <span className="flex items-center gap-1.5 ml-2">
          <span className="text-2xs text-muted">MIN</span>
          <input
            type="range" min={0} max={48} step={1} value={Math.round(minutes)}
            onChange={(e) => onSlider(Number(e.target.value))}
            className="w-24 sm:w-36 h-1 accent-accent"
            aria-label="Projected minutes"
          />
          <span className="tabular-nums w-6 text-right text-xs font-semibold text-ink">{Math.round(minutes)}</span>
          <Button size="bare"
            onClick={resetToDefault}
            title={`Reset to default (${Math.round(data.default_minutes)} min)`}
            className={`rounded text-2xs leading-none px-1.5 py-1 text-muted ${isAdjusted ? '' : 'invisible'}`}
          >
            ↺
          </Button>
        </span>

        <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-4 cursor-pointer select-none">
          <Checkbox checked={integerMode} onChange={(e) => setIntegerMode(e.target.checked)} className="accent-accent" />
          Integer projections
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-muted">
              <th className="hidden sm:table-cell text-left font-medium pr-2 pb-1.5"></th>
              <th className="px-1 pb-1.5 font-medium">MIN</th>
              <th className="hidden sm:table-cell px-1 pb-1.5 font-medium">FGM</th>
              <th className="hidden sm:table-cell px-1 pb-1.5 font-medium">FGA</th>
              <th className="px-1 pb-1.5 font-medium">FG%</th>
              <th className="hidden sm:table-cell px-1 pb-1.5 font-medium">FTM</th>
              <th className="hidden sm:table-cell px-1 pb-1.5 font-medium">FTA</th>
              <th className="px-1 pb-1.5 font-medium">FT%</th>
              <th className="px-1 pb-1.5 font-medium">3PM</th>
              <th className="px-1 pb-1.5 font-medium">REB</th>
              <th className="px-1 pb-1.5 font-medium">AST</th>
              <th className="px-1 pb-1.5 font-medium">STL</th>
              <th className="px-1 pb-1.5 font-medium">BLK</th>
              <th className="px-1 pb-1.5 font-medium">PTS</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-selected rounded">
              <td className="hidden sm:table-cell text-left font-semibold text-ink-3 pr-2 py-2 whitespace-nowrap">
                Projected {data.is_home ? 'vs' : '@'} {data.opponent}
              </td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{Math.round(minutes)}</td>
              <td className="hidden sm:table-cell px-1 py-2 text-center tabular-nums font-semibold">{fgm}</td>
              <td className="hidden sm:table-cell px-1 py-2 text-center tabular-nums font-semibold">{fga}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">
                {fg.pct}
                {fg.frac && <span className="sm:hidden block text-4xs font-normal text-faint">{fg.frac}</span>}
              </td>
              <td className="hidden sm:table-cell px-1 py-2 text-center tabular-nums font-semibold">{ftm}</td>
              <td className="hidden sm:table-cell px-1 py-2 text-center tabular-nums font-semibold">{fta}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">
                {ft.pct}
                {ft.frac && <span className="sm:hidden block text-4xs font-normal text-faint">{ft.frac}</span>}
              </td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('three_pm')}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('reb')}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('ast')}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('stl')}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('blk')}</td>
              <td className="px-1 py-2 text-center tabular-nums font-semibold">{val('pts')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      </>)}
    </Card>
  )
}

export default PlayerNextGameCard
