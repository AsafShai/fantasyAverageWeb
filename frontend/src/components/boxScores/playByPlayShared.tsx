import type { BoxPlay, BoxTeamSide, GameBoxScore } from '../../types/boxScore'
import { Button } from '../../ui'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { periodName } from './playByPlayMatch'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function teamColor(color: string): string | undefined {
  return /^[0-9A-Fa-f]{6}$/.test(color) ? `#${color}` : undefined
}

function MatchupLogo({ team }: { team: BoxTeamSide }) {
  return (
    <img
      src={team.logo || nbaTeamLogoUrl(team.abbreviation, 32)}
      alt=""
      width={14}
      height={14}
      loading="lazy"
      decoding="async"
      className="h-3.5 w-3.5 shrink-0 object-contain"
      onError={event => { event.currentTarget.style.visibility = 'hidden' }}
    />
  )
}

function HighlightNames({ text, names }: { text: string; names: string[] }) {
  if (names.length === 0) return text
  const pattern = new RegExp(`(${[...names].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|')})`, 'g')
  const wanted = new Set(names)
  return text.split(pattern).map((part, index) =>
    wanted.has(part) ? (
      <mark
        key={index}
        data-testid="pbp-mine-name"
        className="rounded bg-chip-blue px-0.5 font-semibold text-on-chip-blue"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

export function PlayRow({ play, game, mineNames, showPeriod, matchup, onOpenMatchup }: {
  play: BoxPlay
  game: GameBoxScore
  mineNames: string[]
  showPeriod: boolean
  matchup?: string
  onOpenMatchup?: () => void
}) {
  if (play.kind === 'period') {
    return (
      <li className="border-t border-line-soft px-3 py-2 text-center text-2xs font-semibold uppercase tracking-wide text-faint">
        {play.text}
      </li>
    )
  }

  const team = play.team_id === game.away.team_id ? game.away : play.team_id === game.home.team_id ? game.home : null
  const awayScored = play.scoring && play.team_id === game.away.team_id
  const homeScored = play.scoring && play.team_id === game.home.team_id
  const quiet = play.kind === 'sub' || play.kind === 'timeout'
  const color = team ? teamColor(team.color) : undefined

  return (
    <li
      className={`flex items-start gap-2 border-t border-line-soft px-2 py-1.5 ${
        play.scoring ? 'bg-chip-emerald/40' : ''
      }`}
      style={color ? { boxShadow: `inset 3px 0 0 ${color}` } : undefined}
    >
      <span className="w-11 shrink-0 pt-0.5 text-right text-2xs tabular-nums text-faint">
        {play.clock}
        {showPeriod && play.period > 0 && (
          <span className="block text-4xs font-semibold uppercase leading-tight text-faint/80">{periodName(play.period)}</span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-xs leading-snug ${quiet ? 'text-faint' : 'text-ink-2'}`}>
          {play.points > 0 && (
            <span className="mr-1.5 inline-block rounded bg-good px-1 py-px text-3xs font-bold tabular-nums text-surface">
              +{play.points}
            </span>
          )}
          <HighlightNames text={play.text} names={mineNames} />
        </p>
        {matchup && onOpenMatchup && (
          <Button
            variant="link"
            size="bare"
            onClick={onOpenMatchup}
            aria-label={matchup}
            className="mt-0.5 inline-flex items-center gap-1 text-2xs font-semibold"
          >
            <MatchupLogo team={game.away} />
            <span>{game.away.abbreviation}</span>
            <span aria-hidden="true">@</span>
            <MatchupLogo team={game.home} />
            <span>{game.home.abbreviation}</span>
          </Button>
        )}
      </div>
      <span className={`w-8 shrink-0 pt-0.5 text-center text-xs tabular-nums ${awayScored ? 'font-bold text-ink' : 'text-faint'}`}>
        {play.away_score}
      </span>
      <span className={`w-8 shrink-0 pt-0.5 text-center text-xs tabular-nums ${homeScored ? 'font-bold text-ink' : 'text-faint'}`}>
        {play.home_score}
      </span>
    </li>
  )
}
