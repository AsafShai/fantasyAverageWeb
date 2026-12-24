import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Chip, ChipRow, Loading, SkeletonRows, Tray } from '../ui'
import type { PlayerMatchup, PlayerStats, RosterDay, RosterDayGame, RosterDayPlayer, RosterDayStats } from '../types/api'
import PlayerNameLink from './PlayerNameLink'
import { PlayerHeadshot } from './PlayerHeadshot'
import InjuryBadge from './InjuryBadge'
import { useInjuryBadges } from '../hooks/useInjuryBadges'
import { injuryBadgeFor } from '../utils/injuryBadges'
import type { InjuryBadgeInfo } from '../types/injury'
import { MatchupCell, MatchupExpandPanel, MatchupExpandRow } from './MatchupDisplay'
import { nameCellWrapClass, wrapFriendlyName } from '../utils/wrapName'
import { addDays } from '../utils/slateWindow'
import { dayLabel, gameLabel, rosterDayMatchup, startersDayLabel, isBench, lineupSlotOrder, liveRosterMoment, moveNote, moveTime, pct, rosterDayPlayerPlayed, starterTotals, type StarterTotals } from '../utils/rosterDay'
import './MatchupDisplay.css'
import { ACTIVE_SLOT, ADDED_TEXT, MOVE_CHIP } from './rosterDay.tones'

/** The Slot cell's content: IR pill, active-slot pill, or plain BE. */
export function SlotPill({ slot, activeTitle = 'Active lineup slot' }: { slot?: string | null; activeTitle?: string }) {
  if (slot === 'IR') {
    return <span className="rounded bg-tint-red px-1.5 py-0.5 text-xs font-medium text-danger ring-1 ring-inset ring-line-red" title="Injured reserve">IR</span>
  }
  if (slot && slot !== 'BE') {
    return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ACTIVE_SLOT}`} title={activeTitle}>{slot}</span>
  }
  return <>{slot ?? '—'}</>
}

/**
 * The player's game on his roster line: the result once it is over, the score
 * and clock while it is on, the tip time before. Hidden scores in no-spoilers mode.
 */
export function GameTag({ game, noSpoilers = false, className = '' }: { game?: RosterDayGame | null; noSpoilers?: boolean; className?: string }) {
  // No spoilers: the line shows the opponent only, as before.
  if (!game || noSpoilers) return null
  const label = gameLabel(game)
  if (!label) return null
  if (game.status === 'live') {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded bg-chip-emerald px-1.5 py-0.5 text-2xs font-bold text-on-chip-emerald ${className}`} data-testid="roster-game-tag">
        LIVE <span className="font-semibold tabular-nums">{label}</span>
      </span>
    )
  }
  const tone = game.status === 'final' ? 'font-semibold text-ink-3' : 'text-muted'
  return <span className={`whitespace-nowrap text-xs tabular-nums ${tone} ${className}`} data-testid="roster-game-tag">{label}</span>
}

const hasLine = (player: RosterDayPlayer) => (player.status === 'played' || player.status === 'live') && !!player.stats

// ---------------------------------------------------------------------------
// Stepper (sits where the period selector does in Stats mode)
// ---------------------------------------------------------------------------

