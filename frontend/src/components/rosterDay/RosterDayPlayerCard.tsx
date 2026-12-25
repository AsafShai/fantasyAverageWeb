import type { RosterDayPlayer, RosterDay, PlayerMatchup } from '../../types/api'
import type { InjuryBadgeInfo } from '../../types/injury'
import { isBench, pct } from '../../utils/rosterDay'
import { SlotPill, GameTag } from './rosterDayCells'
import { oppLabel, hasLine, rosterDayStatsToPlayerStats, NO_GAME_TODAY } from './rosterDayLine'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { nameCellWrapClass, wrapFriendlyName } from '../../utils/wrapName'
import PlayerNameLink from '../PlayerNameLink'
import { MOVE_CHIP } from '../rosterDay.tones'
import InjuryBadge from '../InjuryBadge'
import { MatchupCell, MatchupExpandPanel } from '../MatchupDisplay'

export function RosterDayMobilePlayerCard({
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
