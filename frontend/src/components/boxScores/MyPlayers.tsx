import { useId, useMemo, useState, type ReactNode } from 'react'
import PlayerNameLink from '../PlayerNameLink'
import { PlayerHeadshot } from '../PlayerHeadshot'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { useGetGameBoxScoreQuery, useGetRankingsQuery } from '../../store/api/fantasyApi'
import { useMyTeam } from '../../context/MyTeamContext'
import { FantasyTeamTag, JerseyNumber, LiveMark, OnCourtMark, PlayerStatus, ZValue } from './panel/playerMarks'
import { PlayerStatGrid, SlateTotalsStatGrid } from './BoxScoreStats'
import { ZScoreButton, type ZScoreSource } from './ZScoreBreakdown'
import { resolveFantasyContext } from './fantasyLineupMark'
import { fouledOut } from './lineupGroups'
import { FANTASY_LINEUP_DOT_CLASS } from './fantasyLineupMark'
import { clusterByGame, filterMyGroups, isFantasyActiveLineup, myLine, mySlateCategoryTotals, type MyAppearance, type MyGroups } from './myPlayerGroups'
import type { SlateCategoryTotals, SlateStatsView } from './slateCategoryTotals'
import { DEFAULT_CATEGORIES } from '../../utils/playerRankings'
import { gameClockLabel } from './tipTime'
import type { BoxScoreGame, FantasyNightContext, SlatePlayerValue } from '../../types/boxScore'
import SlatePanelHeader from './SlatePanelHeader'
import MyPlayersLivePlays from './MyPlayersLivePlays'
import { liveMineGameIds, minePlayGameIds } from './myLivePlays'
import { slateSeasonAverages, type SlateComparison } from './slateSeasonAverages'

