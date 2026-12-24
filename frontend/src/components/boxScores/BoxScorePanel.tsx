/* eslint-disable react-refresh/only-export-components -- exports helpers next to components; only affects dev hot reload */
import { useEffect, useId, useState } from 'react'
import InjuryBadge from '../InjuryBadge'
import { badgeFromStatus } from '../../utils/injuryBadges'
import PlayerNameLink from '../PlayerNameLink'
import { PlayerHeadshot } from '../PlayerHeadshot'
import type { PregamePlayer } from './pregameRoster'
import { fouledOut, lineupGroups } from './lineupGroups'
import { PlayByPlay } from './PlayByPlay'
import RotationCard from './RotationCard'
import { countdownLabel, gameClockLabel, localClock } from './tipTime'
import { nameCellWrapClass, wrapFriendlyName } from '../../utils/wrapName'
import { signedZ } from './linesOfTheNightFormat'
import { ZScoreButton, type ZScoreSource } from './ZScoreBreakdown'
import type { BoxPlayerLine, BoxTeamBox, BoxTeamTotals, FantasyNightContext, GameBoxScore, SlatePlayerValue } from '../../types/boxScore'
import { fantasyLineupState, FantasyLineupMark, ON_COURT_DOT_CLASS, ON_COURT_MARK_TEXT_CLASS, resolveFantasyContext } from './fantasyLineupMark'
import './boxScoreSections.css'
import { Heading, Toggle, Card, Tray, Button, Checkbox } from '../../ui'

export type PlayerValues = Map<string, SlatePlayerValue>

export const BOX_LINE_COLUMNS: { key: keyof BoxTeamTotals; label: string }[] = [
  { key: 'min', label: 'MIN' },
  { key: 'usg', label: 'USG%' },
  { key: 'pts', label: 'PTS' },
  { key: 'fg', label: 'FG' },
  { key: 'fg3', label: '3PT' },
  { key: 'ft', label: 'FT' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'tov', label: 'TO' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'oreb', label: 'OREB' },
  { key: 'dreb', label: 'DREB' },
  { key: 'pf', label: 'PF' },
  { key: 'plus_minus', label: '+/−' },
]

function Hidden({ label = 'Score hidden' }: { label?: string }) {
  return (
    <span className="text-ghost" aria-label={label} title="Hidden while No spoilers is on">
      –
    </span>
  )
}

function StatCell({ value, hide, emphasize = false, alert = false }: { value: string; hide: boolean; emphasize?: boolean; alert?: boolean }) {
  if (hide) return <Hidden />
  if (!value) return <span className="text-ghost">—</span>
  if (alert) return <span className="font-semibold text-bad" title="Fouled out">{value}</span>
  const margin = emphasize && value.startsWith('+') && value !== '+0'
    ? 'text-good'
    : emphasize && value.startsWith('-')
      ? 'text-bad'
      : ''
  return <span className={margin}>{value}</span>
}

export function JerseyNumber({ jersey }: { jersey?: string }) {
  if (!jersey) return null
  return <span className="shrink-0 tabular-nums text-2xs font-medium text-muted">{jersey}</span>
}

