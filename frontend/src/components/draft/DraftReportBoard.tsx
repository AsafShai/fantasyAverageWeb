import { useRef } from 'react'
import { draftBoardTone, HEAT_MIN_SEASON_MONTHS, valueTag, type buildDraftBoard } from '../../utils/draftReport'
import { ReportPlayer, ReportSection } from './DraftReportUi'

const LEGEND = [
  ['above', 'Above slot'],
  ['near', 'Near slot'],
  ['below', 'Below slot'],
  ['unranked', 'Not ranked'],
] as const

export default function DraftReportBoard({ board, showHeat, myTeamId }: {
  board: ReturnType<typeof buildDraftBoard>
  showHeat: boolean
  myTeamId: number | null
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const roundRef = useRef<HTMLTableCellElement>(null)
  const myTeamRef = useRef<HTMLTableCellElement>(null)
  const hasMyTeam = board.teams.some(team => team.team_id === myTeamId)

  const revealMyTeam = () => {
    const scroll = scrollRef.current
    const cell = myTeamRef.current
    if (!scroll || !cell) return
    scroll.scrollLeft += cell.getBoundingClientRect().left - scroll.getBoundingClientRect().left - (roundRef.current?.offsetWidth ?? 0)
    scroll.focus({ preventScroll: true })
  }

  return (
    <ReportSection
      id="board"
      title="Draft Board"
      description="Draft pick → season rank"
      action={hasMyTeam && (
        <button type="button" className="dr-button" onClick={revealMyTeam}>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="8" cy="8" r="5" /><path d="M8 1v3m0 8v3M1 8h3m8 0h3" />
          </svg>
          Jump to my team
        </button>
      )}
    >
      <div className="dr-board-tools">
        {showHeat ? (
          <ul className="dr-legend" aria-label="Draft value legend">
            {LEGEND.map(([tone, label]) => <li key={tone} data-value={tone}><span aria-hidden="true" />{label}</li>)}
          </ul>
        ) : <p>Value heat appears after the first {HEAT_MIN_SEASON_MONTHS} months of the season.</p>}
        <p className="dr-scroll-hint">Scroll for more teams <span aria-hidden="true">→</span></p>
      </div>
      <div className="dr-scroll dr-board-scroll" ref={scrollRef} tabIndex={0} role="region" aria-label="Scrollable draft board">
        <table className="dr-table dr-board">
          <caption className="sr-only">Draft board</caption>
          <thead>
            <tr>
              <th ref={roundRef} scope="col" className="dr-pin dr-round">Round</th>
              {board.teams.map(t => (
                <th
                  key={t.team_id}
                  scope="col"
                  className="dr-board-team"
                  ref={t.team_id === myTeamId ? myTeamRef : undefined}
                  data-mine={t.team_id === myTeamId || undefined}
                >
                  {t.team_name}
                  {t.team_id === myTeamId && <span className="dr-my-team">My team</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board.rounds.map(({ number, picksByTeam }) => (
              <tr key={number}>
                <th scope="row" className="dr-pin dr-round">{number}</th>
                {board.teams.map(t => {
                  const picks = picksByTeam.get(t.team_id)
                  return (
                    <td key={t.team_id}>
                      {picks ? (
                        <div className="dr-board-cell">
                          {picks.map(p => (
                            <div className="dr-board-pick" key={p.pick} data-value={showHeat ? draftBoardTone(p) : undefined}>
                              <ReportPlayer player={p} size={28} />
                              <div className="dr-pick-line">
                                <span>#{p.pick} <span aria-hidden="true">→</span> {p.valueRank === null ? p.badge : valueTag(p)}</span>
                                {p.gp !== null && <span>{p.gp} GP</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : <span className="dr-missing"><span aria-hidden="true">—</span><span className="sr-only">No pick</span></span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ReportSection>
  )
}
