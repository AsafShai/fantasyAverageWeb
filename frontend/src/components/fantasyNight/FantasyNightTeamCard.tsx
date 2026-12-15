import { useState } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import { playerHeadshotUrl } from '../../utils/nbaImages'
import { FANTASY_LINEUP_DOT_CLASS } from '../boxScores/fantasyLineupMark'
import { BreakdownButton } from '../boxScores/ZScoreBreakdown'
import {
  categoryTone,
  type CategoryTone,
  formatCategoryZ,
  formatNightZ,
  nightTone,
  type NightLineup,
  type NightPlayer,
  type NightStatCell,
  type NightTeam,
  type NightTeamStat,
  type NightTone,
} from './fantasyNight'

/** Tile wash, border and Z ink for each step of Night Z. */
const NIGHT_TONE_CLASS: Record<NightTone, { tile: string; border: string; ink: string; swatch: string }> = {
  great: {
    tile: 'bg-emerald-100 dark:bg-emerald-900/45',
    border: 'border-emerald-300 dark:border-emerald-700',
    ink: 'text-emerald-700 dark:text-emerald-300',
    swatch: 'bg-emerald-200 border-emerald-300 dark:bg-emerald-800 dark:border-emerald-600',
  },
  good: {
    tile: 'bg-emerald-50 dark:bg-emerald-950/45',
    border: 'border-emerald-200 dark:border-emerald-800',
    ink: 'text-emerald-600 dark:text-emerald-400',
    swatch: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950 dark:border-emerald-800',
  },
  even: {
    tile: 'bg-gray-50 dark:bg-gray-800/60',
    border: 'border-gray-200 dark:border-gray-700',
    ink: 'text-gray-700 dark:text-gray-200',
    swatch: 'bg-gray-50 border-gray-200 dark:bg-gray-800 dark:border-gray-600',
  },
  poor: {
    tile: 'bg-rose-50 dark:bg-rose-950/45',
    border: 'border-rose-200 dark:border-rose-800',
    ink: 'text-rose-600 dark:text-rose-400',
    swatch: 'bg-rose-50 border-rose-200 dark:bg-rose-950 dark:border-rose-800',
  },
  awful: {
    tile: 'bg-rose-100 dark:bg-rose-900/45',
    border: 'border-rose-300 dark:border-rose-700',
    ink: 'text-rose-700 dark:text-rose-300',
    swatch: 'bg-rose-200 border-rose-300 dark:bg-rose-800 dark:border-rose-600',
  },
}

/**
 * Category cell wash and Z ink for each step of category Z. Opacity variants
 * on purpose: index.css repaints plain bg-*-50/100 classes grey in dark mode.
 */
const CELL_CLASS: Record<CategoryTone, { wash: string; ink: string }> = {
  great: { wash: 'bg-emerald-200/70 dark:bg-emerald-700/55', ink: 'text-emerald-800 dark:text-emerald-200' },
  up: { wash: 'bg-emerald-100/70 dark:bg-emerald-800/40', ink: 'text-emerald-700 dark:text-emerald-300' },
  flat: { wash: 'bg-gray-100/70 dark:bg-white/[0.04]', ink: 'text-gray-600 dark:text-gray-300' },
  down: { wash: 'bg-rose-100/70 dark:bg-rose-800/35', ink: 'text-rose-700 dark:text-rose-300' },
  awful: { wash: 'bg-rose-200/70 dark:bg-rose-700/55', ink: 'text-rose-800 dark:text-rose-200' },
}

const LINEUP_LABEL: Record<NightLineup, string> = { started: 'Started', bench: 'Bench', ir: 'IR', unknown: 'Slot unknown' }

const LINEUP_DOT: Record<NightLineup, string> = { ...FANTASY_LINEUP_DOT_CLASS, unknown: 'bg-gray-300 dark:bg-gray-600' }

/** Average ink: green above zero, red below, grey when there is none. */
function averageInk(value: number | null): string {
  if (value == null) return 'text-gray-400 dark:text-gray-500'
  if (value > 0) return 'text-emerald-600 dark:text-emerald-400'
  if (value < 0) return 'text-rose-600 dark:text-rose-400'
  return 'text-gray-700 dark:text-gray-200'
}

