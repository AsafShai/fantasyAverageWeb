import { useMemo, useState } from 'react'
import { useMyTeam } from '../../context/MyTeamContext'
import { useBenchedStars } from '../../hooks/useBenchedStars'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useMobileRedesign } from '../../mobile/flag'
import { PhoneCard, InjuryMark, Card, Heading, Select } from '../../ui'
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
import { WeightedMark } from '../WeightedMark'

/** The whole title row folds the card. */
const FOLD_ROW = '[&_h2]:-my-2! [&_h2]:flex-1 [&_h2_button]:min-h-11! [&_h2_button]:w-full [&_h2_button>span]:flex-1'
const NOTE = 'text-xs/[1.45] text-ink-4'
/** 16px on a phone: iOS zooms into smaller fields. */
const FIELD = 'min-h-11 w-full min-w-0 py-1 text-base md:min-h-9 md:w-auto md:max-w-60 md:text-compact'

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
  const title = <span className="flex flex-wrap items-baseline justify-between gap-x-3">Benched stars{!open && <> <small className="text-compact font-medium tracking-normal text-ink-4">{summary}</small></>}</span>
  const toggle = () => setOpen(o => !o)

  const body = (
    <div>
      <div className="md:flex md:flex-wrap md:items-center md:justify-between md:gap-2">
        <p className={NOTE}>
          On the bench with a game tonight: top {top} {PERIODS.find(p => p.value === period)?.text}.
        </p>
        <div className="mt-2.5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 md:mt-0 md:flex">
          <Select className={`${FIELD} col-span-full`} aria-label="Fantasy team" value={teamId ?? ''} onChange={e => setTeamId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">All teams ({total})</option>
            {fantasyTeams.map(t => (
              <option key={t.team_id} value={t.team_id}>
                {fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))} ({countStars(all.filter(x => x.teamId === t.team_id))})
              </option>
            ))}
          </Select>
          <Select className={FIELD} aria-label="Rank" value={top} onChange={e => setTop(Number(e.target.value))}>
            {TOPS.map(n => <option key={n} value={n}>Top {n}</option>)}
          </Select>
          <Select className={FIELD} aria-label="Rank period" value={period} onChange={e => setPeriod(e.target.value as BenchPeriod)}>
            {PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </div>
      </div>
      {!benched ? (
        <p className="pt-3.5 text-compact/[1.45] text-ink-4" role="status">{isError ? 'Tonight’s lineups are not available right now.' : 'Loading lineups…'}</p>
      ) : teams.length === 0 ? (
        <p className="pt-3.5 text-compact/[1.45] text-ink-4">{teamId === null ? 'No star' : `${teamName(teamId)} has no star`} on the bench tonight.</p>
      ) : (
        <div className="mt-2.5 grid gap-2 md:grid-cols-[repeat(auto-fit,minmax(20.5rem,1fr))] md:items-start">
          {teams.map(t => (
            <section key={t.teamId} className="min-w-0 overflow-hidden rounded-[.625rem] border border-line-card" aria-label={teamName(t.teamId)}>
              <Heading as="h3" size="small" className="flex items-baseline justify-between gap-2.5 border-b border-line-card bg-(--ui-well-solid) px-3 py-2 text-compact/normal">
                <span>{teamName(t.teamId)}<MyTeamMark teamId={t.teamId} /></span>
                <small className="flex-none text-xs/normal font-medium text-ink-4">{plural(t.stars.length, 'player')}</small>
              </Heading>
              <ul className="px-3 py-px">
                {t.stars.map(star => <StarRow key={star.player.player_id} star={star} top={top} period={period} mobile={mobile} />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )

  if (mobile) {
    return <PhoneCard className={FOLD_ROW} aria-label="Benched stars" title={title} mark={<WeightedMark />} fold={{ open, onToggle: toggle }}>{body}</PhoneCard>
  }
  return (
    <Card as="section" look="soft" className={`min-w-0 p-4 ${FOLD_ROW}`} aria-label="Benched stars">
      <div className={`flex items-center gap-2.5 ${open ? 'mb-1' : ''}`}>
        <Heading size="base" className="sm:text-lg">
          <FoldTitle open={open} onToggle={toggle}>{title}</FoldTitle>
        </Heading>
        <WeightedMark />
      </div>
      {open && body}
    </Card>
  )
}

function StarRow({ star, top, period, mobile }: { star: BenchedStar; top: number; period: BenchPeriod; mobile: boolean }) {
  const { player, game, injury } = star
  const time = game.start_time && localClock(game.start_time)
  const rank = (value: number | null, counts: boolean) => (
    <b className={counts && value !== null && value <= top ? 'text-link-strong' : undefined}>{value === null ? '—' : `#${value}`}</b>
  )
  return (
    <li className="grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-2.5 py-2 [&+li]:border-t [&+li]:border-line-card">
      <PlayerHeadshot playerId={player.player_id} size={38} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-[.4375rem] gap-y-[.1875rem]">
          <PlayerNameLink name={player.player_name} playerId={player.player_id} className="text-sm/[1.3] font-[650] text-ink hover:text-link-strong hover:underline" />
          {injury && (mobile
            ? <InjuryMark status={injury.status} source={injury.source} title={injuryBadgeTitle(injury)} returnDate={injury.return_date} player={player.player_name} />
            : <InjuryBadge info={injury} />)}
        </div>
        <div className={NOTE}>{player.pro_team} · {player.positions.join('/')} · {opponentLabel(game)}{time && ` ${time}`}</div>
      </div>
      <div className="grid grid-cols-[auto_auto] gap-x-[.4375rem] gap-y-px text-right text-compact text-ink tabular-nums [&>span]:self-center [&>span]:text-2xs [&>span]:text-ink-4">
        <span>Season</span>{rank(star.seasonRank, period !== 'month')}
        <span>Last 30</span>{rank(star.monthRank, period !== 'season')}
      </div>
    </li>
  )
}
