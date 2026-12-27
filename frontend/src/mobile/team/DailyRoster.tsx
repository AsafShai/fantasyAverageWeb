import { useState, useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { RosterDayGame, RosterDayPlayer, PlayerMatchup } from '../../types/api'
import {
  gameLabel,
  rosterDayCanFilterPlayed,
  lineupSlotOrder,
  rosterDayPlayerPlayed,
  isBench,
  starterTotals,
  liveRosterMoment,
  rosterDayNote,
  dayLabel,
  rosterDayMatchup,
  pct,
  moveNote,
  moveTime,
  startersDayLabel,
  rosterDayBoxHref,
} from '../../utils/rosterDay'
import { useSheetHistory, BottomSheet, PhoneButton, Segmented, PhoneCard, PhoneTable, Loading, SkeletonRows } from '../../ui'
import { MatchupExpandPanel } from '../../components/MatchupDisplay'
import type { MobileTeamDetailProps } from './types'
import { useInjuryBadges } from '../../hooks/useInjuryBadges'
import { addDays } from '../../utils/slateWindow'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { NameCell, StatusCell, Th } from './rosterCells'
import { slotOf } from './slotOf'
import { injuryBadgeFor } from '../../utils/injuryBadges'
import { hasLine } from '../../components/rosterDay/rosterDayLine'
import { RosterDayOnlyPlayedToggle } from '../../components/rosterDay/RosterDayControls'
import { NbaTeamLogo } from '../../components/NbaTeamSelect'
import HeatmapStatsSwitch from '../../components/team/HeatmapStatsSwitch'
import { GameLogZ } from '../../components/boxScores/ZScoreBreakdown'
import { rosterDayHeatStyle, rosterDayLineStats, rosterDayPlayerZ } from '../../utils/rosterDayZ'
import { RosterDayTotalsZ } from '../../components/rosterDay/RosterDayTotals'

const MATCHUP_SHEET_ID = 'team-matchup'

function OppCell({
  date,
  gameId,
  opponent,
  matchup,
  playerName,
  onMatchup,
}: {
  date: string
  gameId?: string
  opponent: string
  matchup: PlayerMatchup | undefined
  playerName: string
  onMatchup: (matchup: PlayerMatchup) => void
}) {
  const href = rosterDayBoxHref(date, gameId)
  const mark = (
    <>
      <NbaTeamLogo abbr={opponent} size={14} />
      {opponent}
    </>
  )
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {href ? (
        <Link to={href} className="mr-tm-opp" aria-label={`Box score vs ${opponent}`} title="Box score">
          {mark}
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1">{mark}</span>
      )}
      {matchup && (
        <button type="button" className="mr-tm-opp" onClick={() => onMatchup(matchup)} aria-label={`${playerName} vs ${matchup.opponent}: show matchup and projection`}>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </span>
  )
}

/** The player's game beside his opponent: result, live score and clock, or tip time. */
function GameNote({ game, noSpoilers }: { game?: RosterDayGame; noSpoilers: boolean }) {
  // No spoilers: the line shows the opponent only, as before.
  if (!game || noSpoilers) return null
  const label = gameLabel(game)
  if (!label) return null
  return (
    <span className={`mr-tm-game${game.status === 'live' ? ' mr-tm-game-live' : ''}`} data-testid="roster-game-tag">
      {game.status === 'live' ? `LIVE ${label}` : label}
    </span>
  )
}


/** The matchup projection panel from today's roster, in a bottom sheet. */
function useMatchupSheet() {
  const sheet = useSheetHistory(MATCHUP_SHEET_ID)
  const [matchup, setMatchup] = useState<PlayerMatchup | null>(null)
  const open = (m: PlayerMatchup) => {
    setMatchup(m)
    sheet.show()
  }
  const node = (
    <BottomSheet open={sheet.open && !!matchup} onClose={sheet.hide} title={matchup ? `${matchup.player_name} · vs ${matchup.opponent}` : 'Matchup'}>
      {matchup && <MatchupExpandPanel matchup={matchup} integerProjectionToggle layout="card" minutesStepper />}
    </BottomSheet>
  )
  return { open, node }
}

// ── Daily ──────────────────────────────────────────────────────────────────

export function DailyRoster(p: MobileTeamDetailProps) {
  const { rosterDay: day, rosterDayFetching: fetching, rosterDayError: error } = p
  const [lit, setLit] = useState<{ date: string; id: number } | null>(null)
  const matchupSheet = useMatchupSheet()
  // No spoilers only matters for today: a past day always shows its results.
  const noSpoilers = p.noSpoilers && (day ? day.is_today : p.rosterDayDate >= p.rosterDayLast)
  const canFilterPlayed = Boolean(day && rosterDayCanFilterPlayed(day, noSpoilers))
  const onlyPlayed = canFilterPlayed && p.rosterDayOnlyPlayed
  const players = useMemo(() => {
    if (!day) return []
    const sorted = [...day.players].sort((a, b) => lineupSlotOrder(a.lineup_slot) - lineupSlotOrder(b.lineup_slot))
    return onlyPlayed ? sorted.filter(rosterDayPlayerPlayed) : sorted
  }, [day, onlyPlayed])
  const starterPlayers = useMemo(() => players.filter((x) => !isBench(x.lineup_slot)), [players])
  const benchPlayers = useMemo(() => players.filter((x) => isBench(x.lineup_slot)), [players])
  const totals = useMemo(() => starterTotals(players), [players])
  // Today nobody has played yet: count the starters who have a game instead.
  const starterGames = day?.is_today && !liveRosterMoment(day, noSpoilers) ? players.filter((x) => !isBench(x.lineup_slot) && !!x.opponent).length : totals.games
  const date = p.rosterDayDate
  const first = day?.first_date
  const atStart = !!first && date <= first
  const atToday = date >= p.rosterDayLast
  const litId = day && lit?.date === day.date ? lit.id : null
  const injuryBadges = useInjuryBadges(day?.date ?? date)
  const pick = (id: number) => day && setLit((prev) => (prev?.id === id && prev.date === day.date ? null : { date: day.date, id }))
  const note = day && !fetching ? rosterDayNote(day, undefined, noSpoilers) : fetching ? 'Loading this day…' : ''

  const stepper = (
    <div className="mr-row">
      <PhoneButton className="mr-icon-btn" aria-label="Previous day" disabled={atStart} onClick={() => p.onRosterDate(addDays(date, -1))}>
        ‹
      </PhoneButton>
      <label className="mr-tm-day">
        <span className="mr-select-label">{atToday ? `Today · ${dayLabel(date)}` : dayLabel(date)}</span>
        <span className="mr-caret" aria-hidden="true">▾</span>
        <input
          type="date"
          aria-label="Pick a day"
          value={date}
          min={first}
          max={p.rosterDayLast}
          onChange={(e) => e.target.value && p.onRosterDate(e.target.value)}
        />
      </label>
      <PhoneButton className="mr-icon-btn" aria-label="Next day" disabled={atToday} onClick={() => p.onRosterDate(addDays(date, 1))}>
        ›
      </PhoneButton>
      {!atToday && (
        <PhoneButton size="sm" onClick={() => p.onRosterDate(p.rosterDayLast)}>
          Today
        </PhoneButton>
      )}
    </div>
  )

  if (error && !fetching)
    return (
      <>
        {stepper}
        <ErrorMessage message={getErrorMessage(error, 'Failed to load the roster for this day')} />
      </>
    )
  if (!day)
    return (
      <>
        {stepper}
        <Loading className="min-h-screen"><PhoneCard><SkeletonRows count={13} row="h-9" /></PhoneCard></Loading>
      </>
    )

  // Today: stat columns once tonight's games are counted live.
  const showStats = !day.is_today || liveRosterMoment(day, noSpoilers) !== null
  const showZ = !day.is_today && showStats
  const showHeat = showZ && p.statHeatmap
  // Injury statuses are only known from today on (none for past days).
  const showStatus = day.is_today

  const renderDailyRow = (pl: (typeof players)[number]) => {
    const matchup = rosterDayMatchup(day, pl, p.matchups)
    const muted = showStats && (isBench(pl.lineup_slot) || !hasLine(pl))
    const onCourt = !noSpoilers && pl.status === 'live' && !isBench(pl.lineup_slot) && (pl.stats?.minutes ?? 0) > 0
    const cls = [litId === pl.player_id && 'mr-lit', muted && 'mr-muted', onCourt && 'mr-on-court'].filter(Boolean).join(' ')
    return (
      <tr key={pl.player_id} className={cls || undefined} data-testid="roster-day-row">
        <td className="mr-l">{slotOf(pl.lineup_slot)}</td>
        <th scope="row" className="mr-pin">
          <NameCell
            name={pl.player_name}
            id={pl.player_id}
            tags={
              <>
                {pl.added && <span className="mr-pill mr-square mr-pill-added" title="First day on this roster">Added</span>}
                {pl.dropped && <span className="mr-pill mr-square mr-pill-out" title="Last day on this roster">Dropped</span>}
              </>
            }
          />
        </th>
        {showStatus && <StatusCell injury={injuryBadgeFor(injuryBadges, pl.player_name)} />}
        <td className="mr-l">{pl.positions.join('/')}</td>
        <td className="mr-l">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            {pl.pro_team && pl.pro_team !== 'FA' ? <NbaTeamLogo abbr={pl.pro_team} size={14} /> : null}
            {pl.pro_team}
          </span>
        </td>
        <td className="mr-l whitespace-nowrap">
          {pl.opponent ? (
            <OppCell
              date={day.date}
              gameId={pl.game_id}
              opponent={pl.opponent}
              matchup={matchup}
              playerName={pl.player_name}
              onMatchup={matchupSheet.open}
            />
          ) : (
            <span title={day.is_today ? 'No game today' : 'No game'}>—</span>
          )}
          <GameNote game={pl.game} noSpoilers={noSpoilers} />
        </td>
        {showStats && statCells(pl).map((v, i) => (
          <td key={i} className="mr-c" style={showHeat ? rosterDayHeatStyle(pl, i, true, p.dailyZSource, p.isDarkTheme) : undefined}>{v}</td>
        ))}
        {showZ && (
          <td className="mr-c">
            <GameLogZ
              z={rosterDayPlayerZ(pl, p.dailySeasonPlayers, p.dailyZSource)}
              name={pl.player_name}
              playerId={String(pl.player_id)}
              stats={pl.stats ? rosterDayLineStats(pl.stats) : null}
              source={p.dailyZSource}
            />
          </td>
        )}
      </tr>
    )
  }

  const moveName = (pl: { player_id: number; name: string; on_roster: boolean }, added: boolean) => {
    const cls = added ? 'mr-tm-add' : 'mr-tm-drop'
    const text = `${added ? 'Added' : 'Dropped'} ${pl.name}`
    return pl.on_roster ? (
      <button key={`${added}${pl.player_id}`} type="button" className={cls} aria-pressed={litId === pl.player_id} title="Highlight in the table" onClick={() => pick(pl.player_id)}>
        {text}
      </button>
    ) : (
      <span key={`${added}${pl.player_id}`} className={cls} title="Not on the roster at this day's lock">
        {text}
      </span>
    )
  }

  const statCells = (pl: RosterDayPlayer): ReactNode[] => {
    const s = pl.stats
    if (hasLine(pl) && s)
      return [
        s.minutes,
        <>{pct(s.fgm, s.fga)}<span className="mr-tm-sub">{s.fgm}/{s.fga}</span></>,
        <>{pct(s.ftm, s.fta)}<span className="mr-tm-sub">{s.ftm}/{s.fta}</span></>,
        s.three_pm, s.reb, s.ast, s.stl, s.blk, s.pts,
      ]
    return [pl.status === 'dnp' ? 'DNP' : '—', '—', '—', '—', '—', '—', '—', '—', '—']
  }

  return (
    <>
      {stepper}
      {day.is_today && (
        <Segmented
          label="Spoiler visibility"
          options={[{ value: 'full', label: 'Full box' }, { value: 'hide', label: '🚫 No spoilers' }]}
          value={noSpoilers ? 'hide' : 'full'}
          onChange={(v) => p.onNoSpoilers(v === 'hide')}
        />
      )}
      {canFilterPlayed && (
        <div className="mr-tm-daily-filter">
          <RosterDayOnlyPlayedToggle compact checked={p.rosterDayOnlyPlayed} onChange={p.onRosterDayOnlyPlayed} />
        </div>
      )}
      {!day.is_today && (
        <div className="mr-row">
          <HeatmapStatsSwitch on={p.statHeatmap} onChange={p.onStatHeatmap} />
        </div>
      )}
      {note && <span className="mr-meta" data-testid="roster-day-note">{note}</span>}
      <PhoneCard title="Moves" action={day.moves.length ? <span className="mr-meta">{day.moves.length} {day.is_today ? 'today' : 'this day'}</span> : undefined} data-testid="roster-day-moves">
        {day.moves.length === 0 ? (
          <span className="mr-meta">No adds or drops this day</span>
        ) : (
          <div>
            {day.moves.map((m) => {
              const extra = moveNote(m, day.date)
              return (
                <div key={m.id} className="mr-tm-move-row" data-testid="roster-day-move">
                  <span className="mr-meta">
                    {moveTime(m, day.date)}
                    {extra && ` · ${extra}`}
                  </span>
                  <span className="mr-tm-names">
                    {m.added.map((x) => moveName(x, true))}
                    {m.dropped.map((x) => moveName(x, false))}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </PhoneCard>
      <PhoneCard
        title="Roster"
        action={<span className="mr-meta">Starters ({startersDayLabel(day, noSpoilers)}) · {starterGames} {starterGames === 1 ? 'game' : 'games'}</span>}
        className="mr-tm-table"
      >
        {players.length === 0 ? (
          <span className="mr-meta">
            {onlyPlayed && day.players.length > 0 ? 'No players logged a game this day.' : 'No roster for this day.'}
          </span>
        ) : (
          <PhoneTable aria-label="Roster for the day" data-testid="roster-day-table" boxClassName="mr-noscroll" box={{ role: 'region', 'aria-label': 'Roster for the day', tabIndex: 0 }}>
            <thead>
              <tr>
                <Th label="SLOT" className="mr-l" />
                <Th label="PLAYER" pinned />
                {showStatus && <Th label="STATUS" className="mr-l" />}
                <Th label="POS" className="mr-l" />
                <Th label="PRO" className="mr-l" />
                <Th label="OPP" className="mr-l" />
                {showStats && ['MIN', 'FG%', 'FT%', '3PM', 'REB', 'AST', 'STL', 'BLK', 'PTS'].map((h) => <Th key={h} label={h} className="mr-c" />)}
                {showZ && <Th label="Z" className="mr-c" />}
              </tr>
            </thead>
            <tbody>
              {starterPlayers.map(renderDailyRow)}
              {showStats && (
                <tr className="mr-sum" data-testid="roster-day-totals">
                  <th scope="row" className="mr-pin" colSpan={2}>Starters ({startersDayLabel(day)})</th>
                  <td className="mr-l" colSpan={showStatus ? 4 : 3}>
                    {totals.games} {totals.games === 1 ? 'game' : 'games'}
                  </td>
                  {(totals.games
                    ? [
                        totals.minutes,
                        <>{pct(totals.fgm, totals.fga)}<span className="mr-tm-sub">{totals.fgm}/{totals.fga}</span></>,
                        <>{pct(totals.ftm, totals.fta)}<span className="mr-tm-sub">{totals.ftm}/{totals.fta}</span></>,
                        totals.three_pm, totals.reb, totals.ast, totals.stl, totals.blk, totals.pts,
                      ]
                    : Array<ReactNode>(9).fill('—')
                  ).map((v, i) => <td key={i} className="mr-c">{v}</td>)}
                  {showZ && (
                    <td className="mr-c">
                      <RosterDayTotalsZ totals={totals} seasonPlayers={p.dailySeasonPlayers} zSource={p.dailyZSource} />
                    </td>
                  )}
                </tr>
              )}
              {benchPlayers.map(renderDailyRow)}
            </tbody>
          </PhoneTable>
        )}
      </PhoneCard>
      <span className="mr-meta">
        {day.is_today
          ? 'STATUS: OUT/Q/D/P = out, questionable, doubtful, probable (NBA injury report) · pill tagged ESPN = ESPN status, when his team has no NBA report that day · “—” in OPP = no game. Tap an opponent for the box score, or › for the matchup and projection.'
          : 'Box lines for the day; bench and IR are greyed and not in the starters total. Tags mark first/last day on this roster. Tap an opponent for the box score.'}
      </span>
      {matchupSheet.node}
    </>
  )
}