function rankBadgeClass(team: NightTeam): string {
  if (team.rank === 1) return 'bg-gradient-to-br from-blue-600 to-purple-600 text-white'
  if (team.last) return 'bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-300'
  return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200'
}

/** Head and shoulders, cropped from the top, on the tile's own colour. */
function NightHeadshot({ playerId }: { playerId: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="h-12 w-12 shrink-0 self-end overflow-hidden md:h-[60px] md:w-[60px]" aria-hidden="true">
      {!failed && playerId && (
        <img
          src={playerHeadshotUrl(playerId)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

/** What a cell's tooltip says of its weight: nothing at 1. */
function weightNote(cell: NightStatCell): string | undefined {
  if (cell.weight === 1) return undefined
  if (cell.weight === 0) return `${cell.label} punted: not in the Night Z`
  return `${cell.label} weight ${cell.weight.toFixed(1)}`
}

function StatCell({ cell }: { cell: NightStatCell }) {
  const punted = cell.weight === 0
  // A punted category keeps its own Z, in grey: it does not count tonight.
  const tone = CELL_CLASS[punted ? 'flat' : categoryTone(cell.z)]
  return (
    <div
      className={`flex min-w-0 flex-col items-center gap-px rounded-md pt-[3px] pb-1 text-center ${tone.wash} ${punted ? 'opacity-45' : ''}`.trim()}
      title={weightNote(cell)}
      data-testid="night-stat"
      data-punted={punted || undefined}
    >
      <span className="whitespace-nowrap text-[10px] leading-3 font-semibold tracking-[0.02em] text-gray-500 dark:text-gray-400">{cell.label}</span>
      <span className={`whitespace-nowrap text-[13px] leading-4 font-bold tabular-nums ${cell.empty ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-50'}`}>
        {cell.value}
      </span>
      <span className="whitespace-nowrap text-[10px] leading-3 tabular-nums text-gray-500 dark:text-gray-400">{cell.sub ?? ' '}</span>
      <span className={`mt-0.5 whitespace-nowrap text-[11px] leading-[13px] font-bold tracking-[-0.03em] tabular-nums ${tone.ink}`}>
        {cell.z == null ? ' ' : formatCategoryZ(cell.z)}
      </span>
    </div>
  )
}

export function NightPlayerTile({ player }: { player: NightPlayer }) {
  const { line } = player
  const tone = NIGHT_TONE_CLASS[nightTone(player.z)]
  const dashed = player.lineup !== 'started' ? 'border-dashed' : ''
  const minutes = line.min || String(Math.round(player.minutes))
  return (
    <div className={`flex flex-col overflow-hidden rounded-[10px] border ${tone.tile} ${tone.border} ${dashed}`} data-testid="night-player">
      <div className="flex items-stretch gap-2.5 pr-2.5">
        <NightHeadshot playerId={line.player_id} />
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-px py-1 md:py-2">
          <div className="truncate text-sm font-semibold">
            <PlayerNameLink
              name={line.name}
              playerId={line.player_id}
              className="text-gray-900 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:text-gray-50"
            />
          </div>
          <div className="truncate text-xs text-gray-500 dark:text-gray-400">
            {line.team_abbr} {line.is_home ? 'vs' : '@'} {line.opponent_abbr} · {minutes} min
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-center gap-1">
          <div className={`text-[19px] leading-none font-extrabold tabular-nums ${tone.ink}`} data-testid="night-z">
            {formatNightZ(player.z)}
          </div>
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-gray-600 dark:text-gray-300">
            <span className={`inline-block h-[7px] w-[7px] rounded-full ${LINEUP_DOT[player.lineup]}`} aria-hidden="true" />
            {LINEUP_LABEL[player.lineup]}
          </span>
        </div>
      </div>
      <div
        className={`grid gap-x-px border-t bg-white px-[3px] pt-1 pb-[5px] dark:bg-gray-900 ${tone.border} ${dashed}`}
        style={{ gridTemplateColumns: `repeat(${player.stats.length || 1}, minmax(0, 1fr))` }}
      >
        {player.stats.map(cell => <StatCell key={cell.category} cell={cell} />)}
      </div>
    </div>
  )
}

function TeamBreakdownHeading({ team, nameId, heading = false }: { team: NightTeam; nameId?: string; heading?: boolean }) {
  const Name = heading ? 'h2' : 'p'
  return (
    <div className="flex items-center justify-between gap-2">
      <Name id={nameId} className="min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{team.name}</Name>
      <p className={`shrink-0 text-base font-extrabold tabular-nums ${averageInk(team.avg)}`}>{team.avg == null ? '—' : formatNightZ(team.avg)}</p>
    </div>
  )
}

function TeamStatTile({ stat, scale }: { stat: NightTeamStat; scale: number }) {
  const punted = stat.weight === 0
  const tone = CELL_CLASS[punted ? 'flat' : categoryTone(stat.z)]
  const z = stat.z ?? 0
  const reach = Math.min(50, (Math.abs(z) / scale) * 50)
  return (
    <li
      className={`min-w-0 rounded-lg px-2 py-1.5 text-center ${tone.wash} ${punted ? 'opacity-45' : ''}`.trim()}
      title={punted ? `${stat.label} punted: not in the average` : undefined}
      data-testid="night-team-stat"
    >
      <div className="text-[11px] leading-4 font-semibold text-gray-600 dark:text-gray-300">{stat.label}</div>
      <div className={`text-[15px] leading-5 font-bold tabular-nums ${tone.ink}`}>{stat.z == null ? '—' : formatCategoryZ(stat.z)}</div>
      <span className="relative mt-1 block h-1 overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-600/80" aria-hidden="true">
        {stat.z != null && (
          <span
            className={`absolute top-0 h-full rounded-full ${punted ? 'bg-gray-400' : z >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
            style={z >= 0 ? { left: '50%', width: `${reach}%` } : { right: '50%', width: `${reach}%` }}
          />
        )}
        <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-gray-400/80 dark:bg-gray-300/70" />
      </span>
    </li>
  )
}

/** The starters' average, a category at a time. */
function TeamBreakdownBody({ team }: { team: NightTeam }) {
  const scale = Math.max(1.5, ...team.stats.map(stat => Math.abs(stat.z ?? 0)))
  const started = team.starters.length
  return (
    <div>
      <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">
        Average Z per category · {started} {started === 1 ? 'starter' : 'starters'}
      </p>
      <ul className="mt-2 grid grid-cols-4 gap-1.5">
        {team.stats.map(stat => <TeamStatTile key={stat.category} stat={stat} scale={scale} />)}
      </ul>
    </div>
  )
}

const TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-1.5 md:gap-2'

function TileGrid({ players, label }: { players: NightPlayer[]; label: string }) {
  return (
    <div className={TILE_GRID} role="list" aria-label={label}>
      {players.map(player => (
        <div role="listitem" key={player.line.player_id || player.line.name} className="min-w-0">
          <NightPlayerTile player={player} />
        </div>
      ))}
    </div>
  )
}

/**
 * One fantasy team's night: rank, starters' average, a tile per starter, and
 * the bench under a rule (left out when `startersOnly`).
 */
export function FantasyNightTeamCard({ team, startersOnly, mine = false }: { team: NightTeam; startersOnly: boolean; mine?: boolean }) {
  const started = team.starters.length
  const benched = team.bench.length
  const rank = team.rank == null ? '–' : `${team.tied ? 'T' : ''}${team.rank}`
  const counts = `${started ? `${started} started` : 'No starter played'}${benched ? ` · ${benched} bench` : ''}`
  const benchOnly = started === 0
  return (
    <section
      className="rounded-2xl border border-gray-200 bg-white p-2.5 shadow-sm md:p-4 dark:border-gray-700 dark:bg-gray-900"
      aria-label={`${team.name}, ${team.rank == null ? 'unranked' : `rank ${rank}`}`}
      data-testid="night-team"
    >
      <div className="mb-3 flex items-center gap-3">
        <div className={`grid h-9 min-w-9 shrink-0 place-items-center rounded-[10px] px-1.5 text-[15px] font-extrabold ${rankBadgeClass(team)}`}>
          {rank}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <h2 className="flex flex-wrap items-center gap-x-2 text-[17px] leading-tight font-bold text-gray-900 [overflow-wrap:anywhere] dark:text-gray-50">
            {team.name}
            {mine && (
              <span className="rounded-full bg-blue-50 px-2 py-px text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">My Team</span>
            )}
          </h2>
          <div className="text-xs text-gray-500 dark:text-gray-400">{counts}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <div className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">Starters avg</div>
          {team.avg == null ? (
            <div className={`text-2xl leading-tight font-extrabold tabular-nums ${averageInk(team.avg)}`} data-testid="night-team-avg">—</div>
          ) : (
            <BreakdownButton
              title={team.name}
              ariaLabel={`${team.name} starters average ${formatNightZ(team.avg)}, show the breakdown by category`}
              className="cursor-pointer rounded px-0.5 text-2xl leading-tight font-extrabold tabular-nums underline decoration-dotted decoration-gray-300 decoration-2 underline-offset-4 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:decoration-gray-600"
              testId="night-team-avg"
              heading={props => <TeamBreakdownHeading team={team} {...props} />}
              body={() => <TeamBreakdownBody team={team} />}
            >
              {/* On a span: the mobile shell's `.mr-root button { color: inherit }` beats a colour on the button. */}
              <span className={averageInk(team.avg)}>{formatNightZ(team.avg)}</span>
            </BreakdownButton>
          )}
        </div>
      </div>

      {benchOnly ? (
        <TileGrid players={team.bench} label={`${team.name} bench`} />
      ) : (
        <TileGrid players={team.starters} label={`${team.name} starters`} />
      )}

      {!benchOnly && benched > 0 && !startersOnly && (
        <>
          <div className="mt-3 mb-2 flex items-center gap-2.5 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">
            Bench, not in the average
            <span className="h-px flex-1 bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
            <span className="inline-flex items-baseline gap-1.5">
              Bench avg
              <span className={`text-[13px] font-bold tracking-normal tabular-nums ${averageInk(team.benchAvg)}`}>
                {team.benchAvg == null ? '—' : formatNightZ(team.benchAvg)}
              </span>
            </span>
          </div>
          <TileGrid players={team.bench} label={`${team.name} bench`} />
        </>
      )}
    </section>
  )
}

/** Lineup dots and the five Night Z steps. */
export function FantasyNightLegend({ className = '' }: { className?: string }) {
  const steps: { tone: NightTone; label: string }[] = [
    { tone: 'great', label: '+2 or more' },
    { tone: 'good', label: '+0.5 to +2' },
    { tone: 'even', label: 'within 0.5' },
    { tone: 'poor', label: '−0.5 to −2' },
    { tone: 'awful', label: '−2 or less' },
  ]
  const lineups: { state: NightLineup; label: string }[] = [
    { state: 'started', label: 'started' },
    { state: 'bench', label: 'bench' },
    { state: 'ir', label: 'IR' },
  ]
  return (
    <div className={`flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400 ${className}`}>
      <span className="font-semibold text-gray-600 dark:text-gray-300">Fantasy lineup</span>
      {lineups.map(({ state, label }) => (
        <span key={state} className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-[7px] w-[7px] rounded-full ${LINEUP_DOT[state]}`} aria-hidden="true" />
          {label}
        </span>
      ))}
      <span className="ml-1.5 font-semibold text-gray-600 dark:text-gray-300">Night Z</span>
      {steps.map(step => (
        <span key={step.tone} className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-3 w-3 rounded-[3px] border ${NIGHT_TONE_CLASS[step.tone].swatch}`} aria-hidden="true" />
          {step.label}
        </span>
      ))}
    </div>
  )
}