export function RosterDayStepper({
  date,
  firstDate,
  lastDate,
  note,
  onChange,
  compact = false,
}: {
  date: string
  firstDate?: string
  lastDate?: string
  note?: string
  onChange: (date: string) => void
  /** Denser layout for mobile sticky toolbars. */
  compact?: boolean
}) {
  const atStart = !!firstDate && date <= firstDate
  const atToday = !!lastDate && date >= lastDate
  const stepButton = compact
    ? 'rounded-md px-1.5 py-1 text-2xs font-medium text-ink-4 hover:text-ink-2 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed'
    : 'rounded-md px-2 py-1.5 text-xs font-medium text-ink-4 hover:text-ink-2 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed'
  return (
    <div
      className={
        compact
          ? 'flex w-full flex-row flex-wrap items-center gap-x-2 gap-y-1'
          : 'flex w-full flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center sm:justify-end sm:gap-2'
      }
    >
      {note && (
        <span
          className={compact ? 'w-full truncate text-3xs leading-tight text-muted' : 'text-xs text-muted'}
          data-testid="roster-day-note"
        >
          {note}
        </span>
      )}
      <Tray className={`flex w-full flex-1 items-center gap-0.5 p-0.5 sm:w-auto ${compact ? 'min-w-0' : ''}`}>
        <button type="button" aria-label="Previous day" className={stepButton} disabled={atStart} onClick={() => onChange(addDays(date, -1))}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        </button>
        <label className={`relative flex-1 cursor-pointer rounded-md bg-surface text-center font-medium whitespace-nowrap text-link shadow-sm sm:flex-none ${compact ? 'min-w-0 px-2 py-1 text-2xs sm:min-w-[5.5rem]' : 'px-3 py-1.5 text-xs sm:min-w-[6.5rem]'}`}>
          {dayLabel(date)}
          <input
            type="date"
            aria-label="Pick a day"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            value={date}
            min={firstDate}
            max={lastDate}
            onChange={(e) => e.target.value && onChange(e.target.value)}
          />
        </label>
        <button type="button" aria-label="Next day" className={stepButton} disabled={atToday} onClick={() => onChange(addDays(date, 1))}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </button>
        <button
          type="button"
          className={
            compact
              ? 'rounded-md px-2 py-1 text-center text-2xs font-medium whitespace-nowrap text-ink-4 transition-all duration-200 hover:text-ink-2 disabled:cursor-not-allowed disabled:opacity-40'
              : 'rounded-md px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap text-ink-4 transition-all duration-200 hover:text-ink-2 disabled:cursor-not-allowed disabled:opacity-40'
          }
          disabled={atToday}
          onClick={() => lastDate && onChange(lastDate)}
        >
          Today
        </button>
      </Tray>
    </div>
  )
}

function rosterFilterBtnClass(active: boolean) {
  return [
    'flex-1 whitespace-nowrap text-center font-medium transition-all duration-200 sm:flex-none sm:min-w-[5.5rem] px-3 py-1.5 text-xs',
    active
      ? 'bg-accent text-white'
      : 'bg-surface text-ink-3 hover:bg-sunken',
  ].join(' ')
}

