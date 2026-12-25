import { useState } from 'react'
import { ON_COURT_DOT_CLASS, ON_COURT_MARK_TEXT_CLASS, fantasyLineupState, FantasyLineupMark } from '../fantasyLineupMark'
import { signedZ } from '../linesOfTheNightFormat'
import type { FantasyNightContext, BoxPlayerLine } from '../../../types/boxScore'
import { fouledOut } from '../lineupGroups'
import { PlayerHeadshot } from '../../PlayerHeadshot'
import PlayerNameLink from '../../PlayerNameLink'

function Hidden({ label = 'Score hidden' }: { label?: string }) {
  return (
    <span role="img" className="text-ghost" aria-label={label} title="Hidden while No spoilers is on">
      –
    </span>
  )
}

export function StatCell({ value, hide, emphasize = false, alert = false }: { value: string; hide: boolean; emphasize?: boolean; alert?: boolean }) {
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
      role="img"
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

export function TeamMark({ team, size = 'md' }: { team: { logo: string; abbreviation: string; color: string }; size?: 'sm' | 'md' | 'lg' }) {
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

export function ScoreFigure({ score, hide, winner }: { score: number | null; hide: boolean; winner: boolean }) {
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

export function PlayerMarks({ player, nameOnly = false, started = false, position = true }: { player: BoxPlayerLine; nameOnly?: boolean; started?: boolean; position?: boolean }) {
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

export function PlayerName({ player, live, nameOnly = false, started = false }: { player: BoxPlayerLine; live: boolean; nameOnly?: boolean; started?: boolean }) {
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