export function OnCourtDot() {
  return (
    <span
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${ON_COURT_DOT_CLASS}`}
      title="On court"
      aria-label="On court"
    />
  )
}

export function LiveMark() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-3xs font-semibold uppercase tracking-wide text-bad">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-bad-solid" />
      Live
    </span>
  )
}

export function OnCourtMark() {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-3xs font-semibold uppercase tracking-wide ${ON_COURT_MARK_TEXT_CLASS}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />
      On the court
    </span>
  )
}

export function PlayerStatus({ ejected, fouledOut: out }: { ejected?: boolean; fouledOut?: boolean }) {
  if (!ejected && !out) return null
  return (
    <>
      {out && <span className="shrink-0 text-3xs font-semibold text-bad">Fouled out</span>}
      {ejected && <span className="shrink-0 text-3xs font-semibold text-bad">Ejected</span>}
    </>
  )
}

function TeamMark({ team, size = 'md' }: { team: { logo: string; abbreviation: string; color: string }; size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8'
  if (!team.logo) {
    return (
      <span
        className={`grid ${box} shrink-0 place-items-center rounded-full bg-sunken-2 text-3xs font-bold text-ink-4`}
      >
        {team.abbreviation.slice(0, 3)}
      </span>
    )
  }
  return <img src={team.logo} alt="" className={`${box} shrink-0 object-contain`} />
}

function ScoreFigure({ score, hide, winner }: { score: number | null; hide: boolean; winner: boolean }) {
  const tone = hide || score == null
    ? 'text-ghost'
    : winner
      ? 'text-ink'
      : 'text-faint'
  return (
    <span className={`text-3xl font-bold tabular-nums leading-none sm:text-4xl ${tone}`}>
      {hide ? <Hidden /> : score == null ? '–' : score}
    </span>
  )
}

function Linescore({ game, hideScores }: { game: GameBoxScore; hideScores: boolean }) {
  if (game.periods.length === 0 || hideScores) return null
  const row = (team: BoxTeamBox) => (
    <tr className="border-t border-line-soft">
      <th className="px-2 py-1.5 text-left font-semibold text-ink-3">{team.abbreviation}</th>
      {game.periods.map((_, index) => (
        <td key={index} className="px-2 py-1.5 text-center tabular-nums text-ink-4">
          <StatCell value={team.linescores[index] ?? ''} hide={false} />
        </td>
      ))}
      <td className={`px-2 py-1.5 text-center font-bold tabular-nums ${team.winner ? 'text-ink' : 'text-muted'}`}>
        <StatCell value={team.score == null ? '' : String(team.score)} hide={false} />
      </td>
    </tr>
  )
  return (
    <div className="overflow-x-auto">
      <table className="mx-auto text-xs">
        <caption className="sr-only">Score by period</caption>
        <thead>
          <tr className="text-2xs uppercase tracking-wide text-faint">
            <th className="px-2 py-1" />
            {game.periods.map(period => (
              <th key={period} className="px-2 py-1 text-center font-medium">{period}</th>
            ))}
            <th className="px-2 py-1 text-center font-semibold text-muted">T</th>
          </tr>
        </thead>
        <tbody>
          {row(game.away)}
          {row(game.home)}
        </tbody>
      </table>
    </div>
  )
}

export function ZValue({ z }: { z: number }) {
  const tone = z >= 0.5
    ? 'font-semibold text-good'
    : z <= -0.5
      ? 'text-bad'
      : 'text-ink-3'
  return <span className={tone}>{signedZ(z)}</span>
}

const TAG_CLASS = 'inline-block rounded bg-tint-indigo px-1.5 py-0.5 align-middle text-3xs font-semibold text-alt-ink'

/**
 * The fantasy team that had the player that night. `full` shows the team's
 * name (roomy places like Lines of the night); otherwise the abbreviation,
 * which a tap swaps for the full name (phones have no hover title).
 */
export function FantasyTeamTag({ value, full = false, showLineup = true }: {
  value: FantasyNightContext | undefined
  full?: boolean
  /** Show started / bench dot for rostered players. */
  showLineup?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  if (!value) return <span className="text-ghost">—</span>
  if (!value.fantasy_team) {
    return <span className="text-3xs font-semibold uppercase text-faint" title="Free agent that night">FA</span>
  }
  const lineup = showLineup ? fantasyLineupState(value) : null
  const name = value.fantasy_team_name ?? value.fantasy_team
  const teamEl = (() => {
    if (full) return <span className={`${TAG_CLASS} min-w-0 max-w-full truncate`}>{name}</span>
    if (name === value.fantasy_team) return <span className={TAG_CLASS}>{name}</span>
    return (
      <button
        type="button"
        onClick={() => setExpanded(current => !current)}
        aria-expanded={expanded}
        aria-label={expanded ? `${name}, show abbreviation` : `${value.fantasy_team}: ${name}`}
        title={name}
        className={`${TAG_CLASS} cursor-pointer whitespace-nowrap hover:bg-chip-indigo focus:outline-none focus-visible:ring-2 focus-visible:ring-focus`}
      >
        {expanded ? name : value.fantasy_team}
      </button>
    )
  })()
  return (
    <span className="inline-flex items-center gap-1">
      {teamEl}
      {lineup && <FantasyLineupMark state={lineup} compact />}
    </span>
  )
}

const MINE_ROW = 'bg-tint-blue'
const MINE_EDGE = 'shadow-mine'

function isMine(ids: ReadonlySet<string> | undefined, playerId: string | number | null | undefined): boolean {
  return Boolean(ids && playerId != null && playerId !== '' && ids.has(String(playerId)))
}

function PlayerTable({ team, hideScores, values, fantasyPlayers, mineIds, live, zSource }: {
  team: BoxTeamBox
  hideScores: boolean
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
  mineIds?: ReadonlySet<string>
  live: boolean
  zSource?: ZScoreSource
}) {
  const groups = lineupGroups(team, live)
  const starterIds = live ? new Set(team.starters.map(player => player.player_id || player.name)) : null
  const accent = team.color ? `#${team.color}` : undefined
  // Photo, the live dot, and the status marks scroll away. Only the name stays pinned.
  const lead = (live ? 1 : 0) + 3 + (values ? 2 : 0)

  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2" style={accent ? { borderTop: `3px solid ${accent}`, paddingTop: '0.75rem' } : undefined}>
        <TeamMark team={team} />
        <div className="min-w-0">
          <Heading as="h3" size="small" className="font-semibold truncate">{team.name}</Heading>
          {team.record && !hideScores && (
            <p className="text-2xs text-faint">{team.record}</p>
          )}
        </div>
      </div>
      {groups.length === 0 ? (
        <p className="py-6 text-sm text-faint">The box score is not available yet.</p>
      ) : hideScores ? (
        <NameList groups={groups} teamName={team.name} mineIds={mineIds} live={live} starterIds={starterIds} values={values} fantasyPlayers={fantasyPlayers} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="min-w-full text-xs">
            <caption className="sr-only">{team.name} box score</caption>
            <thead className="bg-sunken text-2xs uppercase tracking-wide text-muted">
              <tr>
                {live && <th className="p-0" aria-hidden="true" />}
                <th className="p-0" aria-hidden="true" />
                <th className="sticky left-0 z-20 whitespace-nowrap bg-sunken px-3 py-2 text-left font-semibold">Player</th>
                <th className="p-0" aria-hidden="true" />
                {values && (
                  <>
                    <th className="px-2 py-2 text-left font-semibold" title="Fantasy team that rostered him on the night of the game">Fantasy</th>
                    <th className="px-2 py-2 text-right font-semibold" title="This game versus the league average, equal weights. The average of each category's z-score. 0 matches the league average.">Z</th>
                  </>
                )}
                {BOX_LINE_COLUMNS.map(column => (
                  <th
                    key={column.key}
                    className="px-2 py-2 text-right font-semibold"
                    title={column.key === 'usg' ? "Share of the team's possessions used while he was on the floor" : undefined}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map(group => (
              <tbody key={group.label}>
                <tr>
                  <th
                    colSpan={BOX_LINE_COLUMNS.length + lead}
                    className="bg-sunken px-3 py-1 text-left text-3xs font-semibold uppercase tracking-wider text-faint"
                  >
                    <span className={`sticky left-3 inline-flex items-center gap-1.5 ${group.label === 'On the court' ? 'text-good' : ''}`}>
                      {group.label === 'On the court' && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />}
                      {group.label}
                    </span>
                  </th>
                </tr>
                {group.players.map(player => (
                  <PlayerRow
                    key={player.player_id || player.name}
                    player={player}
                    values={values}
                    fantasyPlayers={fantasyPlayers}
                    mine={isMine(mineIds, player.player_id)}
                    live={live}
                    started={starterIds?.has(player.player_id || player.name) ?? false}
                    zSource={zSource}
                  />
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr className="border-t-2 border-line font-semibold">
                {live && <td />}
                <td />
                <th className="sticky left-0 z-10 bg-surface px-3 py-2 text-left text-ink-2">Total</th>
                <td />
                {values && <td colSpan={2} />}
                {BOX_LINE_COLUMNS.map(column => (
                  <td key={column.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-ink-2">
                    {column.key === 'usg' ? null : <StatCell value={team.totals[column.key]} hide={false} />}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {!hideScores && <Shooting team={team} />}
      {team.did_not_play.length > 0 && (
        <p className="mt-2 text-2xs leading-relaxed text-faint">
          <span className="font-semibold uppercase tracking-wide">Did not play </span>
          {team.did_not_play.map((player, index) => {
            const label = hideScores || !player.reason ? player.name : `${player.name} (${player.reason})`
            const mine = isMine(mineIds, player.player_id)
            return (
              <span key={player.player_id || player.name}>
                {index > 0 && ', '}
                <span className={mine ? 'rounded-sm bg-chip-blue px-0.5 font-medium text-title-blue' : undefined}>
                  {player.jersey && <span className="mr-1 tabular-nums font-medium text-muted">{player.jersey}</span>}
                  <span>{label}</span>
                </span>
              </span>
            )
          })}
        </p>
      )}
    </div>
  )
}

function PlayerMarks({ player, nameOnly = false, started = false, position = true }: { player: BoxPlayerLine; nameOnly?: boolean; started?: boolean; position?: boolean }) {
  return (
    <>
      {position && !nameOnly && player.position && <span className="shrink-0 text-3xs font-normal text-faint">{player.position}</span>}
      {started && (
        <span className="shrink-0 text-3xs font-medium text-faint" title="Starting five">
          Started
        </span>
      )}
      <PlayerStatus ejected={player.ejected} fouledOut={!nameOnly && fouledOut(player.pf)} />
    </>
  )
}

function PlayerName({ player, live, nameOnly = false, started = false }: { player: BoxPlayerLine; live: boolean; nameOnly?: boolean; started?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {live && player.on_court && <OnCourtDot />}
      <PlayerHeadshot playerId={player.player_id} size={28} />
      <JerseyNumber jersey={player.jersey} />
      <PlayerNameLink
        name={player.name}
        playerId={player.player_id}
        className="text-ink-2 hover:underline"
      />
      <PlayerMarks player={player} nameOnly={nameOnly} started={started} />
    </span>
  )
}

function NameList({ groups, teamName, mineIds, live, starterIds, values, fantasyPlayers }: {
  groups: { label: string; players: BoxPlayerLine[] }[]
  teamName: string
  mineIds?: ReadonlySet<string>
  live: boolean
  starterIds: ReadonlySet<string> | null
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
}) {
  return (
    <div className="rounded-lg border border-line">
      {groups.map(group => (
        <div key={group.label}>
          <p className={`bg-table-head/80 px-3 py-1 text-3xs font-semibold uppercase tracking-wider ${group.label === 'On the court' ? 'text-good' : 'text-faint'}`}>
            {group.label}
          </p>
          <ul>
            {group.players.map(player => (
              <li key={player.player_id || player.name} className={`flex items-center justify-between gap-2 border-t border-line-soft px-3 py-1.5 text-xs font-medium ${isMine(mineIds, player.player_id) ? `${MINE_ROW} ${MINE_EDGE}` : ''}`}>
                <PlayerName player={player} live={live} nameOnly started={starterIds?.has(player.player_id || player.name) ?? false} />
                <FantasyTeamTag value={resolveFantasyContext(player.player_id, values, fantasyPlayers)} showLineup={Boolean(values || fantasyPlayers)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="sr-only">{teamName} players. Stats are hidden.</p>
    </div>
  )
}

function PlayerRow({
  player,
  values,
  fantasyPlayers,
  mine,
  live,
  started,
  zSource,
}: {
  player: BoxPlayerLine
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
  mine: boolean
  live: boolean
  started: boolean
  zSource?: ZScoreSource
}) {
  const value = resolveFantasyContext(player.player_id, values, fantasyPlayers)
  const slateValue = values?.get(String(player.player_id))
  return (
    <tr className={`border-t border-line-soft ${mine ? MINE_ROW : ''}`}>
      {live && (
        <td className="whitespace-nowrap py-1.5 pl-3 pr-1 text-left align-middle">
          {player.on_court && <OnCourtDot />}
        </td>
      )}
      <td className="py-1.5 pl-1.5 pr-1 align-middle">
        <PlayerHeadshot playerId={player.player_id} size={28} />
      </td>
      <th className={`sticky left-0 z-10 py-1.5 pl-1.5 pr-1.5 text-left align-middle font-medium ${mine ? `${MINE_ROW} ${MINE_EDGE}` : 'bg-surface'}`}>
        <span className="flex items-center gap-1.5">
          <JerseyNumber jersey={player.jersey} />
          <span className={`leading-snug ${nameCellWrapClass(player.name)}`}>
            <PlayerNameLink
              name={wrapFriendlyName(player.name)}
              playerId={player.player_id}
              className="text-ink-2 hover:underline"
            />
          </span>
          {player.position && <span className="shrink-0 text-3xs font-normal text-faint">{player.position}</span>}
        </span>
      </th>
      <td className="whitespace-nowrap py-1.5 pr-2 text-left align-middle">
        <span className="inline-flex items-center gap-1.5">
          <PlayerMarks player={player} started={started} position={false} />
        </span>
      </td>
      {values && (
        <>
          <td className="whitespace-nowrap px-2 py-1.5 text-left">
            <FantasyTeamTag value={value} />
          </td>
          <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
            {slateValue && zSource ? (
              <ZScoreButton z={slateValue.z} name={player.name} playerId={player.player_id} live={live} stats={slateValue.stats} source={zSource} />
            ) : slateValue ? (
              <ZValue z={slateValue.z} />
            ) : (
              <span className="text-ghost">—</span>
            )}
          </td>
        </>
      )}
      {BOX_LINE_COLUMNS.map(column => (
        <td key={column.key} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-ink-3">
          <StatCell value={player[column.key]} hide={false} emphasize={column.key === 'plus_minus'} alert={column.key === 'pf' && fouledOut(player.pf)} />
        </td>
      ))}
    </tr>
  )
}

function Shooting({ team }: { team: BoxTeamBox }) {
  const items = [
    { label: 'FG%', value: team.shooting.fg_pct },
    { label: '3P%', value: team.shooting.fg3_pct },
    { label: 'FT%', value: team.shooting.ft_pct },
    { label: 'Paint', value: team.shooting.points_in_paint },
    { label: 'Fast break', value: team.shooting.fast_break_points },
    { label: 'Off turnovers', value: team.shooting.turnover_points },
    { label: 'Biggest lead', value: team.shooting.largest_lead },
  ].filter(item => item.value)
  if (items.length === 0) return null
  return (
    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-muted">
      {items.map(item => (
        <div key={item.label} className="flex gap-1">
          <dt>{item.label}</dt>
          <dd className="font-semibold tabular-nums text-ink-3">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function TipCountdown({ startTime }: { startTime: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [startTime])
  const label = countdownLabel(startTime, now)
  if (!label) return null
  return (
    <p className="bxs-tip">
      {label !== 'Starting soon' && <span className="bxs-meta">Starts in</span>}
      <strong>{label}</strong>
    </p>
  )
}

function PregameSide({ team, players, mineIds, hideUnrostered, fantasyPlayers, active }: {
  team: BoxTeamBox
  players: PregamePlayer[]
  mineIds?: ReadonlySet<string>
  hideUnrostered: boolean
  fantasyPlayers?: Record<string, FantasyNightContext>
  active: boolean
}) {
  const accent = /^[0-9a-f]{6}$/i.test(team.color) ? `#${team.color}` : undefined
  const rostered = players.filter(player => player.rostered).length
  return (
    <div className="bxs-roster-card" data-active={active || undefined} style={{ borderBlockStartColor: accent }}>
      <div className="bxs-roster-team">
        <TeamMark team={team} />
        <div className="min-w-0">
          <h3>{team.name}</h3>
          <p className="bxs-meta">{rostered} rostered{!hideUnrostered && ` · ${players.length} players`}</p>
        </div>
      </div>
      {players.length === 0 ? (
        <p className="bxs-empty">{hideUnrostered ? 'No rostered players.' : 'No players.'}</p>
      ) : (
        <ul className="bxs-roster-list">
          {players.map(player => {
            const mine = isMine(mineIds, player.playerId)
            return (
              <li key={player.playerId ?? player.name} className="bxs-roster-row" data-mine={mine || undefined}>
                <PlayerHeadshot playerId={player.playerId} size={32} />
                <div className="bxs-player-copy">
                  <PlayerNameLink name={player.name} playerId={player.playerId} className="bxs-player-name" />
                  <div className="bxs-player-tags">
                    {player.position && <span className="bxs-meta">{player.position}</span>}
                    {player.injury && <InjuryBadge info={badgeFromStatus(player.name, player.injury, player.injurySource)} />}
                    {mine && <span className="bxs-mine">My team</span>}
                  </div>
                </div>
                <div className="bxs-pregame-owner">
                  <FantasyTeamTag
                    value={resolveFantasyContext(player.playerId, undefined, fantasyPlayers) ?? {
                      fantasy_team: player.fantasyTeam,
                      fantasy_team_name: player.fantasyTeamName,
                      lineup_slot: null,
                      started: null,
                    }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function PregameRosters({ game, players, loading, error, mineIds, fantasyPlayers }: {
  game: GameBoxScore
  players: { away: PregamePlayer[]; home: PregamePlayer[] } | null
  loading: boolean
  error: boolean
  mineIds?: ReadonlySet<string>
  fantasyPlayers?: Record<string, FantasyNightContext>
}) {
  const [hideUnrostered, setHideUnrostered] = useState(false)
  const [side, setSide] = useState<'away' | 'home'>('away')
  const headingId = useId()
  const visible = (side: PregamePlayer[]) => hideUnrostered ? side.filter(player => player.rostered) : side
  return (
    <section className="bxs-surface bxs-pregame" aria-labelledby={headingId}>
      <div className="bxs-pregame-head">
        <div>
          <h2 id={headingId}>Pregame rosters</h2>
          <p className="bxs-meta">NBA depth charts and fantasy ownership</p>
        </div>
        <TipCountdown startTime={game.start_time} />
      </div>
      <div className="bxs-pregame-controls">
        <label className="bxs-roster-filter">
          <Checkbox role="switch" checked={hideUnrostered} onChange={event => setHideUnrostered(event.target.checked)} />
          <span>Rostered players only</span>
          <span className="bxs-roster-filter-track" aria-hidden="true" />
        </label>
        {players && (
          <div className="bxs-segmented bxs-roster-chooser" role="group" aria-label="Pregame NBA team">
            {(['away', 'home'] as const).map(key => (
              <button key={key} type="button" aria-pressed={side === key} aria-label={game[key].name} onClick={() => setSide(key)}>
                <TeamMark team={game[key]} size="sm" />
                {game[key].abbreviation}
              </button>
            ))}
          </div>
        )}
      </div>
      {loading && <p className="bxs-empty" role="status">Loading rosters…</p>}
      {error && <p className="bxs-empty" data-error role="status">Could not load the rosters.</p>}
      {players && (
        <div className="bxs-roster-sides">
          {(['away', 'home'] as const).map(key => (
            <PregameSide key={key} team={game[key]} players={visible(players[key])} mineIds={mineIds} hideUnrostered={hideUnrostered} fantasyPlayers={fantasyPlayers} active={side === key} />
          ))}
        </div>
      )}
    </section>
  )
}

export default function BoxScorePanel({
  game,
  hideScores,
  revealed = false,
  onToggleReveal,
  values,
  fantasyPlayers,
  pregame,
  pregameLoading = false,
  pregameError = false,
  mineIds,
  zSource,
}: {
  game: GameBoxScore
  hideScores: boolean
  revealed?: boolean
  onToggleReveal?: () => void
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
  pregame?: { away: PregamePlayer[]; home: PregamePlayer[] } | null
  pregameLoading?: boolean
  pregameError?: boolean
  mineIds?: ReadonlySet<string>
  zSource?: ZScoreSource
}) {
  const [side, setSide] = useState<'away' | 'home'>('away')
  const spoilable = hideScores && game.status !== 'scheduled'
  const hide = spoilable && !revealed
  const shown = side === 'away' ? game.away : game.home
  const awaitingTip = game.status === 'scheduled'
    && game.away.starters.length === 0
    && game.away.bench.length === 0
    && game.home.starters.length === 0
    && game.home.bench.length === 0
  const attendance = game.attendance ? `Attendance ${game.attendance.toLocaleString()}` : ''
  const when = gameClockLabel(game.status, game.status_detail, game.start_time, hide)
  const center = game.status === 'scheduled'
    ? (localClock(game.start_time) || 'Upcoming')
    : when
  const meta = [when, game.venue, attendance].filter(Boolean).join(' · ')

  return (
    <Card as="section" look="outlined" className="rounded-xl shadow-sm p-4 sm:p-6">
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <TeamHeader team={game.away} hide={hide} align="left" />
        <div className="hidden max-w-[9rem] text-center sm:block">
          <p className={`text-2xs font-semibold uppercase tracking-wide ${game.status === 'live' ? 'text-bad' : 'text-muted'}`}>
            {center}
          </p>
        </div>
        <TeamHeader team={game.home} hide={hide} align="right" />
      </div>
      {meta && <p className="mt-3 text-center text-2xs text-faint">{meta}</p>}
      {spoilable && onToggleReveal && (
        <div className="mt-3 flex justify-center">
          <Button variant="plain" size="bare"
            onClick={onToggleReveal}
            className={revealed
              ? 'rounded-full px-3 py-1.5 text-xs font-semibold text-muted ring-1 ring-line-card hover:text-ink-2'
              : 'rounded-full bg-alt px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90'}
          >
            {revealed ? 'Hide this game again' : 'Show this game'}
          </Button>
        </div>
      )}
      <div className="mt-4">
        <Linescore game={game} hideScores={hide} />
      </div>

      {awaitingTip ? (
        <PregameRosters game={game} players={pregame ?? null} loading={pregameLoading} error={pregameError} mineIds={mineIds} fantasyPlayers={fantasyPlayers} />
      ) : (
        <>
          <Tray role="tablist" aria-label="Team" className="mt-5 grid grid-cols-2 gap-1">
            {(['away', 'home'] as const).map(key => {
              const team = game[key]
              const selected = side === key
              return (
                <Toggle
                  on={selected}
                  look="tray"
                  key={key}
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSide(key)}
                  className="px-2 py-2 text-sm font-semibold"
                >
                  {team.abbreviation}
                </Toggle>
              )
            })}
          </Tray>
          <div className="mt-4">
            <PlayerTable
              team={shown}
              hideScores={hide}
              values={hide ? undefined : values}
              fantasyPlayers={fantasyPlayers}
              mineIds={mineIds}
              live={game.status === 'live'}
              zSource={zSource}
            />
          </div>
        </>
      )}
      {!hide && <PlayByPlay game={game} mineIds={mineIds} />}
      {!hide && !awaitingTip && <RotationCard game={game} side={side} mineIds={mineIds} />}
    </Card>
  )
}

function TeamHeader({ team, hide, align }: { team: BoxTeamBox; hide: boolean; align: 'left' | 'right' }) {
  const end = align === 'right'
  return (
    <div className={`flex min-w-0 items-center gap-2 sm:gap-3 ${end ? 'flex-row-reverse text-right' : ''}`}>
      <TeamMark team={team} size="lg" />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink sm:text-base">{team.short_name || team.name}</p>
        {team.record && !hide && <p className="text-2xs text-faint">{team.record}</p>}
        <div className={`mt-1 ${end ? 'flex justify-end' : ''}`}>
          <ScoreFigure score={team.score} hide={hide} winner={team.winner && !hide} />
        </div>
      </div>
    </div>
  )
}
