import { fantasyTeamOptionLabel, leadWithMyTeam } from '../../myTeam/display'
import { valueTag, type ScoredPick, type buildDraftBoard } from '../../utils/draftReport'
import { ReportDiff, ReportPlayer, ReportSection, ReportSelect, ReportVerdict } from './DraftReportUi'

export type DraftSortCol = 'pick' | 'diff' | 'valueRank'

export function DraftMovers({ picks, rising }: { picks: ScoredPick[]; rising: boolean }) {
  const title = rising ? 'Biggest Risers' : 'Biggest Fallers'
  return (
    <ReportSection id={rising ? 'risers' : 'fallers'} title={title} description={rising ? 'Picks that most outperformed their draft slot.' : 'Ranked picks that most underperformed their slot.'}>
      <ol className="dr-movers">
        {picks.map(p => (
          <li key={p.pick}>
            <div className="dr-mover-player">
              <ReportPlayer player={p} size={36} />
              <div className="dr-meta">{p.team_name} <span aria-hidden="true">·</span> Pick #{p.pick} → {valueTag(p)}</div>
            </div>
            <div className="dr-mover-value">
              <ReportDiff value={p.diff} />
              <ReportVerdict badge={p.badge} />
            </div>
          </li>
        ))}
      </ol>
    </ReportSection>
  )
}

export function DraftAllPicks({ picks, teams, myTeamId, sortCol, sortAsc, onSort, teamFilter, onTeamFilterChange, sheet }: {
  picks: ScoredPick[]
  teams: ReturnType<typeof buildDraftBoard>['teams']
  myTeamId: number | null
  sortCol: DraftSortCol
  sortAsc: boolean
  onSort: (col: DraftSortCol) => void
  teamFilter: number | null
  onTeamFilterChange: (value: number | null) => void
  sheet: boolean
}) {
  const teamOptions = [
    { value: '', label: 'All teams' },
    ...leadWithMyTeam(teams, myTeamId).map(t => ({
      value: String(t.team_id),
      label: fantasyTeamOptionLabel(t.team_name, t.team_id === myTeamId),
    })),
  ]

  const sortable = (col: DraftSortCol, label: string) => (
    <th scope="col" className="dr-num" aria-sort={sortCol === col ? sortAsc ? 'ascending' : 'descending' : undefined}>
      <button className="dr-sort" type="button" onClick={() => onSort(col)}>
        {label}<span aria-hidden="true">{sortCol === col ? sortAsc ? '↑' : '↓' : '↕'}</span>
      </button>
    </th>
  )

  return (
    <ReportSection
      id="all-picks"
      title="All Picks"
      description={`${picks.length} ${picks.length === 1 ? 'pick' : 'picks'} · Sort by pick, value or rank change.`}
      action={<ReportSelect id="draft-team" label="Team" options={teamOptions} value={teamFilter === null ? '' : String(teamFilter)} onChange={v => onTeamFilterChange(v ? Number(v) : null)} sheet={sheet} />}
    >
      <div className="dr-scroll dr-picks-scroll" role="region" aria-label="Scrollable all picks" tabIndex={0}>
        <table className="dr-table dr-picks-table">
          <caption className="sr-only">All picks</caption>
          <thead>
            <tr>
              <th scope="col" className="dr-pin">Player</th>
              {sortable('pick', 'Pick')}
              <th scope="col" className="dr-num">Rd</th>
              <th scope="col">Team</th>
              <th scope="col" className="dr-num">GP</th>
              <th scope="col" className="dr-num">MPG</th>
              <th scope="col" className="dr-num">zTotal</th>
              {sortable('valueRank', 'Value')}
              {sortable('diff', 'Diff')}
              <th scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {picks.map(p => (
              <tr key={p.pick} data-mine={p.team_id === myTeamId || undefined}>
                <th scope="row" className="dr-pin"><ReportPlayer player={p} size={28} /></th>
                <td className="dr-num">#{p.pick}</td>
                <td className="dr-num">{p.round}</td>
                <td className="dr-picks-team">{p.team_name}</td>
                <td className="dr-num">{p.gp ?? '—'}</td>
                <td className="dr-num">{p.mpg?.toFixed(1) ?? '—'}</td>
                <td className="dr-num">{p.totalZ?.toFixed(2) ?? '—'}</td>
                <td className="dr-num">{valueTag(p)}</td>
                <td className="dr-num"><ReportDiff value={p.diff} /></td>
                <td><ReportVerdict badge={p.badge} /></td>
              </tr>
            ))}
            {!picks.length && <tr><td className="dr-empty" colSpan={10}>No picks match this team.</td></tr>}
          </tbody>
        </table>
      </div>
    </ReportSection>
  )
}
