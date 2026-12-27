import type { CSSProperties } from 'react'
import type { RosterDayPlayer, RosterDay, PlayerMatchup, Player } from '../../types/api'
import type { InjuryBadgeInfo } from '../../types/injury'
import { GameLogZ, type ZScoreSource } from '../boxScores/ZScoreBreakdown'
import { isBench, pct } from '../../utils/rosterDay'
import { rosterDayHeatStyle, rosterDayLineStats, rosterDayPlayerZ } from '../../utils/rosterDayZ'
import { SlotPill, GameTag, ProTeamMark, OppBoxLink } from './rosterDayCells'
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
  showZ = false,
  zSource,
  seasonPlayers,
  statHeatmap = false,
  isDarkTheme = false,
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
  showZ?: boolean
  zSource?: ZScoreSource
  seasonPlayers?: Player[]
  statHeatmap?: boolean
  isDarkTheme?: boolean
}) {
  const bench = isBench(player.lineup_slot)
  const s = player.stats
  const opp = oppLabel(day.is_today, player)
  /** Past days: full stat grid. Today with stats hidden: only DNP needs a short line. */
  const showMobileStatsBlock = showStatDetails
    ? !day.is_today || player.status === 'dnp' || hasLine(player)
    : day.is_today && player.status === 'dnp'
  const heat = (columnIndex: number): CSSProperties | undefined =>
    rosterDayHeatStyle(player, columnIndex, statHeatmap, zSource, isDarkTheme)
  const valueTone = (columnIndex: number) =>
    heat(columnIndex) ? 'font-semibold' : `font-semibold ${bench ? 'text-faint' : 'text-ink'}`
  const subTone = (columnIndex: number) =>
    heat(columnIndex) ? 'block text-4xs' : `block text-4xs ${bench ? 'text-ink-4' : 'text-ink-2'}`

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
          <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs leading-snug text-muted">
            <span>{player.positions.join(', ')}</span>
            <span aria-hidden="true">·</span>
            <ProTeamMark abbr={player.pro_team} size={14} />
            <span aria-hidden="true">·</span>
            {player.opponent ? (
              <OppBoxLink date={day.date} gameId={player.game_id} opponent={player.opponent} size={14} />
            ) : (
              <span>{opp}</span>
            )}
            {player.game && <GameTag game={player.game} noSpoilers={noSpoilers} />}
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
                  <div className="grid grid-cols-3 gap-2 text-center text-3xs tabular-nums">
                    <div>
                      <span className="block text-5xs uppercase text-faint">MIN</span>
                      <span className={`font-semibold ${bench ? 'text-faint' : 'text-ink'}`}>{s.minutes}</span>
                    </div>
                    <div style={heat(1)}>
                      <span className="block text-5xs uppercase text-faint">FG%</span>
                      <span className={valueTone(1)}>{pct(s.fgm, s.fga)}</span>
                      <span className={subTone(1)}>
                        {s.fgm}/{s.fga}
                      </span>
                    </div>
                    <div style={heat(2)}>
                      <span className="block text-5xs uppercase text-faint">FT%</span>
                      <span className={valueTone(2)}>{pct(s.ftm, s.fta)}</span>
                      <span className={subTone(2)}>
                        {s.ftm}/{s.fta}
                      </span>
                    </div>
                    <div style={heat(3)}>
                      <span className="block text-5xs uppercase text-faint">3PM</span>
                      <span className={valueTone(3)}>{s.three_pm}</span>
                    </div>
                    <div style={heat(4)}>
                      <span className="block text-5xs uppercase text-faint">REB</span>
                      <span className={valueTone(4)}>{s.reb}</span>
                    </div>
                    <div style={heat(5)}>
                      <span className="block text-5xs uppercase text-faint">AST</span>
                      <span className={valueTone(5)}>{s.ast}</span>
                    </div>
                    <div style={heat(6)}>
                      <span className="block text-5xs uppercase text-faint">STL</span>
                      <span className={valueTone(6)}>{s.stl}</span>
                    </div>
                    <div style={heat(7)}>
                      <span className="block text-5xs uppercase text-faint">BLK</span>
                      <span className={valueTone(7)}>{s.blk}</span>
                    </div>
                    <div style={heat(8)}>
                      <span className="block text-5xs uppercase text-faint">PTS</span>
                      <span className={valueTone(8)}>{s.pts}</span>
                    </div>
                    {showZ && (
                      <div>
                        <span className="block text-5xs uppercase text-faint">Z</span>
                        <GameLogZ
                          z={rosterDayPlayerZ(player, seasonPlayers, zSource)}
                          name={player.player_name}
                          playerId={String(player.player_id)}
                          stats={rosterDayLineStats(s)}
                          source={zSource}
                        />
                      </div>
                    )}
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
