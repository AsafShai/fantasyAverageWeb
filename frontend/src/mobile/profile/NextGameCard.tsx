import { useSectionOpen } from '../../hooks/useSectionOpen'
import { usePersistedState } from '../../hooks/usePersistedState'
import { nextGameTitle, projectionLine } from '../../utils/nextGameFormat'
import { minutesNote, useNextGameProjection } from '../../hooks/useNextGameProjection'
import { PhoneCard, MinutesStepper, Checkbox, PhoneTable } from '../../ui'

/**
 * Next-game projection on a phone: the desktop card's line (status dot,
 * matchup and date, Integer projections) with the minutes stepper instead of
 * the slider. Same rules for when there is no block at all, and the same
 * re-predict call when minutes change (shared with the player sheet).
 */
export default function NextGameCard({ playerId, playerName }: { playerId: string; playerName: string }) {
  const [open, toggle] = useSectionOpen('next-game')
  const { loading, projection } = useNextGameProjection(playerId, { wholeMinutes: true })
  // same remembered setting as the desktop card
  const [integerMode, setIntegerMode] = usePersistedState('playerProjection.integerMode', true)

  if (loading) {
    return (
      <PhoneCard title="Next game" aria-label="Next game projection" fold={{ open, onToggle: toggle }}>
        <div className="mr-pp-skel" aria-hidden="true" />
      </PhoneCard>
    )
  }
  if (!projection) return null

  const { data, minutes, defaultMinutes, stats: shown, setMinutes } = projection
  const { fg, ft, value: val } = projectionLine(shown, integerMode)
  const { vs, when } = nextGameTitle(data)
  const note = minutesNote(data)
  const dot = data.status === 'green' ? 'mr-pp-dot-g' : data.status === 'amber' ? 'mr-pp-dot-a' : 'mr-pp-dot-r'

  const cols: { k: string; v: string; sub?: string; strong?: boolean }[] = [
    { k: 'MIN', v: String(Math.round(minutes)) },
    { k: 'FG%', v: fg.pct, sub: fg.frac },
    { k: 'FT%', v: ft.pct, sub: ft.frac },
    { k: '3PM', v: val('three_pm') },
    { k: 'REB', v: val('reb') },
    { k: 'AST', v: val('ast') },
    { k: 'STL', v: val('stl') },
    { k: 'BLK', v: val('blk') },
    { k: 'PTS', v: val('pts'), strong: true },
  ]

  return (
    <PhoneCard title="Next game" aria-label="Next game projection" fold={{ open, onToggle: toggle }}>
      <div className="mr-pp-row">
        <span className="mr-pp-proj-badge">Projected</span>
        <span className={`mr-pp-dot ${dot}`} title={data.reason || undefined} aria-label={data.reason || `Status ${data.status}`} role="img" />
        <span className="mr-meta mr-pp-grow" title={data.status === 'amber' ? data.reason : undefined}>
          {when}
        </span>
      </div>
      <div className="mr-pp-row">
        <MinutesStepper value={Math.round(minutes)} defaultValue={defaultMinutes} onChange={setMinutes} playerName={playerName} />
        <label className="mr-pp-check">
          <Checkbox checked={integerMode} onChange={(e) => setIntegerMode(e.target.checked)} />
          Integer projections
        </label>
      </div>
      {note && <p className="mr-meta flex items-center gap-1.5"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-warning-solid" />{note}</p>}
      <PhoneTable className="mr-pp-proj-t" caption={<>Projected line {vs}</>}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.k} scope="col" className="mr-c">
                <span className="mr-th-label">{c.k}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {cols.map((c) => (
              <td key={c.k} className={`mr-c ${c.strong ? 'mr-pp-strong' : ''}`}>
                {c.v}
                {c.sub && <span className="mr-pp-sub">{c.sub}</span>}
              </td>
            ))}
          </tr>
        </tbody>
      </PhoneTable>
    </PhoneCard>
  )
}
