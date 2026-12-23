import { useMemo, useState, type ReactNode } from 'react'
import type { LeagueActivity, Pickup } from '../../types/activity'
import { useMyTeam } from '../../context/MyTeamContext'
import { usePersistedState } from '../../hooks/usePersistedState'
import { usePlayerRanks } from '../../hooks/usePlayerRanks'
import { Segmented } from '../../mobile/ui'
import { fantasyTeamOptionLabel, myTeamRowClass } from '../../myTeam/display'
import { categoryValue, formatCategory, formatDay, type StatMode } from '../../utils/leagueActivity'
import {
  defaultSortDir, filterPickups, pickupOutcome, pickupPeriod, pickupRows, pickupStatus, sortPickups,
  type PickupFilters, type PickupRow, type PickupSort,
} from '../../utils/pickups'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { signedZ, zTone } from './stintValue'
import { teamAbbrev, teamLookup, teamName } from './teams'
import '../draft/faReport.css'
import './pickups.css'

const PAGE = 100
const KIND = { waiver: 'Waiver claim', add: 'Free-agent add' } as const
const WHICH = [{ value: 'last', label: 'Last pickup' }, { value: 'every', label: 'Every pickup' }] as const
const MODES = [{ value: 'per_game', label: 'Per Game' }, { value: 'totals', label: 'Totals' }] as const
const STATUSES = [
  { value: 'all', label: 'All' },
  { value: 'kept', label: 'Still there' },
  { value: 'traded', label: 'Traded' },
  { value: 'released', label: 'Released' },
] as const
const MIN_GAMES = [0, 1, 3, 5, 10]
const DEFAULT_FILTERS: Omit<PickupFilters, 'which'> = { status: 'all', teamId: null, kind: 'all', minGames: 3 }
// Not the rank: it depends on how many players had a game over those dates,
// so a short pickup's rank looks better than it was.
const DEFAULT_SORT: PickupSort = { key: 'z', dir: 'desc' }

interface Column {
  key: string
  label: string
  /** Second line of the header. */
  note?: string
  className: string
  cell: (row: PickupRow) => ReactNode
}

const rankText = (rank: number | null) => (rank === null ? '—' : `#${rank}`)
const zScore = ({ z }: Pickup) => (z === null ? '—' : <span className={zTone(z)}>{signedZ(z)}</span>)

/** Every free-agent add and waiver claim, and how the player did for the team
 *  that made it. Shares the look of the Undrafted Report. */
