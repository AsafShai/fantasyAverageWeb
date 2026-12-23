import { useMemo, useState } from 'react'
import { useMyTeam } from '../../context/MyTeamContext'
import { useBenchedStars } from '../../hooks/useBenchedStars'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useMobileRedesign } from '../../mobile/flag'
import { Card, InjuryMark } from '../../mobile/ui'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { starsByTeam, type BenchedStar, type BenchedTeam, type BenchPeriod } from '../../utils/benchedStars'
import { injuryBadgeTitle } from '../../utils/injuryBadges'
import { opponentLabel } from '../../utils/nextGame'
import { localClock } from '../boxScores/tipTime'
import { FoldTitle } from '../FoldTitle'
import InjuryBadge from '../InjuryBadge'
import { MyTeamMark } from '../MyTeamMark'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import './benchedStars.css'

const TOPS = [30, 50, 75, 100]
const PERIODS: { value: BenchPeriod; label: string; text: string }[] = [
  { value: 'any', label: 'Season or 30 days', text: 'this season or over the last 30 days' },
  { value: 'season', label: 'Season', text: 'this season' },
  { value: 'month', label: 'Last 30 days', text: 'over the last 30 days' },
]

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
const countStars = (teams: BenchedTeam[]) => teams.reduce((n, t) => n + t.stars.length, 0)

/** Good players left on a fantasy bench tonight, all teams. A heads-up only. */
export default function BenchedStars() {
  const mobile = useMobileRedesign()
  const { benched, isError } = useBenchedStars()
  const { teams: fantasyTeams, myTeamId, isMyTeam } = useMyTeam()
  const [open, setOpen] = usePersistedState('today.benchedStars.open', true)
  const [top, setTop] = usePersistedState('today.benchedStars.top', 50)
  const [period, setPeriod] = usePersistedState<BenchPeriod>('today.benchedStars.period', 'any')
  const [teamId, setTeamId] = useState<number | null>(null)

  const all = useMemo(() => starsByTeam(benched ?? [], top, period, myTeamId), [benched, top, period, myTeamId])
  const teams = teamId === null ? all : all.filter(t => t.teamId === teamId)
  const teamName = (id: number) => fantasyTeams.find(t => t.team_id === id)?.team_name ?? `Team ${id}`

  const total = countStars(all)
  const summary = !benched ? '' : total ? `${plural(total, 'player')} on ${plural(all.length, 'team')} tonight` : 'None tonight'
  const title = <span className="bs-title">Benched stars{!open && <> <small>{summary}</small></>}</span>
  const toggle = () => setOpen(o => !o)

  const body = (
    <div className="bs-body">
      <div className="bs-top">
        <p className="bs-note">
          On the bench with a game tonight: top {top} {PERIODS.find(p => p.value === period)?.text}.
        </p>
        <div className="bs-filters">
          <select aria-label="Fantasy team" value={teamId ?? ''} onChange={e => setTeamId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">All teams ({total})</option>
            {fantasyTeams.map(t => (
              <option key={t.team_id} value={t.team_id}>
                {fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))} ({countStars(all.filter(x => x.teamId === t.team_id))})
              </option>
            ))}
          </select>
          <select aria-label="Rank" value={top} onChange={e => setTop(Number(e.target.value))}>
            {TOPS.map(n => <option key={n} value={n}>Top {n}</option>)}
          </select>
          <select aria-label="Rank period" value={period} onChange={e => setPeriod(e.target.value as BenchPeriod)}>
            {PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
      </div>
      {!benched ? (
        <p className="bs-note bs-empty" role="status">{isError ? 'Tonight’s lineups are not available right now.' : 'Loading lineups…'}</p>
      ) : teams.length === 0 ? (
        <p className="bs-note bs-empty">{teamId === null ? 'No star' : `${teamName(teamId)} has no star`} on the bench tonight.</p>
      ) : (
        <div className="bs-teams">
          {teams.map(t => (
            <section key={t.teamId} className="bs-team" aria-label={teamName(t.teamId)}>
              <h3>
                <span>{teamName(t.teamId)}<MyTeamMark teamId={t.teamId} /></span>
                <small>{plural(t.stars.length, 'player')}</small>
              </h3>
              <ul>
                {t.stars.map(star => <StarRow key={star.player.player_id} star={star} top={top} period={period} mobile={mobile} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )

  if (mobile) {
    return <Card className="bs" aria-label="Benched stars" title={title} fold={{ open, onToggle: toggle }}>{body}</Card>
  }
  return (
    <section className="bs min-w-0 rounded-lg bg-white p-4 shadow dark:bg-gray-800" aria-label="Benched stars">
      <h2 className="text-base font-bold text-gray-900 sm:text-lg dark:text-gray-50">
        <FoldTitle open={open} onToggle={toggle}>{title}</FoldTitle>
      </h2>
      {open && body}
    </section>
  )
}

function StarRow({ star, top, period, mobile }: { star: BenchedStar; top: number; period: BenchPeriod; mobile: boolean }) {
  const { player, game, injury } = star
  const time = game.start_time && localClock(game.start_time)
  const rank = (value: number | null, counts: boolean) => (
    <b className={counts && value !== null && value <= top ? 'bs-hit' : undefined}>{value === null ? '—' : `#${value}`}</b>
  )
  return (
    <li className="bs-star">
      <PlayerHeadshot playerId={player.player_id} size={38} />
      <div className="min-w-0">
        <div className="bs-name">
          <PlayerNameLink name={player.player_name} playerId={player.player_id} className="bs-link" />
          {injury && (mobile
            ? <InjuryMark status={injury.status} source={injury.source} title={injuryBadgeTitle(injury)} />
            : <InjuryBadge info={injury} />)}
        </div>
        <div className="bs-note">{player.pro_team} · {player.positions.join('/')} · {opponentLabel(game)}{time && ` ${time}`}</div>
      </div>
      <div className="bs-ranks">
        <span>Season</span>{rank(star.seasonRank, period !== 'month')}
        <span>Last 30</span>{rank(star.monthRank, period !== 'season')}
      </div>
    </li>
  )
}
