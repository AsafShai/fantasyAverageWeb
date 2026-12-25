import { YourWeightsTag } from '../playerRankings/YourWeightsTag'
import { DEFAULT_CATEGORIES } from '../../utils/playerRankings'
import { useMyTeam } from '../../context/MyTeamContext'
import { Segmented, Table } from '../../ui'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { REPORT_MIN_GP } from '../../utils/draftReport'
import {
  FA_REPORT_MAX_SEASON_RANK,
  FA_REPORT_STATUS_ON_TEAM,
  FA_REPORT_STATUS_WAIVERS,
  faReportCurrentStatus,
  formatFaPickupDate,
  type FaReportRow,
  type LastFaPickup,
  type SincePickup,
} from '../../utils/faReport'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import './faReport.css'

const MODES = [
  { value: 'per_game', label: 'Per Game' },
  { value: 'totals', label: 'Totals' },
] as const

const PICKUP_TYPES = { waiver: 'Waiver claim', add: 'Free-agent add' } as const

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'available', label: 'Available' },
  { value: 'rostered', label: 'Rostered' },
] as const

type Mode = (typeof MODES)[number]['value']
export type FaStatusFilter = (typeof FILTERS)[number]['value']
export type FaPickupFilter = { teamId: number | null; kind: LastFaPickup['kind'] | 'all' }

interface Props {
  calcMode: Mode
  onCalcModeChange: (mode: Mode) => void
  statusFilter: FaStatusFilter
  onStatusChange: (filter: FaStatusFilter) => void
  pickupFilter: FaPickupFilter
  onPickupFilterChange: (filter: FaPickupFilter) => void
  pickupTeams: [number, string][]
  counts: Record<FaStatusFilter, number>
  history: 'loading' | 'ready' | 'unavailable'
  rows: FaReportRow[]
}

const rank = (row: FaReportRow) => row.valueRank === null ? '—' : `#${row.valueRank}`
const zScore = (row: FaReportRow) => row.totalZ?.toFixed(2) ?? '—'

