import { useId, useState } from 'react'
import type { BoxScoreGame, GameBoxScore, FantasyNightContext, BoxTeamBox } from '../../types/boxScore'
import { TeamMark, ScoreFigure } from './panel/playerMarks'
import { type PlayerValues } from './panel/boxLine'
import type { PregamePlayer } from './pregameRoster'
import type { ZScoreSource } from './ZScoreBreakdown'
import { gameClockLabel, localClock } from './tipTime'
import { Card, Button, Tray, Toggle, tabKeys, tabProps, tabPanelProps } from '../../ui'
import { GameLines } from './panel/GameLines'
import { Linescore } from './panel/Linescore'
import { PregameRosters } from './panel/PregameRosters'
import { PlayerTable } from './panel/PlayerTable'
import { PlayByPlay } from './PlayByPlay'
import RotationCard from './RotationCard'
import './boxScoreSections.css'

export default function BoxScorePanel({
  game,
  boardGame,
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
  /** This game on the scoreboard, which has the betting lines. */
  boardGame?: BoxScoreGame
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
  const tabsId = useId()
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
      {boardGame && game.status === 'scheduled' && <GameLines game={boardGame} />}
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
          <Tray role="tablist" onKeyDown={tabKeys} aria-label="Team" className="mt-5 grid grid-cols-2 gap-1">
            {(['away', 'home'] as const).map(key => {
              const team = game[key]
              const selected = side === key
              return (
                <Toggle
                  on={selected}
                  look="tray"
                  key={key}
                  {...tabProps(tabsId, key, selected)}
                  onClick={() => setSide(key)}
                  className="px-2 py-2 text-sm font-semibold"
                >
                  {team.abbreviation}
                </Toggle>
              )
            })}
          </Tray>
          <div className="mt-4" {...tabPanelProps(tabsId, side)}>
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