export default function Pickups({ activity, categories }: { activity: LeagueActivity; categories: string[] }) {
  const { isMyTeam } = useMyTeam()
  const { players, ranks } = usePlayerRanks()
  const [which, setWhich] = usePersistedState<PickupFilters['which']>('activity.pickups.which', 'last')
  const [mode, setMode] = usePersistedState<StatMode>('activity.pickups.statMode', 'per_game')
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [shown, setShown] = useState(PAGE)

  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const proTeams = useMemo(() => new Map(players.map(p => [p.player_id, p.pro_team])), [players])
  const all = useMemo(() => pickupRows(activity.pickups ?? [], ranks), [activity.pickups, ranks])
  const beforeStatus = useMemo(() => filterPickups(all, { ...filters, which }), [all, filters, which])
  const rows = useMemo(() => {
    const kept = beforeStatus.filter(r => filters.status === 'all' || pickupStatus(r.pickup.exit) === filters.status)
    return sortPickups(kept, sort, mode, id => teamName(teams, id))
  }, [beforeStatus, filters.status, sort, mode, teams])

  const update = (patch: Partial<typeof filters>) => {
    setFilters(f => ({ ...f, ...patch }))
    setShown(PAGE)
  }
  const sortBy = (key: string) => {
    setSort(s => ({ key, dir: s.key === key ? (s.dir === 'asc' ? 'desc' : 'asc') : defaultSortDir(key) }))
    setShown(PAGE)
  }
  const statusCount = (status: PickupFilters['status']) =>
    status === 'all' ? beforeStatus.length : beforeStatus.filter(r => pickupStatus(r.pickup.exit) === status).length

  const stat = (p: Pickup, cat: string) => formatCategory(categoryValue({ gp: p.games_played, totals: p.totals }, cat, mode), cat, mode)
  const cameFrom = (p: Pickup) => p.from_team_id === null ? 'Not on a team before' : `Previously on ${teamAbbrev(teams, p.from_team_id)}`
  const team = (id: number) => <span className="far-pickup-team">{teamName(teams, id)}</span>
  const nowWith = (p: Pickup) => p.now_team_id === null
    ? <span className="far-status" data-status="free">Free agent</span>
    : team(p.now_team_id)
  const player = ({ pickup: p, count }: PickupRow) => (
    <PlayerNameLink name={p.name} playerId={p.player_id} className="far-player">
      <PlayerHeadshot key={p.player_id} playerId={p.player_id} size={36} />
      <span className="far-player-label">
        <strong>{p.name}</strong>
        <span>{[proTeams.get(p.player_id), count > 1 && `${count} pickups`].filter(Boolean).join(' · ')}</span>
      </span>
    </PlayerNameLink>
  )

  const columns: Column[] = [
    { key: 'rank', label: 'Rank', note: 'with team', className: 'pk-mid pk-period', cell: ({ pickup: p }) => <><span className="far-rank">{rankText(p.rank)}</span><small>{pickupPeriod(p)}</small></> },
    { key: 'z', label: 'Z-score', note: 'with team', className: 'pk-mid pk-z', cell: ({ pickup: p }) => zScore(p) },
    { key: 'season', label: 'Season rank', className: 'pk-mid', cell: r => rankText(r.seasonRank) },
    { key: 'name', label: 'Player', className: 'pk-player', cell: player },
    { key: 'date', label: 'Pickup', className: 'pk-nowrap', cell: ({ pickup: p }) => <>{formatDay(p.start)}<small>{KIND[p.kind]}</small></> },
    { key: 'team', label: 'Picked up by', className: 'pk-team', cell: ({ pickup: p }) => <>{team(p.team_id)}<small>{cameFrom(p)}</small></> },
    { key: 'now', label: 'Now with', className: 'pk-team', cell: ({ pickup: p }) => <>{nowWith(p)}<small>{pickupOutcome(p)}</small></> },
    { key: 'gp', label: 'GP', className: 'pk-num', cell: ({ pickup: p }) => p.games_played },
    ...categories.map(cat => ({ key: cat, label: cat, className: 'pk-num', cell: ({ pickup: p }: PickupRow) => stat(p, cat) })),
  ]
  const sortOptions = [
    ['z', 'Z-score with team'], ['rank', 'Rank with team'], ['season', 'Season rank'], ['date', 'Newest pickup'], ['gp', 'Games played'],
    ...categories.map(cat => [cat, cat]),
  ]
  const visible = rows.slice(0, shown)
  const noun = which === 'every' ? 'pickup' : 'player'

  return (
    <div className="far-report pk">
      <section className="far-leaderboard" aria-labelledby="pickups-title">
        <div className="far-toolbar">
          <div className="far-toolbar-controls">
            <div className="pk-intro">
              <h2 id="pickups-title">Pickups</h2>
              <p>How each player did for the team that picked him up. His rank, z-score and stats count from the pickup until that team traded or released him, or until today if he is still there.</p>
            </div>
            <div className="pk-switches">
              <Segmented label="Which pickups" options={WHICH} value={which} onChange={v => { setWhich(v); setShown(PAGE) }} className="mr-fit" />
              <Segmented label="Stats" options={MODES} value={mode} onChange={setMode} className="mr-fit" />
            </div>
          </div>
          <div className="far-toolbar-controls">
            <div className="far-filters" role="group" aria-label="What happened after">
              {STATUSES.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={filters.status === value} onClick={() => update({ status: value })}>
                  {label} <span>{statusCount(value)}</span>
                </button>
              ))}
            </div>
            <div className="far-pickup-filters">
              <label>
                <span>Pickup team</span>
                <select value={filters.teamId ?? ''} onChange={e => update({ teamId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">All teams</option>
                  {activity.teams.map(t => <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.name, isMyTeam(t.team_id))}</option>)}
                </select>
              </label>
              <label>
                <span>Pickup type</span>
                <select value={filters.kind} onChange={e => update({ kind: e.target.value as PickupFilters['kind'] })}>
                  <option value="all">All pickups</option>
                  <option value="waiver">{KIND.waiver}</option>
                  <option value="add">{KIND.add}</option>
                </select>
              </label>
              <label>
                <span>Min games</span>
                <select value={filters.minGames} onChange={e => update({ minGames: Number(e.target.value) })}>
                  {MIN_GAMES.map(n => <option key={n} value={n}>{n === 0 ? 'Any' : `${n}+`}</option>)}
                </select>
              </label>
              <label className="pk-sort">
                <span>Sort by</span>
                <select value={sort.key} onChange={e => { setSort({ key: e.target.value, dir: defaultSortDir(e.target.value) }); setShown(PAGE) }}>
                  {sortOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <span className="far-result-count" role="status">{rows.length} {rows.length === 1 ? noun : `${noun}s`}</span>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="far-empty">
            <h3>{all.length === 0 ? 'No pickups yet' : 'No pickups match'}</h3>
            <p>{all.length === 0 ? 'Free-agent adds and waiver claims show up here.' : 'Try another team, type or number of games.'}</p>
            {all.length > 0 && <button type="button" onClick={() => update({ ...DEFAULT_FILTERS, minGames: 0 })}>Clear filters</button>}
          </div>
        ) : (
          <>
            <div className="far-desktop" role="region" aria-label="Pickups table" tabIndex={0}>
              <table className="far-table">
                <thead>
                  <tr>
                    {columns.map(c => (
                      <th key={c.key} scope="col" className={c.className} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                        <button type="button" onClick={() => sortBy(c.key)}>
                          {c.label}{sort.key === c.key && <span aria-hidden="true">{sort.dir === 'asc' ? ' ↑' : ' ↓'}</span>}
                          {c.note && <> <small>{c.note}</small></>}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(row => (
                    <tr key={row.key} className={myTeamRowClass(isMyTeam(row.pickup.team_id))}>
                      {columns.map(c => <td key={c.key} className={c.className}>{c.cell(row)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="far-mobile-list" aria-label="Pickups">
              {visible.map(row => {
                const p = row.pickup
                return (
                  <li key={row.key} className={`far-mobile-player ${myTeamRowClass(isMyTeam(p.team_id))}`}>
                    <div className="far-player-line">
                      {player(row)}
                      <div className="pk-rank">
                        <span>Rank with {teamAbbrev(teams, p.team_id)}</span>
                        <span className="far-rank">{rankText(p.rank)}</span>
                        <span>{pickupPeriod(p)}</span>
                      </div>
                    </div>
                    <div className="far-mobile-stats">
                      <dl>
                        <div><dt>Z-score with {teamAbbrev(teams, p.team_id)}</dt><dd>{zScore(p)}</dd></div>
                        <div><dt>GP</dt><dd>{p.games_played}</dd></div>
                        <div><dt>Season rank</dt><dd>{rankText(row.seasonRank)}</dd></div>
                      </dl>
                    </div>
                    {p.games_played > 0 && (
                      <dl className="pk-stats">
                        {categories.map(cat => <div key={cat}><dt>{cat}</dt><dd>{stat(p, cat)}</dd></div>)}
                      </dl>
                    )}
                    <div className="far-mobile-pickup">
                      <span className="far-pickup-label">{which === 'every' ? 'Pickup' : 'Last pickup'}</span>
                      {team(p.team_id)}
                      <span className="far-pickup-meta">{formatDay(p.start)} · {KIND[p.kind]} · {cameFrom(p)}</span>
                      <span className="far-pickup-label">Now with</span>
                      <span>{nowWith(p)}</span>
                      <span className="far-pickup-meta">{pickupOutcome(p)}</span>
                    </div>
                  </li>
                )
              })}
            </ul>

            {rows.length > shown && (
              <button type="button" className="pk-more" onClick={() => setShown(n => n + PAGE)}>
                Show {Math.min(PAGE, rows.length - shown)} more
              </button>
            )}
          </>
        )}
      </section>
    </div>
  )
}