export default function FaReportView(props: Props) {
  const { isMyTeam } = useMyTeam()
  const { calcMode, onCalcModeChange, statusFilter, onStatusChange,
    pickupFilter, onPickupFilterChange, pickupTeams, counts, history, rows } = props
  const isFiltered = statusFilter !== 'all' || pickupFilter.teamId !== null || pickupFilter.kind !== 'all'
  const resultCount = `${rows.length} ${rows.length === 1 ? 'player' : 'players'}`

  const clearFilters = () => {
    onStatusChange('all')
    onPickupFilterChange({ teamId: null, kind: 'all' })
  }

  return (
    <div className="far-report">
      <header className="far-hero">
        <div>
          <h1>Undrafted Report</h1>
          <p>Find the season’s best undrafted players and see who’s still available.</p>
          <YourWeightsTag categories={DEFAULT_CATEGORIES} />
        </div>
        <div className="far-mode">
          <span>Z-score</span>
          <Segmented label="Z-score calculation" options={MODES} value={calcMode} onChange={onCalcModeChange} className="mr-fit" />
        </div>
        <details className="far-method">
          <summary>How rankings work</summary>
          <p>
            This report shows undrafted players with at least {REPORT_MIN_GP} games played and a top-{FA_REPORT_MAX_SEASON_RANK} season rank.
            Ranks compare each player with the full pool of players with at least 1 GP, using eight categories and your category weights from Settings.
          </p>
          <p>
            For rostered players, “Since pickup” covers the games since their current team picked them up:
            a per-game z-score and the rank it would have among all players over the same dates.
            Players traded after their last pickup are marked “Traded since pickup”.
          </p>
        </details>
      </header>

      <section className="far-leaderboard" aria-labelledby="fa-rankings">
        <div className="far-toolbar">
          <h2 id="fa-rankings">Undrafted Rankings</h2>
          <div className="far-toolbar-controls">
            <div className="far-filters" role="group" aria-label="Roster status">
              {FILTERS.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => onStatusChange(value)}>
                  {label} <span>{counts[value]}</span>
                </button>
              ))}
            </div>
            <div className="far-pickup-filters" role="group" aria-label="Last pickup filters">
              <label>
                <span>Pickup team</span>
                <select
                  disabled={history !== 'ready'}
                  value={pickupFilter.teamId ?? ''}
                  onChange={e => onPickupFilterChange({ ...pickupFilter, teamId: e.target.value === '' ? null : Number(e.target.value) })}
                >
                  <option value="">All teams</option>
                  {pickupTeams.map(([id, name]) => <option key={id} value={id}>{fantasyTeamOptionLabel(name, isMyTeam(id))}</option>)}
                </select>
              </label>
              <label>
                <span>Pickup type</span>
                <select
                  disabled={history !== 'ready'}
                  value={pickupFilter.kind}
                  onChange={e => onPickupFilterChange({ ...pickupFilter, kind: e.target.value as FaPickupFilter['kind'] })}
                >
                  <option value="all">All pickups</option>
                  <option value="waiver">{PICKUP_TYPES.waiver}</option>
                  <option value="add">{PICKUP_TYPES.add}</option>
                </select>
              </label>
            </div>
            <span className="far-result-count" role="status">{resultCount}{isFiltered && ` of ${counts.all}`}</span>
          </div>
        </div>

        {history !== 'ready' && (
          <p className="far-notice" data-unavailable={history === 'unavailable' || undefined} role="status">
            {history === 'loading' ? 'Loading pickup history…' : 'Pickup history is unavailable. Season ranks and roster status are still shown.'}
          </p>
        )}

        {rows.length === 0 ? (
          <div className="far-empty">
            <h3>{isFiltered ? 'No players match' : 'No qualifying players yet'}</h3>
            <p>{isFiltered ? 'Change or clear your filters to see more players.' : 'Undrafted players appear here once they meet the games played and rank requirements.'}</p>
            {isFiltered && <button type="button" onClick={clearFilters}>Clear filters</button>}
          </div>
        ) : (
          <>
            <Table size="own" head="own" className="far-table" caption="Undrafted player rankings" box={{ role: 'region', 'aria-label': 'Scrollable undrafted rankings', tabIndex: 0 }} boxClassName="far-desktop">
              <thead>
                <tr>
                  <th scope="col" data-col="valueRank" aria-sort="ascending">Season rank <span aria-hidden="true">↑</span></th>
                  <th scope="col">Player</th>
                  <th scope="col">Status</th>
                  <th scope="col" data-col="gp">GP</th>
                  <th scope="col" data-col="zTotal">Z-score</th>
                  <th scope="col">Last pickup</th>
                  <th scope="col">Picked up by</th>
                  <th scope="col">Since pickup</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.player_id ?? row.player_name}>
                    <td data-col="valueRank"><span className="far-rank">{rank(row)}</span></td>
                    <th scope="row"><PlayerIdentity row={row} /></th>
                    <td><RosterStatus row={row} /></td>
                    <td data-col="gp">{row.gp}</td>
                    <td data-col="zTotal">{zScore(row)}</td>
                    <td className="far-pickup-date">{row.lastFaPickup ? <><PickupDate pickup={row.lastFaPickup} /><span>{PICKUP_TYPES[row.lastFaPickup.kind]}</span></> : '—'}</td>
                    <td>{row.lastFaPickup ? <PickupTeam pickup={row.lastFaPickup} mine={isMyTeam(row.lastFaPickup.team_id)} /> : '—'}</td>
                    <td><SincePickupCell row={row} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <ul className="far-mobile-list" aria-label="Undrafted player rankings">
              {rows.map(row => (
                <li key={row.player_id ?? row.player_name} className="far-mobile-player">
                  <div className="far-player-line">
                    <PlayerIdentity row={row} />
                    <span className="far-rank"><span className="sr-only">Season rank </span>{rank(row)}</span>
                  </div>
                  <div className="far-mobile-stats">
                    <RosterStatus row={row} />
                    <dl>
                      <div><dt>GP</dt><dd>{row.gp}</dd></div>
                      <div><dt>Z-score</dt><dd>{zScore(row)}</dd></div>
                    </dl>
                  </div>
                  {row.lastFaPickup && (
                    <div className="far-mobile-pickup">
                      <span className="far-pickup-label">Last pickup</span>
                      <PickupTeam pickup={row.lastFaPickup} mine={isMyTeam(row.lastFaPickup.team_id)} />
                      <span className="far-pickup-meta"><PickupDate pickup={row.lastFaPickup} /> <span aria-hidden="true">·</span> {PICKUP_TYPES[row.lastFaPickup.kind]}</span>
                      {(row.sincePickup || row.tradedSincePickup) && (
                        <>
                          <span className="far-pickup-label">Since pickup</span>
                          <SincePickupCell row={row} />
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}

function PlayerIdentity({ row }: { row: FaReportRow }) {
  const playerId = row.player_id && row.player_id > 0 ? row.player_id : undefined
  const initials = row.player_name.trim().split(/\s+/, 2).map(part => part[0] ?? '').join('').toUpperCase()
  return (
    <PlayerNameLink name={row.player_name} playerId={playerId} className="far-player">
      <PlayerHeadshot key={playerId} playerId={playerId} size={36} fallback={initials} />
      <span className="far-player-label">
        <strong>{row.player_name}</strong>
        {row.pro_team && <> <span>{row.pro_team}</span></>}
      </span>
    </PlayerNameLink>
  )
}

function RosterStatus({ row }: { row: FaReportRow }) {
  const status = faReportCurrentStatus(row)
  const tone = status === FA_REPORT_STATUS_ON_TEAM ? 'rostered' : status === FA_REPORT_STATUS_WAIVERS ? 'waivers' : 'free'
  return <span className="far-status" data-status={tone}>{tone === 'rostered' ? 'Rostered' : tone === 'waivers' ? 'Waivers' : 'Free agent'}</span>
}

function SincePickupCell({ row }: { row: FaReportRow }) {
  if (row.sincePickup) return <SincePickupStats since={row.sincePickup} />
  if (row.tradedSincePickup) return <span className="far-since-note">Traded since pickup</span>
  return <>—</>
}

function SincePickupStats({ since }: { since: SincePickup }) {
  return (
    <dl className="far-since" aria-label="Since pickup, per game">
      <div><dt>GP</dt><dd>{since.gp}</dd></div>
      <div><dt>Z-score</dt><dd>{since.totalZ?.toFixed(2) ?? '—'}</dd></div>
      <div><dt>Rank</dt><dd>{since.rank === null ? '—' : `#${since.rank}`}</dd></div>
    </dl>
  )
}

function PickupDate({ pickup }: { pickup: LastFaPickup }) {
  return <time dateTime={pickup.at}>{formatFaPickupDate(pickup.at)}</time>
}

function PickupTeam({ pickup, mine }: { pickup: LastFaPickup; mine: boolean }) {
  return <span className="far-pickup-team">{pickup.team_name}{mine && <> <span>My team</span></>}</span>
}
