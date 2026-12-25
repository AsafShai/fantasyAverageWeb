import { weightsNote, type CategoryWeights } from '../../utils/categoryWeights'
import type { SlatePlayerValue } from '../../types/boxScore'
import { toListHeadshotUrl } from '../../utils/adp'
import { lineSummary, signedZ } from '../boxScores/linesOfTheNightFormat'
import { fantasyLineupState, FantasyLineupMark, ON_COURT_DOT_CLASS, ON_COURT_MARK_TEXT_CLASS } from '../boxScores/fantasyLineupMark'
import type { ShareCardTheme } from './ShareCard'
import { BANNER } from '../../ui/tones'

interface LinesOfTheNightShareCardProps extends ShareCardTheme {
  /** "Sunday, Oct 25" */
  dateLabel: string
  games: number
  players: SlatePlayerValue[]
  /** Card heading. The free-agent tab shares the same layout under its own name. */
  title?: string
  /** The category weights behind the order and the Z. Undefined: even. */
  weights?: CategoryWeights
}

export const CARD_WIDTH = 560

/**
 * Lines of the night as one image: the five best lines of a finished slate,
 * with headshot, NBA team, the fantasy team that had him, the line and its Z.
 * Rendered in the page's document so Tailwind (and `dark`) apply.
 */
export const LinesOfTheNightShareCard = ({
  dateLabel,
  games,
  players,
  title = 'Lines of the night',
  weights,
}: LinesOfTheNightShareCardProps) => (
  <div
    className="overflow-hidden rounded-2xl bg-sunken font-sans text-ink"
    style={{ width: CARD_WIDTH }}
  >
    <div className={`${BANNER.lines} px-5 py-4`}>
      <div className="flex items-center justify-between whitespace-nowrap text-xs font-semibold opacity-90">
        <span>🏀 Fantasy League</span>
        <span>Box scores</span>
      </div>
      <div className="mt-1 whitespace-nowrap text-2xl font-extrabold tracking-tight">🔥 {title}</div>
      <div className="mt-0.5 whitespace-nowrap text-sm text-white/90">
        {dateLabel} · {games} game{games === 1 ? '' : 's'}
      </div>
    </div>
    <ol className="m-4 divide-y divide-line-soft overflow-hidden rounded-xl border border-line bg-surface">
      {players.map((player, index) => (
        <li key={`${player.game_id}-${player.player_id}`} className="flex items-center gap-3 px-4 py-3">
          <span className="w-5 shrink-0 text-center text-lg font-extrabold tabular-nums text-warning-solid">{index + 1}</span>
          <div className="relative h-11 w-11 shrink-0">
            <div className="h-11 w-11 overflow-hidden rounded-full border border-line bg-track">
              <img
                src={toListHeadshotUrl(`https://a.espncdn.com/i/headshots/nba/players/full/${player.player_id}.png`) ?? undefined}
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            {player.team_logo && (
              <img src={player.team_logo} alt="" className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-surface object-contain p-px" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="truncate text-[15px] font-bold">{player.name}</span>
              {player.game_status === 'live' && (
                <span className="inline-flex shrink-0 items-center gap-1 text-3xs font-semibold uppercase tracking-wide text-bad">
                  <span className="h-1.5 w-1.5 rounded-full bg-bad-solid" />
                  Live
                </span>
              )}
              {player.game_status === 'live' && player.on_court && (
                <span className={`inline-flex shrink-0 items-center gap-1 text-3xs font-semibold uppercase tracking-wide ${ON_COURT_MARK_TEXT_CLASS}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />
                  On the court
                </span>
              )}
              {player.fantasy_team ? (
                <span className="inline-flex shrink-0 items-center gap-1">
                  <span className="rounded bg-tint-indigo px-1.5 py-0.5 text-3xs font-semibold text-alt-ink">
                    {player.fantasy_team_name ?? player.fantasy_team}
                  </span>
                  {(() => {
                    const lineup = fantasyLineupState(player)
                    return lineup ? <FantasyLineupMark state={lineup} compact /> : null
                  })()}
                </span>
              ) : (
                <span className="text-3xs font-semibold uppercase text-faint">FA</span>
              )}
            </div>
            <div className="mt-0.5 whitespace-nowrap text-xs text-ink-4">{lineSummary(player)}</div>
            <div className="whitespace-nowrap text-2xs text-faint">
              {player.team_abbr} {player.is_home ? 'vs' : '@'} {player.opponent_abbr} · {player.min} min · {player.fg} FG · {player.ft} FT
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-3xs font-semibold uppercase tracking-wide text-faint">Z</div>
            <div className="text-lg font-bold tabular-nums text-good">{signedZ(player.z)}</div>
          </div>
        </li>
      ))}
    </ol>
    <p className="px-5 pb-4 text-2xs text-muted">
      Z = the line against every player who played that night, over the league's categories, scored like Player Rankings. {weightsNote(weights)}.
    </p>
  </div>
)