/** Past days, and today once games are counted live — All vs Played only (same pill pattern as Per Game / Totals). */
export function RosterDayOnlyPlayedToggle({
  checked,
  onChange,
  compact = false,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  compact?: boolean
}) {
  if (compact) {
    return (
      <ChipRow label="Roster rows" wrap className="mr-tm-roster-filter">
        <Chip selected={!checked} onClick={() => onChange(false)}>
          All players
        </Chip>
        <Chip selected={checked} onClick={() => onChange(true)}>
          Played only
        </Chip>
      </ChipRow>
    )
  }

  return (
    <div
      role="group"
      aria-label="Roster rows"
      data-testid="roster-day-only-played"
      className="flex w-full min-w-0 overflow-hidden rounded border border-line-strong sm:w-auto"
    >
      <button
        type="button"
        aria-pressed={!checked}
        className={`${rosterFilterBtnClass(!checked)} border-r border-line-strong`}
        onClick={() => onChange(false)}
      >
        All players
      </button>
      <button
        type="button"
        aria-pressed={checked}
        className={rosterFilterBtnClass(checked)}
        onClick={() => onChange(true)}
      >
        Played only
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Moves strip + table
// ---------------------------------------------------------------------------

export function MovesStrip({ day, highlight, onPick }: { day: RosterDay; highlight: number | null; onPick: (id: number) => void }) {
  const name = (player: { player_id: number; name: string; on_roster: boolean }, sign: string, tone: string) =>
    player.on_roster ? (
      <button
        key={`${sign}${player.player_id}`}
        type="button"
        className={`font-medium ${tone} hover:underline cursor-pointer ${highlight === player.player_id ? 'underline' : ''}`}
        title="Highlight in the table"
        onClick={() => onPick(player.player_id)}
      >
        {sign} {player.name}
      </button>
    ) : (
      <span key={`${sign}${player.player_id}`} className={`font-medium ${tone}`} title="Not on the roster at this day's lock">
        {sign} {player.name}
      </span>
    )
  return (
    // One line per move: time, who came in, who went out (and a note only for a
    // waiver claim, a trade, or a move made after the previous day's lock).
    <div className="mr-tm-moves" data-testid="roster-day-moves">
      <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-6">
        <span className="text-xs font-medium text-muted uppercase tracking-wider">Moves</span>
        {day.moves.length === 0 && <span className="text-sm text-muted">No adds or drops this day</span>}
        {day.moves.map(move => {
          const note = moveNote(move, day.date)
          return (
            <span key={move.id} className="flex flex-wrap items-baseline gap-x-2 text-sm" data-testid="roster-day-move">
              <span className="text-xs tabular-nums text-muted">{moveTime(move, day.date)}</span>
              {move.added.map(p => name(p, '+', ADDED_TEXT))}
              {move.dropped.map(p => name(p, '−', 'text-danger'))}
              {note && <span className="text-xs text-muted">{note}</span>}
            </span>
          )
        })}
      </div>
    </div>
  )
}

const TH = 'px-3 py-3 text-xs font-medium text-muted uppercase tracking-wider'
const INFO_COLUMNS: { label: string; align: 'left' | 'right'; key: string }[] = [
  { label: 'Position', align: 'left', key: 'pos' },
  { label: 'Pro Team', align: 'left', key: 'team' },
  { label: 'Opp', align: 'left', key: 'opp' },
]
const STAT_HEADER_COLUMNS: { label: string; align: 'right' }[] = [
  { label: 'Min', align: 'right' },
  { label: 'FG%', align: 'right' },
  { label: 'FT%', align: 'right' },
  { label: '3PM', align: 'right' },
  { label: 'REB', align: 'right' },
  { label: 'AST', align: 'right' },
  { label: 'STL', align: 'right' },
  { label: 'BLK', align: 'right' },
  { label: 'PTS', align: 'right' },
]

const NO_GAME_TODAY = 'No game today'

function oppLabel(isToday: boolean, player: RosterDayPlayer): string {
  if (player.opponent) return `vs ${player.opponent}`
  return isToday ? NO_GAME_TODAY : '—'
}

function statCells(player: RosterDayPlayer): ReactNode[] {
  const s = player.stats
  if (hasLine(player) && s) {
    const muted = isBench(player.lineup_slot)
    return [
      s.minutes,
      <Shooting made={s.fgm} attempted={s.fga} muted={muted} />,
      <Shooting made={s.ftm} attempted={s.fta} muted={muted} />,
      s.three_pm, s.reb, s.ast, s.stl, s.blk, s.pts,
    ]
  }
  // Today's "No game today" is already in the Opp column.
  const first = player.status === 'dnp' ? 'DNP' : '—'
  return [first, '—', '—', '—', '—', '—', '—', '—', '—']
}

function Shooting({
  made,
  attempted,
  muted,
}: { made: number; attempted: number; muted: boolean }) {
  return (
    <>
      {pct(made, attempted)}
      <span className={`ml-1.5 text-xs ${muted ? 'text-faint' : 'text-muted'}`}>
        {made}/{attempted}
      </span>
    </>
  )
}

/** Map single-game line to PlayerStats shape so MatchupCell can weight Best Cat vs season benchmarks. */
function rosterDayStatsToPlayerStats(s: RosterDayStats | null | undefined): PlayerStats | undefined {
  if (!s) return undefined
  const gp = 1
  return {
    minutes: s.minutes,
    fgm: s.fgm,
    fga: s.fga,
    ftm: s.ftm,
    fta: s.fta,
    fg_percentage: s.fga > 0 ? s.fgm / s.fga : 0,
    ft_percentage: s.fta > 0 ? s.ftm / s.fta : 0,
    three_pm: s.three_pm,
    reb: s.reb,
    ast: s.ast,
    stl: s.stl,
    blk: s.blk,
    pts: s.pts,
    gp,
  }
}

function RosterDayDesktopStartersTotalsRow({
  day,
  totals,
  showStatColumns,
}: {
  day: RosterDay
  totals: StarterTotals
  showStatColumns: boolean
}) {
  return (
    <tr
      className="bg-gradient-to-r from-tint-blue to-tint-indigo font-bold [&_td]:border-t-2 [&_td]:border-t-focus [&_td]:border-b-0"
      data-testid="roster-day-totals"
    >
      <td className="px-3 py-3 whitespace-nowrap text-sm text-link-strong">-</td>
      <td className="sticky left-0 z-10 border-r border-line-card bg-gradient-to-r from-tint-blue to-tint-indigo px-3 py-3 text-sm font-bold whitespace-nowrap text-title-blue">
        Starters<span className="hidden sm:inline"> ({startersDayLabel(day)})</span>
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-sm text-link-strong">
        {totals.games} {totals.games === 1 ? 'game' : 'games'}
      </td>
      <td className="px-3 py-3 whitespace-nowrap text-sm text-link-strong">-</td>
      <td className="px-3 py-3 whitespace-nowrap text-sm text-link-strong">-</td>
      {/* Today's table has Status and Matchup columns too. */}
      {day.is_today && [0, 1].map(i => (
        <td key={`today-${i}`} className="px-3 py-3 whitespace-nowrap text-sm text-link-strong">-</td>
      ))}
      {showStatColumns &&
        (totals.games
          ? [
              totals.minutes,
              <>{pct(totals.fgm, totals.fga)}<span className="ml-1.5 text-xs font-normal text-link-strong">{totals.fgm}/{totals.fga}</span></>,
              <>{pct(totals.ftm, totals.fta)}<span className="ml-1.5 text-xs font-normal text-link-strong">{totals.ftm}/{totals.fta}</span></>,
              totals.three_pm,
              totals.reb,
              totals.ast,
              totals.stl,
              totals.blk,
              totals.pts,
            ]
          : Array(9).fill('—')
        ).map((value, i) => (
          <td key={i} className="px-3 py-3 whitespace-nowrap text-sm text-right text-title-blue">
            {value}
          </td>
        ))}
    </tr>
  )
}

function RosterDayMobileStartersTotals({ day, totals }: { day: RosterDay; totals: StarterTotals }) {
  const hasGames = totals.games > 0
  const label = 'block text-5xs uppercase text-on-chip-blue/80'
  const val = 'font-bold tabular-nums text-ink'
  const sub = 'block text-4xs tabular-nums text-on-chip-blue/70'
  return (
    <div
      className="rounded-xl border border-line-blue bg-gradient-to-r from-tint-blue to-tint-indigo p-3"
      data-testid="roster-day-mobile-totals"
    >
      <p className="text-2xs font-bold text-title-blue">
        Starters ({startersDayLabel(day)}) · {totals.games} {totals.games === 1 ? 'game' : 'games'}
      </p>
      {hasGames ? (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2 text-3xs tabular-nums">
            <div>
              <span className={label}>MIN</span>
              <span className={val}>{totals.minutes}</span>
            </div>
            <div>
              <span className={label}>FG%</span>
              <span className={val}>{pct(totals.fgm, totals.fga)}</span>
              <span className={sub}>
                {totals.fgm}/{totals.fga}
              </span>
            </div>
            <div>
              <span className={label}>FT%</span>
              <span className={val}>{pct(totals.ftm, totals.fta)}</span>
              <span className={sub}>
                {totals.ftm}/{totals.fta}
              </span>
            </div>
            <div>
              <span className={label}>3PM</span>
              <span className={val}>{totals.three_pm}</span>
            </div>
            <div>
              <span className={label}>REB</span>
              <span className={val}>{totals.reb}</span>
            </div>
            <div>
              <span className={label}>AST</span>
              <span className={val}>{totals.ast}</span>
            </div>
            <div>
              <span className={label}>STL</span>
              <span className={val}>{totals.stl}</span>
            </div>
            <div>
              <span className={label}>BLK</span>
              <span className={val}>{totals.blk}</span>
            </div>
            <div>
              <span className={label}>PTS</span>
              <span className={val}>{totals.pts}</span>
            </div>
          </div>
        </>
      ) : (
        <p className="mt-1 text-2xs text-on-chip-blue/80">No starter minutes this day</p>
      )}
    </div>
  )
}

function RosterDayMobilePlayerCard({
  player,
  day,
  matchup,
  injury,
  lit,
  isExpanded,
  onToggleMatchup,
  showStatDetails = true,
  noSpoilers = false,
}: {
  player: RosterDayPlayer
  day: RosterDay
  matchup: PlayerMatchup | undefined
  injury: InjuryBadgeInfo | null
  lit: boolean
  isExpanded: boolean
  onToggleMatchup: () => void
  /** When false (e.g. today's slate), hide the per-player stat grid on mobile. */
  showStatDetails?: boolean
  noSpoilers?: boolean
}) {
  const bench = isBench(player.lineup_slot)
  const s = player.stats
  const opp = oppLabel(day.is_today, player)
  const metaLine = [player.positions.join(', '), player.pro_team, opp].join(' · ')
  /** Past days: full stat grid. Today with stats hidden: only DNP needs a short line. */
  const showMobileStatsBlock = showStatDetails
    ? !day.is_today || player.status === 'dnp' || hasLine(player)
    : day.is_today && player.status === 'dnp'

  return (
    <div
      className={`w-full rounded-xl border p-3 text-left transition-colors ${
        lit
          ? 'border-focus bg-selected'
          : 'border-line bg-surface'
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="shrink-0 pt-0.5">
          <SlotPill slot={player.lineup_slot} activeTitle="Lineup slot at lock" />
        </div>
        <PlayerHeadshot playerId={player.player_id} />
        <div className="min-w-0 flex-1">
          <div className={`font-medium leading-snug text-ink ${nameCellWrapClass(player.player_name)}`}>
            <PlayerNameLink name={wrapFriendlyName(player.player_name)} playerId={player.player_id} />
          </div>
          {(player.added || player.dropped) && (
            <span className="mt-1 inline-flex overflow-hidden rounded text-3xs font-semibold ring-1 ring-inset ring-line">
              {player.added && (
                <span className={`px-1.5 py-0.5 ${MOVE_CHIP.added}`}>Added</span>
              )}
              {player.dropped && (
                <span className={`px-1.5 py-0.5 ${MOVE_CHIP.dropped} ${player.added ? 'border-l border-line' : ''}`}>
                  Dropped
                </span>
              )}
            </span>
          )}
          <p className="mt-1 min-w-0 break-words text-2xs leading-snug text-muted">
            {metaLine}
            {player.game && <GameTag game={player.game} noSpoilers={noSpoilers} className="ml-1.5" />}
          </p>
          {day.is_today && injury && (
            <div className="mt-1">
              <InjuryBadge info={injury} />
            </div>
          )}
          {day.is_today && (
            <div className="mt-2">
              <MatchupCell
                matchup={matchup}
                isExpanded={isExpanded}
                onToggle={onToggleMatchup}
                playerStats={rosterDayStatsToPlayerStats(player.stats)}
              />
            </div>
          )}
          {showMobileStatsBlock && (
            <div className="mt-2 border-t border-line-soft pt-2">
              {hasLine(player) && s ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-3xs tabular-nums">
                    <div>
                      <span className="block text-5xs uppercase text-faint">MIN</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.minutes}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">FG%</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{pct(s.fgm, s.fga)}</span>
                      <span className={`block text-4xs ${bench ? 'text-faint' : 'text-muted'}`}>
                        {s.fgm}/{s.fga}
                      </span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">FT%</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{pct(s.ftm, s.fta)}</span>
                      <span className={`block text-4xs ${bench ? 'text-faint' : 'text-muted'}`}>
                        {s.ftm}/{s.fta}
                      </span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">3PM</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.three_pm}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">REB</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.reb}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">AST</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.ast}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">STL</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.stl}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">BLK</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.blk}</span>
                    </div>
                    <div>
                      <span className="block text-5xs uppercase text-faint">PTS</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.pts}</span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-2xs text-faint">
                  {player.status === 'dnp' ? 'Did not play' : day.is_today && !player.opponent ? NO_GAME_TODAY : '—'}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      {day.is_today && isExpanded && matchup && (
        <div className="mq-card-expand-bleed -mx-3 mt-2 w-[calc(100%+1.5rem)] border-t border-line pt-2">
          <MatchupExpandPanel matchup={matchup} integerProjectionToggle layout="card" />
        </div>
      )}
    </div>
  )
}

export function RosterDayContent({
  day,
  loading,
  matchups,
  onlyPlayed = false,
  noSpoilers = false,
}: {
  day: RosterDay | undefined
  loading: boolean
  /** Today's matchups by player name. */
  matchups?: Map<string, PlayerMatchup>
  /** Hide players who did not play: past days, and today once games are counted live. */
  onlyPlayed?: boolean
  /** Box Scores' No spoilers: no results, scores or live lines; today shows opponents only. */
  noSpoilers?: boolean
}) {
  const [highlight, setHighlight] = useState<number | null>(null)
  const [highlightDate, setHighlightDate] = useState<string | null>(null)
  const [expandedMatchupNames, setExpandedMatchupNames] = useState<Set<string>>(new Set())
  const activeHighlight = day && highlightDate === day.date ? highlight : null
  const injuryBadges = useInjuryBadges(day?.date)
  const players = useMemo(() => {
    if (!day) return []
    const sorted = [...day.players].sort((a, b) => lineupSlotOrder(a.lineup_slot) - lineupSlotOrder(b.lineup_slot))
    if (!onlyPlayed) return sorted
    return sorted.filter(rosterDayPlayerPlayed)
  }, [day, onlyPlayed])
  const totals = useMemo(() => starterTotals(players), [players])
  /** Hide Min/FG%/… columns on today’s daily roster until games are counted live; show them for past days. */
  const showStatColumns = day ? !day.is_today || liveRosterMoment(day, noSpoilers) !== null : false
  const mobileGroups = useMemo(() => {
    const starters = players.filter(p => !isBench(p.lineup_slot))
    const bench = players.filter(p => isBench(p.lineup_slot))
    return { starters, bench }
  }, [players])

  if (loading || !day) return <Loading><SkeletonRows count={13} row="h-12" className="px-3.5" /></Loading>

  const pick = (id: number) => {
    setHighlightDate(day.date)
    setHighlight(prev => (prev === id && highlightDate === day.date ? null : id))
  }

  const toggleMatchupExpand = (name: string) => {
    setExpandedMatchupNames(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const desktopColSpan =
    2 +
    (day.is_today ? 2 : 0) +
    INFO_COLUMNS.length +
    (showStatColumns ? STAT_HEADER_COLUMNS.length : 0)

  const renderDesktopPlayerRow = (player: (typeof players)[number]) => {
    const bench = isBench(player.lineup_slot)
    const lit = activeHighlight === player.player_id
    const tone = hasLine(player) && !bench ? 'text-ink' : 'text-faint'
    const onCourt = !noSpoilers && player.status === 'live' && !bench && (player.stats?.minutes ?? 0) > 0
    const matchup = rosterDayMatchup(day, player, matchups)
    const isExpanded = expandedMatchupNames.has(player.player_name)
    const stickyBg = lit ? 'bg-tint-blue' : onCourt ? 'bg-tint-emerald' : 'bg-surface'
    const cells = showStatColumns ? statCells(player) : []
    return (
      <Fragment key={player.player_id}>
        <tr className={lit ? 'bg-tint-blue' : onCourt ? 'bg-tint-emerald' : 'hover:bg-sunken'} data-testid="roster-day-row" data-on-court={onCourt || undefined}>
          <td className="px-3 py-3 whitespace-nowrap text-sm text-faint">
            <SlotPill slot={player.lineup_slot} activeTitle="Lineup slot at lock" />
          </td>
          <td className={`px-3 py-3 ${nameCellWrapClass(player.player_name)} text-sm font-medium text-ink sticky left-0 z-10 border-r border-line-card ${stickyBg}`}>
            <span className="inline-flex items-center gap-2 align-middle">
              <PlayerHeadshot playerId={player.player_id} />
              <PlayerNameLink name={wrapFriendlyName(player.player_name)} playerId={player.player_id} />
            </span>
            {(player.added || player.dropped) && (
              <span className="mt-1 flex w-fit overflow-hidden rounded text-xs font-medium whitespace-nowrap ring-1 ring-inset ring-line sm:mt-0 sm:ml-1.5 sm:inline-flex sm:align-middle">
                {player.added && (
                  <span className={`px-1.5 py-0.5 ${MOVE_CHIP.added}`} title="First day on this roster">Added</span>
                )}
                {player.dropped && (
                  <span className={`px-1.5 py-0.5 ${MOVE_CHIP.dropped} ${player.added ? 'border-l border-line' : ''}`} title="Last day on this roster">Dropped</span>
                )}
              </span>
            )}
          </td>
          {day.is_today && (
            <td className="px-3 py-3 whitespace-nowrap align-top text-sm">
              <InjuryBadge info={injuryBadgeFor(injuryBadges, player.player_name)} />
            </td>
          )}
          {day.is_today && (
            <td className="px-3 py-3 whitespace-nowrap align-top text-sm">
              <MatchupCell
                matchup={matchup}
                isExpanded={isExpanded}
                onToggle={() => toggleMatchupExpand(player.player_name)}
                playerStats={rosterDayStatsToPlayerStats(player.stats)}
              />
            </td>
          )}
          <td className="px-3 py-3 whitespace-nowrap text-sm text-muted">{player.positions.join(', ')}</td>
          <td className="px-3 py-3 whitespace-nowrap text-sm text-muted">{player.pro_team}</td>
          <td className={`px-3 py-3 whitespace-nowrap text-sm ${bench ? 'text-faint' : 'text-ink'}`}>
            {player.opponent ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="mq-opp">vs {player.opponent}</span>
                <GameTag game={player.game} noSpoilers={noSpoilers} />
              </span>
            ) : day.is_today ? (
              <span className="mq-no-game text-muted">{NO_GAME_TODAY}</span>
            ) : (
              <span className="mq-no-game">—</span>
            )}
          </td>
          {cells.map((value, i) => (
            <td key={i} className={`px-3 py-3 whitespace-nowrap text-sm text-right ${tone}`}>{value}</td>
          ))}
        </tr>
        {day.is_today && isExpanded && matchup && (
          <MatchupExpandRow
            matchup={matchup}
            colSpan={desktopColSpan}
            integerProjectionToggle
          />
        )}
      </Fragment>
    )
  }

  return (
    <>
      <MovesStrip day={day} highlight={activeHighlight} onPick={pick} />
      {players.length === 0 ? (
        <div className="py-12 text-center text-faint text-sm">
          {onlyPlayed && day && !day.is_today && day.players.length > 0
            ? 'No players logged a game this day.'
            : 'No roster for this day.'}
        </div>
      ) : (
        <>
        <div className="space-y-4 sm:hidden">
          {mobileGroups.starters.length > 0 && (
            <div>
              <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-muted">Lineup</h3>
              <ul className="space-y-2">
                {mobileGroups.starters.map(player => {
                  const lit = activeHighlight === player.player_id
                  const matchup = rosterDayMatchup(day, player, matchups)
                  const isExpanded = expandedMatchupNames.has(player.player_name)
                  return (
                    <li key={player.player_id}>
                      <RosterDayMobilePlayerCard
                        player={player}
                        day={day}
                        matchup={matchup}
                        injury={injuryBadgeFor(injuryBadges, player.player_name)}
                        lit={lit}
                        isExpanded={isExpanded}
                        onToggleMatchup={() => toggleMatchupExpand(player.player_name)}
                        showStatDetails={showStatColumns}
                        noSpoilers={noSpoilers}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {showStatColumns && <RosterDayMobileStartersTotals day={day} totals={totals} />}
          {mobileGroups.bench.length > 0 && (
            <div>
              <h3 className="mb-2 text-2xs font-bold uppercase tracking-wider text-muted">Bench · IR</h3>
              <ul className="space-y-2">
                {mobileGroups.bench.map(player => {
                  const lit = activeHighlight === player.player_id
                  const matchup = rosterDayMatchup(day, player, matchups)
                  const isExpanded = expandedMatchupNames.has(player.player_name)
                  return (
                    <li key={player.player_id}>
                      <RosterDayMobilePlayerCard
                        player={player}
                        day={day}
                        matchup={matchup}
                        injury={injuryBadgeFor(injuryBadges, player.player_name)}
                        lit={lit}
                        isExpanded={isExpanded}
                        onToggleMatchup={() => toggleMatchupExpand(player.player_name)}
                        showStatDetails={showStatColumns}
                        noSpoilers={noSpoilers}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
        <div className="mr-tm-daily hidden sm:block mq-scroll-container">
          <table className="min-w-full border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:border-line-card [&_td]:border-line-card" data-testid="roster-day-table">
            <thead className="sticky top-0 z-20 bg-sunken">
              <tr>
                <th className={`${TH} text-left`}>Slot</th>
                <th className={`${TH} sticky left-0 z-10 border-r border-line-card bg-sunken text-left`}>
                  Player
                </th>
                {day.is_today && (
                  <th className={`${TH} text-left`}>Status</th>
                )}
                {day.is_today && (
                  <th className={`${TH} text-left`}>Matchup</th>
                )}
                {INFO_COLUMNS.map(column => (
                  <th key={column.key} className={`${TH} text-${column.align}`}>
                    {column.label}
                  </th>
                ))}
                {showStatColumns &&
                  STAT_HEADER_COLUMNS.map(column => (
                    <th key={column.label} className={`${TH} text-${column.align}`}>
                      {column.label}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody className="bg-surface">
              {mobileGroups.starters.map(renderDesktopPlayerRow)}
              {showStatColumns && (
                <RosterDayDesktopStartersTotalsRow day={day} totals={totals} showStatColumns={showStatColumns} />
              )}
              {mobileGroups.bench.map(renderDesktopPlayerRow)}
            </tbody>
          </table>
        </div>
        </>
      )}
    </>
  )
}
