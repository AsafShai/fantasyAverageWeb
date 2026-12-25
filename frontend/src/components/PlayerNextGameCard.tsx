import { usePersistedState } from '../hooks/usePersistedState'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { FoldTitle } from './FoldTitle'
import { nextGameTitle, projectionLine } from '../utils/nextGameFormat'
import { minutesNote, useNextGameProjection } from '../hooks/useNextGameProjection'
import { Card, Heading, Button, Checkbox, Table } from '../ui'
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
  const { loading, projection } = useNextGameProjection(playerId, { wholeMinutes: false })
  const [integerMode, setIntegerMode] = usePersistedState('playerProjection.integerMode', true)
  if (loading) return <Skeleton />
  if (!projection) return null

  const { data, minutes, stats, setMinutes: onSlider, reset: resetToDefault } = projection
  const isAdjusted = Math.round(minutes) !== Math.round(data.default_minutes)
  const { fg, ft, fgm, fga, ftm, fta, value: val } = projectionLine(stats, integerMode)
  const { when } = nextGameTitle(data)
  const note = minutesNote(data)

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

      {note && <p className="mb-2 flex items-center gap-1.5 text-xs text-muted"><span aria-hidden="true" className="size-2 rounded-full bg-warning-solid" />{note}</p>}

      <Table aria-label="Projection" size="own" head="own" className="w-full text-xs">
        <thead>
          <tr className="text-muted">
            <th scope="col" className="hidden sm:table-cell text-left font-medium pr-2 pb-1.5"><span className="sr-only">Game</span></th>
            <th scope="col" className="px-1 pb-1.5 font-medium">MIN</th>
            <th scope="col" className="hidden sm:table-cell px-1 pb-1.5 font-medium">FGM</th>
            <th scope="col" className="hidden sm:table-cell px-1 pb-1.5 font-medium">FGA</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">FG%</th>
            <th scope="col" className="hidden sm:table-cell px-1 pb-1.5 font-medium">FTM</th>
            <th scope="col" className="hidden sm:table-cell px-1 pb-1.5 font-medium">FTA</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">FT%</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">3PM</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">REB</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">AST</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">STL</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">BLK</th>
            <th scope="col" className="px-1 pb-1.5 font-medium">PTS</th>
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
      </Table>
      </>)}
    </Card>
  )
}

export default PlayerNextGameCard
