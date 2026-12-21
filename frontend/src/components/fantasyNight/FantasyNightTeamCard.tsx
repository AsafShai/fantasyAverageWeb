import { useId, useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import { usePhoneViewport } from '../../mobile/flag'
import { useGetRankingsQuery } from '../../store/api/fantasyApi'
import { playerHeadshotUrl } from '../../utils/nbaImages'
import { FANTASY_LINEUP_DOT_CLASS } from '../boxScores/fantasyLineupMark'
import { BreakdownButton } from '../boxScores/ZScoreBreakdown'
import { slateCategoryDisplay, type SlateStatsView } from '../boxScores/slateCategoryTotals'
import { slateCategoryComparison, slateSeasonAverages, type SlateComparison, type SlateSeasonAverages } from '../boxScores/slateSeasonAverages'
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
import './nightComparison.css'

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

export function NightPlayerTile({ player, counted = true }: { player: NightPlayer; counted?: boolean }) {
  const { line } = player
  const tone = NIGHT_TONE_CLASS[counted ? nightTone(player.z) : 'even']
  const dashed = player.lineup !== 'started' ? 'border-dashed' : ''
  const minutes = line.min || String(Math.round(player.minutes))
  return (
    <div
      className={`flex flex-col overflow-hidden rounded-[10px] border ${tone.tile} ${tone.border} ${counted ? dashed : 'border-dashed opacity-60'}`}
      data-testid="night-player"
      data-counted={counted}
      title={counted ? undefined : 'Still playing: not counted until the game ends'}
    >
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
            {line.game_status === 'live' && (counted ? (
              <span className="ml-1.5 rounded bg-rose-500 px-1 py-px text-[10px] font-bold tracking-wide text-white" data-testid="night-player-live">LIVE</span>
            ) : (
              <span className="ml-1.5 rounded border border-rose-400 px-1 text-[10px] font-bold tracking-wide text-rose-600 dark:text-rose-300" data-testid="night-player-live">LIVE</span>
            ))}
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

function categoryZBarScale(stats: readonly NightTeamStat[]): number {
  return Math.max(1.5, ...stats.map(stat => Math.abs(stat.z ?? 0)))
}

/** A visual companion to the signed Avg Z; zero is at the center. */
function CategoryZBar({ z, scale, muted = false }: { z: number; scale: number; muted?: boolean }) {
  const positive = z > 0
  const reach = Math.min(50, (Math.abs(z) / scale) * 50)
  return (
    <span className="relative mt-1 block h-1 overflow-hidden rounded-full bg-gray-200/80 dark:bg-gray-600/80" aria-hidden="true">
      {reach > 0 && (
        <span
          data-testid="night-category-z-fill"
          className={`absolute top-0 h-full rounded-full ${positive ? 'bg-emerald-500' : 'bg-rose-500'} ${muted ? 'opacity-50' : ''}`}
          style={{ [positive ? 'left' : 'right']: '50%', width: `${reach}%` }}
        />
      )}
      <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-gray-400/80 dark:bg-gray-300/70" />
    </span>
  )
}

function TeamStatTile({ stat, scale }: { stat: NightTeamStat; scale: number }) {
  const punted = stat.weight === 0
  const tone = CELL_CLASS[punted ? 'flat' : categoryTone(stat.z)]
  return (
    <li
      className={`min-w-0 rounded-lg px-2 py-1.5 text-center ${tone.wash} ${punted ? 'opacity-45' : ''}`.trim()}
      title={punted ? `${stat.label} punted: not in the average` : undefined}
      data-testid="night-team-stat"
    >
      <div className="text-[11px] leading-4 font-semibold text-gray-600 dark:text-gray-300">{stat.label}</div>
      <div className={`text-[15px] leading-5 font-bold tabular-nums ${tone.ink}`}>{stat.z == null ? '—' : formatCategoryZ(stat.z)}</div>
      <CategoryZBar z={stat.z ?? 0} scale={scale} />
    </li>
  )
}

/** The starters' average, a category at a time. */
function TeamBreakdownBody({ team }: { team: NightTeam }) {
  const scale = categoryZBarScale(team.stats)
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

type NightComparison = { averages: SlateSeasonAverages; target: SlateComparison }

function useNightComparison(team: NightTeam, requestedTarget: SlateComparison, enabled: boolean) {
  const { data, isFetching } = useGetRankingsQuery({}, { skip: !enabled })
  const averages = useMemo(
    () => slateSeasonAverages(data, team.teamId, team.stats.map(stat => stat.category)),
    [data, team.teamId, team.stats],
  )
  const hasTeamAverage = Object.keys(averages.team).length > 0
  const target = requestedTarget === 'team' && !hasTeamAverage ? 'league' : requestedTarget
  const status = !data && isFetching ? 'Loading season averages…'
    : Object.keys(averages.league).length ? 'Season averages' : 'Season averages unavailable'
  return { averages, target, status, hasTeamAverage }
}

function NightColorBy({ target, onChange, hasTeamAverage }: {
  target: SlateComparison
  onChange: (target: SlateComparison) => void
  hasTeamAverage: boolean
}) {
  return (
    <div role="group" aria-label="Color VS" className="flex shrink-0 items-center gap-2">
      <span className="whitespace-nowrap text-xs font-medium text-gray-500 dark:text-gray-400">Color VS</span>
      <div className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-gray-950">
        {(['league', 'team'] as const).map(option => (
          <button key={option} type="button" aria-pressed={option === target} disabled={option === 'team' && !hasTeamAverage}
            className={`min-h-8 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50 ${
              option === target ? 'bg-white shadow-sm dark:bg-gray-700' : ''
            }`}
            onClick={() => onChange(option)}
          >
            <span className={option === target ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'}>
              {option === 'league' ? 'League avg' : 'Team avg'}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function TeamStarterBreakdown({ team, live, view, setView, compareTo, setCompareTo }: {
  team: NightTeam
  live: boolean
  view: SlateStatsView
  setView: (view: SlateStatsView) => void
  compareTo: SlateComparison
  setCompareTo: (target: SlateComparison) => void
}) {
  const average = view === 'average'
  const comparison = useNightComparison(team, compareTo, average)
  if (!team.starterTotals) return <TeamBreakdownBody team={team} />
  return (
    <section aria-label={`${team.name} starter stats`} className="mt-2 border-t border-gray-200 pt-2.5 dark:border-gray-700">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {average ? 'Starter average' : 'Starter total'}{live ? ' so far' : ''}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {team.starterTotals.players} {team.starterTotals.players === 1 ? 'starter' : 'starters'}
            {average && ' · Per player'}
          </p>
        </div>
        <div role="group" aria-label="Starter stats view" className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-gray-950">
          {(['total', 'average'] as const).map(option => (
            <button
              key={option}
              type="button"
              onClick={() => setView(option)}
              aria-pressed={option === view}
              className={`min-h-8 rounded-md px-2.5 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-blue-400 ${
                option === view ? 'bg-white shadow-sm dark:bg-gray-700' : ''
              }`}
            >
              <span className={option === view ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'}>
                {option === 'total' ? 'Total' : 'Average'}
              </span>
            </button>
          ))}
        </div>
      </div>
      {average && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-500 dark:text-gray-400">{comparison.status}</p>
          <NightColorBy target={comparison.target} onChange={setCompareTo} hasTeamAverage={comparison.hasTeamAverage} />
        </div>
      )}
      <StarterStatGrid team={team} view={view} comparison={average ? comparison : undefined} />
    </section>
  )
}

function StarterStatGrid({ team, view, comparison }: { team: NightTeam; view: SlateStatsView; comparison?: NightComparison }) {
  const totals = team.starterTotals
  if (!totals) return null
  const zScale = categoryZBarScale(team.stats)
  return (
    <dl
      className="mt-2 grid gap-1 md:gap-1.5"
      style={{ gridTemplateColumns: `repeat(${Math.min(4, team.stats.length)}, minmax(0, 1fr))` }}
    >
      {team.stats.map(stat => {
        const value = slateCategoryDisplay(totals, stat.category, view)
        const tone = CELL_CLASS[stat.weight === 0 ? 'flat' : categoryTone(stat.z)]
        const compared = comparison && slateCategoryComparison(stat.category, value.main, comparison.averages, comparison.target)
        const heat = compared?.comparison
        const favorable = heat?.direction === (stat.lowerIsBetter ? 'below' : 'above')
        return (
          <div
            key={stat.category}
            className={`flex min-w-0 flex-col items-center rounded-md px-0.5 py-1 text-center ${compared ? 'night-season-stat' : tone.wash}`}
            data-testid="night-starter-stat"
            data-comparison={heat?.direction}
            data-heat={heat ? (favorable ? 'good' : 'poor') : undefined}
            style={heat ? { '--night-heat': `${6 + 26 * heat.strength}%` } as CSSProperties : undefined}
          >
            <dt className="text-[11px] leading-4 font-semibold text-gray-600 dark:text-gray-300">{stat.label}</dt>
            <dd className="text-sm leading-5 font-bold tabular-nums text-gray-900 dark:text-gray-50">
              <span>{value.main}</span>
              {heat && (
                <>
                  <span className="ml-0.5 align-middle text-[9px]" aria-hidden="true">{heat.direction === 'above' ? '▲' : '▼'}</span>
                  <span className="sr-only"> {heat.direction} {heat.target} season average</span>
                </>
              )}
            </dd>
            {value.sub && <dd className="text-[10px] leading-3 tabular-nums text-gray-500 dark:text-gray-400">{value.sub}</dd>}
            {compared && (
              <>
                <dd className={`flex flex-wrap justify-center gap-x-1 leading-4 tabular-nums ${comparison?.target === 'league' ? 'text-[10px] font-semibold text-gray-800 dark:text-gray-100' : 'text-[9px] text-gray-600 dark:text-gray-300'}`}>
                  <span>League avg</span>{' '}<strong>{compared.benchmarks.league}</strong>
                </dd>
                <dd className={`flex flex-wrap justify-center gap-x-1 leading-4 tabular-nums ${comparison?.target === 'team' ? 'text-[10px] font-semibold text-gray-800 dark:text-gray-100' : 'text-[9px] text-gray-600 dark:text-gray-300'}`}>
                  <span>Team avg</span>{' '}<strong>{compared.benchmarks.team}</strong>
                </dd>
              </>
            )}
            <dd className={`mt-auto self-stretch px-1.5 pt-0.5 pb-0.5 text-[10px] leading-4 font-semibold tabular-nums ${tone.ink}`}
              title={stat.weight === 0 ? `${stat.label} punted: not in the average Z` : undefined}
            >
              Avg Z {stat.z == null ? '—' : formatCategoryZ(stat.z)}
              <CategoryZBar z={stat.z ?? 0} scale={zScale} muted={stat.weight === 0} />
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

const TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-1.5 md:gap-2'

/** `waiting`: players whose game is still on, faded and out of every average. */
function TileGrid({ players, label, waiting }: { players: NightPlayer[]; label: string; waiting?: ReadonlySet<NightPlayer> }) {
  return (
    <div className={TILE_GRID} role="list" aria-label={label}>
      {players.map(player => (
        <div role="listitem" key={player.line.player_id || player.line.name} className="min-w-0">
          <NightPlayerTile player={player} counted={!waiting?.has(player)} />
        </div>
      ))}
    </div>
  )
}

/** The starters' faces, overlapping, for a closed card: who played, at a glance. */
function StarterFaces({ team }: { team: NightTeam }) {
  const shown = team.starters.slice(0, 8)
  if (shown.length === 0) return null
  return (
    <div className="hidden shrink-0 items-end gap-1 self-end md:flex" aria-hidden="true">
      {shown.map(player => (
        <img
          key={player.line.player_id || player.line.name}
          src={playerHeadshotUrl(player.line.player_id)}
          alt=""
          title={`${player.line.name} ${formatNightZ(player.z)}`}
          loading="lazy"
          className="h-10 w-[55px] object-contain object-bottom"
        />
      ))}
    </div>
  )
}

/** Who carried the night, for the line under a closed card's name. */
function topLine(team: NightTeam): string {
  const top = team.starters[0] ?? team.bench[0]
  return top ? ` · Top: ${top.line.name} ${formatNightZ(top.z)}` : ''
}

/**
 * One fantasy team's night: rank, starters' average, a tile per starter, and
 * the bench under a rule (left out when `startersOnly`).
 *
 * With `onToggle` the card opens and closes: closed, it is one row (rank,
 * name, the starters' faces and the average), so the whole league fits on a
 * screen and a team low in the ranks is a tap away.
 */
export function FantasyNightTeamCard({ team, startersOnly, mine = false, live = false, open = true, onToggle }: {
  team: NightTeam
  startersOnly: boolean
  mine?: boolean
  live?: boolean
  open?: boolean
  onToggle?: () => void
}) {
  const phone = usePhoneViewport()
  const bodyId = useId()
  const [view, setView] = useState<SlateStatsView>('total')
  const [compareTo, setCompareTo] = useState<SlateComparison>('league')
  // Players still in a game while only finished games count: shown under
  // their own rule, like the bench, but in no average and not in the counts.
  const playing = (team.playing ?? []).filter(player => !startersOnly || player.lineup === 'started')
  const waiting = new Set(playing)
  // A starter still playing waits under his own rule; a bench player still
  // playing stays with the bench, which never counts anyway.
  const startersPlaying = playing.filter(player => player.lineup === 'started')
  const benchTiles = [...team.bench, ...playing.filter(player => player.lineup !== 'started')]
  const started = team.starters.length
  const benched = team.bench.length
  const rank = team.rank == null ? '–' : `${team.tied ? 'T' : ''}${team.rank}`
  const counts = `${started ? `${started} started` : playing.length ? 'No game finished' : 'No starter played'}${benched ? ` · ${benched} bench` : ''}${
    playing.length ? ` · ${playing.length} still playing` : ''}`
  const benchOnly = started === 0
  const toggleable = onToggle != null
  // The whole row opens the card, but not a click from the average's popover:
  // React bubbles a portal's events here though it sits outside the card.
  const onHeadClick = (event: MouseEvent<HTMLDivElement>) => {
    if (onToggle && event.currentTarget.contains(event.target as Node)) onToggle()
  }
  return (
    <section
      className={`rounded-2xl border bg-white shadow-sm transition-shadow dark:bg-gray-900 ${
        mine ? 'border-blue-300 ring-1 ring-blue-300 dark:border-blue-700 dark:ring-blue-700' : 'border-gray-200 dark:border-gray-700'
      } ${open ? 'p-2.5 md:p-4' : 'px-2.5 py-2 hover:shadow-md md:px-4 md:py-2.5'}`}
      aria-label={`${team.name}, ${team.rank == null ? 'unranked' : `rank ${rank}`}`}
      data-testid="night-team"
      data-open={open}
    >
      <div
        className={`flex items-center gap-3 ${open ? 'mb-3' : ''} ${toggleable ? 'cursor-pointer select-none' : ''}`}
        onClick={toggleable ? onHeadClick : undefined}
      >
        <div className={`grid h-9 min-w-9 shrink-0 place-items-center rounded-[10px] px-1.5 text-[15px] font-extrabold ${rankBadgeClass(team)}`}>
          {rank}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <h2 className="flex flex-wrap items-center gap-x-2 text-[17px] leading-tight font-bold text-gray-900 [overflow-wrap:anywhere] dark:text-gray-50">
            {toggleable ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={event => { event.stopPropagation(); onToggle() }}
                className="rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                {team.name}
              </button>
            ) : team.name}
            {mine && (
              <span className="rounded-full bg-blue-50 px-2 py-px text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">My Team</span>
            )}
          </h2>
          <div className="text-xs md:truncate text-gray-500 dark:text-gray-400">
            {counts}{!open && <span className="hidden md:inline">{topLine(team)}</span>}
          </div>
        </div>
        {!open && <StarterFaces team={team} />}
        <div className="flex shrink-0 flex-col items-end">
          <div className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 dark:text-gray-400">Starters avg Z</div>
          {team.avg == null ? (
            <div className={`text-2xl leading-tight font-extrabold tabular-nums ${averageInk(team.avg)}`} data-testid="night-team-avg">—</div>
          ) : (
            <BreakdownButton
              title={team.name}
              ariaLabel={`${team.name} starters average Z ${formatNightZ(team.avg)}, show starter stats`}
              className="cursor-pointer rounded px-0.5 text-2xl leading-tight font-extrabold tabular-nums underline decoration-dotted decoration-gray-300 decoration-2 underline-offset-4 hover:decoration-current focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 dark:decoration-gray-600"
              testId="night-team-avg"
              heading={props => <TeamBreakdownHeading team={team} {...props} />}
              sheetOnPhone={phone}
              previewOnHover={false}
              body={() => (
                <TeamStarterBreakdown team={team} live={live} view={view} setView={setView}
                  compareTo={compareTo} setCompareTo={setCompareTo} />
              )}
            >
              {/* On a span: the mobile shell's `.mr-root button { color: inherit }` beats a colour on the button. */}
              <span className={averageInk(team.avg)}>{formatNightZ(team.avg)}</span>
            </BreakdownButton>
          )}
        </div>
        {toggleable && (
          <svg
            className={`h-4 w-4 shrink-0 text-gray-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </div>

      {open && (
        <div id={bodyId}>
          {!benchOnly && <TileGrid players={team.starters} label={`${team.name} starters`} />}

          {startersPlaying.length > 0 && (
            <>
              <div className={`${benchOnly ? '' : 'mt-3'} mb-2 flex items-center gap-2.5 whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.06em] text-rose-600 dark:text-rose-300`}>
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
                </span>
                Starters still playing, not in the average yet
                <span className="h-px flex-1 bg-rose-200 dark:bg-rose-900" aria-hidden="true" />
              </div>
              <TileGrid players={startersPlaying} label={`${team.name} still playing`} waiting={waiting} />
            </>
          )}

          {benchTiles.length > 0 && !(startersOnly && !benchOnly) && (
            <>
              {(!benchOnly || startersPlaying.length > 0) && (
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
              )}
              <TileGrid players={benchTiles} label={`${team.name} bench`} waiting={waiting} />
            </>
          )}
        </div>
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
