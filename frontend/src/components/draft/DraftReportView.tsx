import { REPORT_MIN_GP, type buildDraftBoard, type ScoredPick, type TeamDiff } from '../../utils/draftReport'
import { useMobileRedesign } from '../../mobile/flag'
import { Segmented } from '../../ui'
import { useMyTeam } from '../../context/MyTeamContext'
import DraftReportBoard from './DraftReportBoard'
import { DraftAllPicks, DraftMovers, type DraftSortCol } from './DraftReportPicks'
import DraftTeamValue from './DraftTeamValue'
import { WeightedMark } from '../WeightedMark'
import './draftReport.css'

const MODES = [
  { value: 'totals', label: 'Totals' },
  { value: 'per_game', label: 'Per Game' },
] as const
type Mode = (typeof MODES)[number]['value']

interface Props {
  calcMode: Mode
  onCalcModeChange: (mode: Mode) => void
  board: ReturnType<typeof buildDraftBoard>
  totalPicks: number
  showHeat: boolean
  showInsights: boolean
  teamDiffs: TeamDiff[]
  teamDiffTopN: number | null
  onTeamDiffTopNChange: (n: number | null) => void
  steals: ScoredPick[]
  busts: ScoredPick[]
  picks: ScoredPick[]
  sortCol: DraftSortCol
  sortAsc: boolean
  onSort: (col: DraftSortCol) => void
  teamFilter: number | null
  onTeamFilterChange: (id: number | null) => void
}

export default function DraftReportView(props: Props) {
  const { myTeamId } = useMyTeam()
  const sheet = useMobileRedesign()
  const { board, showHeat, showInsights, teamDiffs, steals, busts } = props
  return (
    <div className="dr-report">
      <header className="dr-hero">
        <div className="dr-hero-main">
          <div>
            <div className="flex items-center gap-2.5">
              <h1>Draft Report Card</h1>
              <WeightedMark />
            </div>
            <p>See who you drafted and how each pick has performed this season.</p>
          </div>
          <div className="dr-mode">
            <span>Rank by</span>
            <Segmented label="Value calc" options={MODES} value={props.calcMode} onChange={props.onCalcModeChange} className="mr-fit" />
          </div>
        </div>
        <div className="dr-hero-foot">
          <dl className="dr-facts">
            <div><dt>Teams</dt><dd>{board.teams.length}</dd></div>
            <div><dt>Rounds</dt><dd>{board.rounds.length}</dd></div>
            <div><dt>Picks</dt><dd>{props.totalPicks}</dd></div>
          </dl>
          <details className="dr-method">
            <summary>How value is calculated</summary>
            <p>
              Diff is draft pick minus season rank, so positive means the player beat their slot. Ranks use the same
              categories, weights and filters as Player Rankings. Picks under {REPORT_MIN_GP} GP don’t count toward
              team value; zero games shows as DNP.
            </p>
          </details>
        </div>
      </header>
      {props.totalPicks === 0 ? <p className="dr-section dr-empty">No draft picks are available yet.</p> : (
        <>
          <DraftReportBoard board={board} showHeat={showHeat} myTeamId={myTeamId} />
          {showInsights && (
            <>
              <DraftTeamValue
                teams={teamDiffs}
                rounds={board.rounds.map(r => r.number)}
                topN={props.teamDiffTopN}
                onTopNChange={props.onTeamDiffTopNChange}
                myTeamId={myTeamId}
                sheet={sheet}
              />
              {(steals.length > 0 || busts.length > 0) && (
                <div className="dr-mover-grid" data-paired={steals.length > 0 && busts.length > 0 || undefined}>
                  {steals.length > 0 && <DraftMovers picks={steals} rising />}
                  {busts.length > 0 && <DraftMovers picks={busts} rising={false} />}
                </div>
              )}
            </>
          )}
          <DraftAllPicks {...props} teams={board.teams} myTeamId={myTeamId} sheet={sheet} />
        </>
      )}
    </div>
  )
}