function groupSummary(groups: MyGroups): string {
  const parts = [
    groups.live.length > 0 ? `${groups.live.length} playing` : '',
    groups.upcoming.length > 0 ? `${groups.upcoming.length} yet to play` : '',
    groups.done.length > 0 ? `${groups.done.length} finished` : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

function collapsedGameSummary(players: MyAppearance[]): string {
  const count = players.length === 1 ? '1 player' : `${players.length} players`
  return `${count} · ${players.map(player => player.name).join(', ')}`
}

function GameHeader({ game, players, hideScore = false, open, playersId, onToggle, onOpenGame }: {
  game: BoxScoreGame
  players: MyAppearance[]
  hideScore?: boolean
  open: boolean
  playersId: string
  onToggle: () => void
  onOpenGame: (gameId: string) => void
}) {
  const clock = gameClockLabel(game.status, game.status_detail, game.start_time, hideScore)
  const scored = !hideScore && game.away.score != null && game.home.score != null
  const away = `${game.away.abbreviation}${scored ? ` ${game.away.score}` : ''}`
  const home = `${game.home.abbreviation}${scored ? ` ${game.home.score}` : ''}`
  const matchup = `${away} @ ${home}`
  const summary = open ? '' : collapsedGameSummary(players)
  return (
    <div className="bxs-matchup-head">
      <button
        type="button"
        className="bxs-matchup bxs-matchup-fold"
        aria-expanded={open}
        aria-controls={playersId}
        aria-label={summary ? `${matchup} · ${clock} · ${summary}` : `${matchup} · ${clock}`}
        onClick={onToggle}
      >
        <span className="bxs-matchup-copy">
          <span className="bxs-matchup-info">
            <span className="bxs-matchup-side">
              {game.away.logo && <img src={game.away.logo} alt="" />}
              <span>{away}</span>
            </span>
            {' @ '}
            <span className="bxs-matchup-side">
              {game.home.logo && <img src={game.home.logo} alt="" />}
              <span>{home}</span>
            </span>
            <span className="bxs-meta">{` · ${clock}`}</span>
          </span>
          {summary && <span className="bxs-matchup-summary">{summary}</span>}
        </span>
        <svg className="bxs-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <button
        type="button"
        className="bxs-matchup-open"
        aria-label={`Open ${game.away.abbreviation} @ ${game.home.abbreviation} box`}
        onClick={() => onOpenGame(game.game_id)}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 8h9m-4-4 4 4-4 4" />
        </svg>
      </button>
    </div>
  )
}

function PlayerPhoto({ player }: { player: MyAppearance }) {
  const logo = player.teamAbbr ? nbaTeamLogoUrl(player.teamAbbr, 64) : player.teamLogo
  const id = Number(player.playerId)
  return (
    <PlayerHeadshot
      playerId={Number.isFinite(id) ? id : null}
      size={36}
      loading="eager"
      teamLogo={logo || undefined}
    />
  )
}

function GameZ({
  player,
  live,
  values,
  zSource,
}: {
  player: MyAppearance
  live: boolean
  values?: Map<string, SlatePlayerValue>
  zSource?: ZScoreSource
}) {
  const line = values?.get(player.playerId)
  if (!line) return null
  return (
    <div className="bxs-z">
      <span className="bxs-z-label">Z-score</span>
      <div className="bxs-z-value">
        {zSource ? (
          <ZScoreButton
            z={line.z}
            name={player.name}
            playerId={player.playerId}
            live={live}
            stats={line.stats}
            source={zSource}
          />
        ) : <ZValue z={line.z} />}
      </div>
    </div>
  )
}

function PlayerIdentity({ player, jersey = '', live = false, onCourt = false, ejected = false, fouled = false, fantasyPlayers, gameZ }: {
  player: MyAppearance
  jersey?: string
  live?: boolean
  onCourt?: boolean
  ejected?: boolean
  fouled?: boolean
  fantasyPlayers?: Record<string, FantasyNightContext>
  gameZ?: ReactNode
}) {
  const fantasy = resolveFantasyContext(player.playerId, undefined, fantasyPlayers)
  return (
    <div className="bxs-identity">
      <PlayerPhoto player={player} />
      <div className="bxs-player-copy">
        <PlayerNameLink
          name={player.name}
          playerId={player.playerId}
          className="bxs-player-name"
        />
        <div className="bxs-player-tags">
          <JerseyNumber jersey={jersey} />
          {player.position && <span className="bxs-meta">{player.position}</span>}
          {live && <LiveMark />}
          {onCourt && <OnCourtMark />}
          <PlayerStatus ejected={ejected} fouledOut={fouled} />
          {fantasy && <FantasyTeamTag value={fantasy} />}
        </div>
      </div>
      {gameZ}
    </div>
  )
}

function UpcomingCluster({ game, players, open, onToggle, onOpenGame, fantasyPlayers }: {
  game: BoxScoreGame
  players: MyAppearance[]
  open: boolean
  onToggle: () => void
  onOpenGame: (gameId: string) => void
  fantasyPlayers?: Record<string, FantasyNightContext>
}) {
  const playersId = useId()
  return (
    <li className="bxs-matchup-card" data-collapsed={!open || undefined}>
      <GameHeader game={game} players={players} open={open} playersId={playersId} onToggle={onToggle} onOpenGame={onOpenGame} />
      <ul id={playersId} className="bxs-matchup-players" hidden={!open}>
        {players.map(player => (
          <li key={player.playerId} className="bxs-my-player"><PlayerIdentity player={player} fantasyPlayers={fantasyPlayers} /></li>
        ))}
      </ul>
    </li>
  )
}

function ResultCluster({ game, players, hide, live, open, onToggle, onOpenGame, fantasyPlayers, playerValues, zSource }: {
  game: BoxScoreGame
  players: MyAppearance[]
  hide: boolean
  live: boolean
  open: boolean
  onToggle: () => void
  onOpenGame: (gameId: string) => void
  fantasyPlayers?: Record<string, FantasyNightContext>
  playerValues?: Map<string, SlatePlayerValue>
  zSource?: ZScoreSource
}) {
  const playersId = useId()
  const box = useGetGameBoxScoreQuery(game.game_id, { pollingInterval: live ? 60_000 : 0 })
  const ready = box.data?.game_id === game.game_id ? box.data : undefined
  return (
    <li className="bxs-matchup-card" data-collapsed={!open || undefined}>
      <GameHeader game={game} players={players} hideScore={hide} open={open} playersId={playersId} onToggle={onToggle} onOpenGame={onOpenGame} />
      {open && box.isError && <p className="bxs-empty" data-error>Could not load this box.</p>}
      <ul id={playersId} className="bxs-matchup-players" hidden={!open}>
        {players.map(player => {
          const found = ready ? myLine(ready, player.playerId) : null
          const note = hide
            ? 'Stats hidden'
            : !ready && !box.isError
              ? 'Loading line…'
              : found?.kind === 'dnp'
                ? `Did not play${found.reason ? ` · ${found.reason}` : ''}`
                : found?.kind === 'out'
                  ? 'Not in this box'
                  : ''
          return (
            <li key={player.playerId} className="bxs-my-player" data-line={(!hide && found?.kind === 'played') || undefined}>
              <PlayerIdentity
                player={player}
                jersey={found?.kind === 'played' ? found.line.jersey : found?.kind === 'dnp' ? found.jersey : ''}
                live={!hide && live}
                onCourt={!hide && live && found?.kind === 'played' && found.line.on_court}
                ejected={!hide && found?.kind === 'played' && found.line.ejected}
                fouled={!hide && found?.kind === 'played' && fouledOut(found.line.pf)}
                fantasyPlayers={fantasyPlayers}
                gameZ={!hide && found?.kind === 'played' ? (
                  <GameZ player={player} live={live} values={playerValues} zSource={zSource} />
                ) : undefined}
              />
              {note && <p className="bxs-line-note">{note}</p>}
              {!hide && found?.kind === 'played' && (
                <PlayerStatGrid line={found.line} showUsage scoredLine={playerValues?.get(player.playerId)} />
              )}
            </li>
          )
        })}
      </ul>
    </li>
  )
}

function Group({ title, count, live = false, children }: { title: string; count: number; live?: boolean; children: ReactNode }) {
  return (
    <div className="bxs-player-group">
      <div className="bxs-group-heading" data-live={live || undefined}>
        <h3>{title}</h3>
        <span className="bxs-group-count">{count}</span>
      </div>
      <ul className="bxs-matchups">{children}</ul>
    </div>
  )
}

function SlateTotalBar({
  totals,
  view,
  onViewChange,
  advanced,
  onAdvancedChange,
  compareTo,
  onCompareToChange,
  activeOnly,
  live,
}: {
  totals: SlateCategoryTotals
  view: SlateStatsView
  onViewChange: (view: SlateStatsView) => void
  advanced: boolean
  onAdvancedChange: (advanced: boolean) => void
  compareTo: SlateComparison
  onCompareToChange: (comparison: SlateComparison) => void
  activeOnly: boolean
  /** Games are still in progress, so the totals are running and will keep changing. */
  live: boolean
}) {
  const average = view === 'average'
  const showAdvanced = average && advanced
  const comparisonLabelId = useId()
  const { myTeamId } = useMyTeam()
  const rankings = useGetRankingsQuery({}, { skip: !showAdvanced })
  const benchmarks = useMemo(
    () => showAdvanced ? slateSeasonAverages(rankings.data, myTeamId) : undefined,
    [showAdvanced, rankings.data, myTeamId],
  )
  return (
    <footer className="bxs-slate-total">
      <div className="bxs-slate-total-head">
        <div>
          <h3>{average ? 'Slate average' : 'Slate total'}{live ? ' so far' : ''}</h3>
          <p className="bxs-meta">{totals.players} played{activeOnly ? ' · Active lineup' : ''}{average ? ' · Per player' : ''}</p>
        </div>
        <div role="group" aria-label="Slate summary view" className="bxs-segmented">
          <button type="button" aria-pressed={average} onClick={() => onViewChange('average')}>Average</button>
          <button type="button" aria-pressed={!average} onClick={() => onViewChange('total')}>Total</button>
        </div>
      </div>
      {average && (
        <button type="button" role="switch" className="bxs-slate-advanced" aria-checked={advanced} onClick={() => onAdvancedChange(!advanced)}>
          <span>Advanced</span>
          <span className="bxs-slate-advanced-track" aria-hidden="true">
            <span className="bxs-slate-advanced-thumb" />
          </span>
        </button>
      )}
      {benchmarks && (
        <div className="bxs-slate-comparison">
          <div>
            <p id={comparisonLabelId} className="bxs-slate-comparison-label">Color VS</p>
            <p className="bxs-meta">
              {rankings.isFetching && !rankings.data ? 'Loading averages…'
                : Object.keys(benchmarks.league).length ? 'Season average'
                  : 'Averages unavailable'}
            </p>
          </div>
          <div role="group" aria-labelledby={comparisonLabelId} className="bxs-segmented">
            <button type="button" aria-pressed={compareTo === 'league'} onClick={() => onCompareToChange('league')}>League</button>
            <button type="button" aria-pressed={compareTo === 'team'} onClick={() => onCompareToChange('team')}>My team</button>
          </div>
        </div>
      )}
      <SlateTotalsStatGrid totals={totals} view={view} seasonAverages={benchmarks} compareTo={compareTo} />
    </footer>
  )
}

/** Score lines for My Team stay hidden behind Show results when No spoilers is on. */
export default function MyPlayers({ groups, spoilerGuard, onOpenGame, fantasyPlayers, playerValues, slateComplete = false, zSource, playGameIds }: {
  groups: MyGroups
  spoilerGuard: boolean
  onOpenGame: (gameId: string) => void
  fantasyPlayers?: Record<string, FantasyNightContext>
  playerValues?: Map<string, SlatePlayerValue>
  /** Season pool behind this slate's Z, so a player's game Z can open the breakdown. */
  zSource?: ZScoreSource
  /** Every game on the slate is final. While false, the slate total is shown as a live running total. */
  slateComplete?: boolean
  /** Live and finished games that include a rostered player. Upcoming games are left out. */
  playGameIds?: string[]
}) {
  const hasResults = groups.live.length + groups.done.length > 0
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const [activeOnly, setActiveOnly] = useState(false)
  const [summaryView, setSummaryView] = useState<SlateStatsView>('total')
  const [advanced, setAdvanced] = useState(false)
  const [compareTo, setCompareTo] = useState<SlateComparison>('league')
  const [collapsedGames, setCollapsedGames] = useState<Set<string>>(() => new Set())
  const contentId = useId()
  const gameOpen = (gameId: string) => !collapsedGames.has(gameId)
  const toggleGame = (gameId: string) => {
    setCollapsedGames(current => {
      const next = new Set(current)
      if (next.has(gameId)) next.delete(gameId)
      else next.add(gameId)
      return next
    })
  }
  const hide = spoilerGuard && !shown
  const canFilterLineup = Boolean(fantasyPlayers && Object.keys(fantasyPlayers).length > 0)
  const visibleGroups = useMemo(() => {
    if (!activeOnly || !canFilterLineup) return groups
    const keepActive = (row: MyAppearance) => isFantasyActiveLineup(row.playerId, fantasyPlayers, playerValues)
    return filterMyGroups(groups, keepActive)
  }, [activeOnly, canFilterLineup, fantasyPlayers, groups, playerValues])
  const label = groupSummary(visibleGroups)
  const upcoming = clusterByGame(visibleGroups.upcoming)
  const live = clusterByGame(visibleGroups.live)
  const done = clusterByGame(visibleGroups.done)
  const rosteredOnSlate = groups.upcoming.length + groups.live.length + groups.done.length
  const empty = rosteredOnSlate === 0
  const filteredEmpty = !empty && activeOnly && !label
  const finishedAppearances = useMemo(
    () => [...visibleGroups.done, ...visibleGroups.live],
    [visibleGroups.done, visibleGroups.live],
  )
  const slateTotals = useMemo(
    () => mySlateCategoryTotals(finishedAppearances, playerValues, DEFAULT_CATEGORIES),
    [finishedAppearances, playerValues],
  )
  const showLineupFilter = canFilterLineup && !empty
  const startedAppearances = useMemo(
    () => [...visibleGroups.live, ...visibleGroups.done],
    [visibleGroups.live, visibleGroups.done],
  )
  const visiblePlayIds = minePlayGameIds(startedAppearances).filter(id => !playGameIds || playGameIds.includes(id))
  const visibleLiveIds = liveMineGameIds(visibleGroups.live).filter(id => visiblePlayIds.includes(id))
  const showPlays = !spoilerGuard && visiblePlayIds.length > 0
  const roster = (
    <>
      {empty && <p className="bxs-empty">None of your players are on this slate.</p>}
      {filteredEmpty && (
        <p className="bxs-empty">No active-lineup players on this slate. Switch to Full roster to include bench and IR.</p>
      )}
      {live.length > 0 && (
        <Group title="Playing" count={visibleGroups.live.length} live={!hide}>
          {live.map(cluster => (
            <ResultCluster key={cluster.game.game_id} game={cluster.game} players={cluster.players} hide={hide} live open={gameOpen(cluster.game.game_id)} onToggle={() => toggleGame(cluster.game.game_id)} onOpenGame={onOpenGame} fantasyPlayers={fantasyPlayers} playerValues={playerValues} zSource={zSource} />
          ))}
        </Group>
      )}
      {upcoming.length > 0 && (
        <Group title="Yet to play" count={visibleGroups.upcoming.length}>
          {upcoming.map(cluster => (
            <UpcomingCluster key={cluster.game.game_id} game={cluster.game} players={cluster.players} open={gameOpen(cluster.game.game_id)} onToggle={() => toggleGame(cluster.game.game_id)} onOpenGame={onOpenGame} fantasyPlayers={fantasyPlayers} />
          ))}
        </Group>
      )}
      {done.length > 0 && (
        <Group title="Finished" count={visibleGroups.done.length}>
          {done.map(cluster => (
            <ResultCluster key={cluster.game.game_id} game={cluster.game} players={cluster.players} hide={hide} live={false} open={gameOpen(cluster.game.game_id)} onToggle={() => toggleGame(cluster.game.game_id)} onOpenGame={onOpenGame} fantasyPlayers={fantasyPlayers} playerValues={playerValues} zSource={zSource} />
          ))}
        </Group>
      )}
      {slateTotals && (hide ? (
        <p className="bxs-empty">Show results to see the slate total for my players.</p>
      ) : (
        <SlateTotalBar
          totals={slateTotals}
          view={summaryView}
          onViewChange={setSummaryView}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          compareTo={compareTo}
          onCompareToChange={setCompareTo}
          activeOnly={activeOnly && canFilterLineup}
          live={!slateComplete}
        />
      ))}
    </>
  )
  const spoilerAction = open && spoilerGuard && hasResults ? (
    <button type="button" onClick={() => setShown(current => !current)} className="bxs-action">
      {shown ? 'Hide results' : 'Show results'}
    </button>
  ) : null
  const section = (plays: { loaders: ReactNode; trigger: ReactNode; pane: ReactNode; sheet: ReactNode; phone: boolean } | null) => {
    const split = Boolean(plays && !plays.phone)
    return (
      <section aria-label="My players" className="bxs-surface bxs-panel">
        {plays?.loaders}
        <SlatePanelHeader
          title="My players"
          icon="players"
          description={label || (empty ? 'No players on this slate' : 'No active players on this slate')}
          open={open}
          onToggle={() => setOpen(current => !current)}
          contentId={contentId}
          spoiler={spoilerGuard && hasResults}
          action={plays && (plays.phone || !open) ? plays.trigger : spoilerAction}
        />
        <div id={contentId} className="bxs-my-content" hidden={!open}>
          {open && (
            <>
              {showLineupFilter && (
                <div className="bxs-my-toolbar">
                  <div role="group" aria-label="Which of my players to list" className="bxs-segmented">
                    <button type="button" aria-pressed={!activeOnly} onClick={() => setActiveOnly(false)}>Full roster</button>
                    <button type="button" aria-pressed={activeOnly} onClick={() => setActiveOnly(true)}>
                      <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${FANTASY_LINEUP_DOT_CLASS.started}`} aria-hidden />
                      Active lineup
                    </button>
                  </div>
                </div>
              )}
              {split ? (
                <div className="grid lg:grid-cols-[minmax(0,6fr)_minmax(18rem,4fr)]">
                  <div className="min-w-0">{roster}</div>
                  {plays?.pane}
                </div>
              ) : roster}
            </>
          )}
        </div>
        {plays?.phone ? plays.sheet : null}
      </section>
    )
  }

  if (!showPlays) return section(null)
  return (
    <MyPlayersLivePlays
      appearances={startedAppearances}
      gameIds={visiblePlayIds}
      liveGameIds={visibleLiveIds}
      onOpenGame={onOpenGame}
      desktopOpen={open}
      onDesktopOpen={() => setOpen(true)}
    >
      {section}
    </MyPlayersLivePlays>
  )
}
