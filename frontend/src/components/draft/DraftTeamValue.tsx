import { Fragment, useRef, useState, type PointerEvent } from 'react'
import type { TeamDiff } from '../../utils/draftReport'
import { ReportDiff, ReportPlayer, ReportSection, ReportSelect, ReportVerdict } from './DraftReportUi'

const HEADERS = ['Team', 'Total Diff', 'Avg Diff', 'Ranked / Picks']

export default function DraftTeamValue({ teams, rounds, topN, onTopNChange, myTeamId, sheet }: {
  teams: TeamDiff[]
  rounds: number[]
  topN: number | null
  onTopNChange: (value: number | null) => void
  myTeamId: number | null
  sheet: boolean
}) {
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const [widths, setWidths] = useState<number[] | null>(null)
  const drag = useRef<{ index: number; x: number; widths: number[] } | null>(null)
  const headerRow = useRef<HTMLTableRowElement>(null)
  const options = [{ value: '', label: 'All picks' }, ...rounds.map(r => ({ value: String(r), label: `Top ${r}` }))]

  const toggle = (id: number) => setExpanded(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const resizeStart = (event: PointerEvent<HTMLSpanElement>, index: number) => {
    if (event.button !== 0 || !headerRow.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { index, x: event.clientX, widths: Array.from(headerRow.current.cells, cell => cell.offsetWidth) }
  }

  const resize = (event: PointerEvent<HTMLSpanElement>) => {
    if (!drag.current) return
    const { index, x, widths: start } = drag.current
    setWidths(start.map((width, i) => i === index ? Math.max(i === 0 ? 132 : 72, width + event.clientX - x) : width))
  }

  return (
    <ReportSection
      id="team-value"
      title="Team Draft Value"
      description="Ranked by average spots gained. Positive means a team beat its draft slots."
      action={<ReportSelect id="draft-team-topn" label="Top picks" options={options} value={topN === null ? '' : String(topN)} onChange={v => onTopNChange(v ? Number(v) : null)} sheet={sheet} />}
    >
      <div className="dr-scroll" role="region" aria-label="Scrollable team draft value" tabIndex={0}>
        <table className="dr-table dr-team-table" style={widths ? { width: widths.reduce((a, b) => a + b, 0), tableLayout: 'fixed' } : undefined}>
          <caption className="sr-only">Team draft value</caption>
          <colgroup>{HEADERS.map((label, i) => <col key={label} style={{ width: widths?.[i] }} />)}</colgroup>
          <thead>
            <tr ref={headerRow}>
              {HEADERS.map((label, i) => (
                <th scope="col" key={label} className={i === 0 ? 'dr-pin' : 'dr-num'}>
                  {label}
                  {i < HEADERS.length - 1 && (
                    <span
                      className="dr-resize"
                      aria-hidden="true"
                      onPointerDown={e => resizeStart(e, i)}
                      onPointerMove={resize}
                      onLostPointerCapture={() => { drag.current = null }}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((team, i) => {
              const detailsId = `dr-excluded-${team.team_id}`
              const open = expanded.has(team.team_id) && team.unranked.length > 0
              const identity = (
                <>
                  <span className="dr-team-rank">{i + 1}</span>
                  <span>{team.team_name}{team.team_id === myTeamId && <span className="dr-my-team">My team</span>}</span>
                </>
              )
              return (
                <Fragment key={team.team_id}>
                  <tr data-mine={team.team_id === myTeamId || undefined}>
                    <th scope="row" className="dr-pin">
                      {team.unranked.length ? (
                        <button className="dr-team-trigger" type="button" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => toggle(team.team_id)}>
                          {identity}<span className="dr-chevron" aria-hidden="true" />
                        </button>
                      ) : <span className="dr-team-trigger">{identity}</span>}
                    </th>
                    <td className="dr-num"><ReportDiff value={team.totalDiff} /></td>
                    <td className="dr-num"><strong><ReportDiff value={team.avgDiff} digits={1} /></strong></td>
                    <td className="dr-num">{team.n}/{team.total}</td>
                  </tr>
                  {open && (
                    <tr className="dr-excluded-row">
                      <td colSpan={4}>
                        <div id={detailsId} className="dr-excluded">
                          <p>Unranked picks · not counted in team value</p>
                          <ul>
                            {team.unranked.map(p => (
                              <li key={p.pick}>
                                <ReportPlayer player={p} size={26} />
                                <ReportVerdict badge={p.badge} />
                                <span className="dr-meta">#{p.pick} · {p.gp ?? '—'} GP</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {!teams.length && <tr><td colSpan={4} className="dr-empty">No ranked picks in this selection.</td></tr>}
          </tbody>
        </table>
      </div>
    </ReportSection>
  )
}
