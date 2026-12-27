import { useState, useMemo, Fragment } from 'react'
import type { RosterDay, PlayerMatchup, Player } from '../types/api'
import { GameLogZ, type ZScoreSource } from './boxScores/ZScoreBreakdown'
import { rosterDayHeatStyle, rosterDayLineStats, rosterDayPlayerZ } from '../utils/rosterDayZ'
import { useInjuryBadges } from '../hooks/useInjuryBadges'
import { lineupSlotOrder, rosterDayPlayerPlayed, starterTotals, liveRosterMoment, isBench, rosterDayMatchup } from '../utils/rosterDay'
import { SlotPill, GameTag, ProTeamMark, OppBoxLink } from './rosterDay/rosterDayCells'
import { INFO_COLUMNS, STAT_HEADER_COLUMNS, hasLine, statCells, rosterDayStatsToPlayerStats, NO_GAME_TODAY, TH } from './rosterDay/rosterDayLine'
import { nameCellWrapClass, wrapFriendlyName } from '../utils/wrapName'
import { PlayerHeadshot } from './PlayerHeadshot'
import PlayerNameLink from './PlayerNameLink'
import { MOVE_CHIP } from './rosterDay.tones'
import InjuryBadge from './InjuryBadge'
import { injuryBadgeFor } from '../utils/injuryBadges'
import { MatchupCell, MatchupExpandRow } from './MatchupDisplay'
import { MovesStrip } from './rosterDay/MovesStrip'
import { RosterDayMobilePlayerCard } from './rosterDay/RosterDayPlayerCard'
import { RosterDayMobileStartersTotals, RosterDayDesktopStartersTotalsRow } from './rosterDay/RosterDayTotals'
import { Loading, SkeletonRows, Table } from '../ui'
import './MatchupDisplay.css'

export function RosterDayContent({
  day,
  loading,
  matchups,
  onlyPlayed = false,
  noSpoilers = false,
  zSource,
  seasonPlayers,
  statHeatmap = false,
  isDarkTheme = false,
}: {
  day: RosterDay | undefined
  loading: boolean
  /** Today's matchups by player name. */
  matchups?: Map<string, PlayerMatchup>
  /** Hide players who did not play: past days, and today once games are counted live. */
  onlyPlayed?: boolean
  /** Box Scores' No spoilers: no results, scores or live lines; today shows opponents only. */
  noSpoilers?: boolean
  zSource?: ZScoreSource
  seasonPlayers?: Player[]
  statHeatmap?: boolean
  isDarkTheme?: boolean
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
  /** Past days: Z of each line, and heatmap colours when the toggle is on. */
  const showZ = Boolean(day && !day.is_today && showStatColumns)
  const showHeat = showZ && statHeatmap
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
    (showStatColumns ? STAT_HEADER_COLUMNS.length : 0) +
    (showZ ? 1 : 0)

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
          <td className="whitespace-nowrap text-faint">
            <SlotPill slot={player.lineup_slot} activeTitle="Lineup slot at lock" />
          </td>
          <th scope="row" className={`ui-row-name ${nameCellWrapClass(player.player_name)} font-medium text-ink sticky left-0 z-10 border-r border-line-card ${stickyBg}`}>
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
          </th>
          {day.is_today && (
            <td className="whitespace-nowrap align-top">
              <InjuryBadge info={injuryBadgeFor(injuryBadges, player.player_name)} />
            </td>
          )}
          {day.is_today && (
            <td className="whitespace-nowrap align-top">
              <MatchupCell
                matchup={matchup}
                isExpanded={isExpanded}
                onToggle={() => toggleMatchupExpand(player.player_name)}
                playerStats={rosterDayStatsToPlayerStats(player.stats)}
              />
            </td>
          )}
          <td className="whitespace-nowrap text-muted">{player.positions.join(', ')}</td>
          <td className="whitespace-nowrap text-muted">
            <ProTeamMark abbr={player.pro_team} />
          </td>
          <td className={`whitespace-nowrap ${bench ? 'text-faint' : 'text-ink'}`}>
            {player.opponent ? (
              <OppBoxLink date={day.date} gameId={player.game_id} opponent={player.opponent}>
                <GameTag game={player.game} noSpoilers={noSpoilers} />
              </OppBoxLink>
            ) : day.is_today ? (
              <span className="mq-no-game text-muted">{NO_GAME_TODAY}</span>
            ) : (
              <span className="mq-no-game">—</span>
            )}
          </td>
          {cells.map((value, i) => (
            <td key={i} className={`w-px whitespace-nowrap text-center ${tone}`} style={showHeat ? rosterDayHeatStyle(player, i, true, zSource, isDarkTheme) : undefined}>{value}</td>
          ))}
          {showZ && (
            <td className="w-px whitespace-nowrap text-center">
              <GameLogZ
                z={rosterDayPlayerZ(player, seasonPlayers, zSource)}
                name={player.player_name}
                playerId={String(player.player_id)}
                stats={player.stats ? rosterDayLineStats(player.stats) : null}
                source={zSource}
              />
            </td>
          )}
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
                        showZ={showZ}
                        zSource={zSource}
                        seasonPlayers={seasonPlayers}
                        statHeatmap={showHeat}
                        isDarkTheme={isDarkTheme}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {showStatColumns && (
            <RosterDayMobileStartersTotals
              day={day}
              totals={totals}
              showZ={showZ}
              seasonPlayers={seasonPlayers}
              zSource={zSource}
            />
          )}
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
                        showZ={showZ}
                        zSource={zSource}
                        seasonPlayers={seasonPlayers}
                        statHeatmap={showHeat}
                        isDarkTheme={isDarkTheme}
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
        <Table aria-label="Roster of the day" size="roomy" head="own" data-testid="roster-day-table" boxClassName="mr-tm-daily hidden sm:block mq-scroll-container" className="border-separate border-spacing-0 [&_th]:border-b [&_td]:border-b [&_th]:border-line-card [&_td]:border-line-card">
          <thead className="sticky top-0 z-20 bg-sunken">
            <tr>
              <th scope="col" className={`${TH} text-left`}>Slot</th>
              <th scope="col" className={`${TH} sticky left-0 z-10 border-r border-line-card bg-sunken text-left`}>
                Player
              </th>
              {day.is_today && (
                <th scope="col" className={`${TH} text-left`}>Status</th>
              )}
              {day.is_today && (
                <th scope="col" className={`${TH} text-left`}>Matchup</th>
              )}
              {INFO_COLUMNS.map(column => (
                <th scope="col" key={column.key} className={`${TH} text-${column.align}`}>
                  {column.label}
                </th>
              ))}
              {showStatColumns &&
                STAT_HEADER_COLUMNS.map(column => (
                  <th scope="col" key={column.label} className={`${TH} w-px text-${column.align}`}>
                    {column.label}
                  </th>
                ))}
              {showZ && (
                <th scope="col" className={`${TH} w-px text-center`}>Z</th>
              )}
            </tr>
          </thead>
          <tbody className="bg-surface">
            {mobileGroups.starters.map(renderDesktopPlayerRow)}
            {showStatColumns && (
              <RosterDayDesktopStartersTotalsRow
                day={day}
                totals={totals}
                showStatColumns={showStatColumns}
                showZ={showZ}
                seasonPlayers={seasonPlayers}
                zSource={zSource}
              />
            )}
            {mobileGroups.bench.map(renderDesktopPlayerRow)}
          </tbody>
        </Table>
        </>
      )}
    </>
  )
}
