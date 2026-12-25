import {
teamLabel, type MockSession
} from '../../utils/mockDraft'
import { DraftBoardGrid, type BoardShowBy } from './mockRoom/DraftBoard'
import type { StatsFrom } from '../../utils/mockProjectedStandings'
import { PickToasts } from './mockRoom/PickToasts'
import { FILTER_POSITIONS, espnHeadshotUrl, lastName } from './mockRoom/roomShared'
import type { LastYearStats } from '../../types/api'
import { Toggle, TextInput, Select, Table, Button, Card } from '../../ui'
import { LAST_YEAR_COLS } from '../../utils/adp'
import { ClockFace, TickerTrack } from './mockRoom/DraftTicker'
import PaginationBar from '../../components/draft/PaginationBar'
import { PlayerSortHeader, MockPlayerTableRow, MockPlayerCard, MockPlayerSheet } from './mockRoom/PlayerList'
import { CLOCK_WAITING } from './draftRoom.tones'
import { RosterPanel, RosterMoveSheet } from './mockRoom/RosterPanel'
import { QueueBar, UntouchableBar, PickHistoryList } from './mockRoom/PickLists'
import { MockProjectedStandings } from './MockProjectedStandings'
import { useMockDraftRoom, type RoomTab } from './mockRoom/useMockDraftRoom'

export default function MockDraftRoom({
  session,
  clockDeadlineMs,
  clockFrozenSec,
  paused,
  onDraft,
  onToggleUntouchable,
  onMoveRoster,
  onSimToPick,
  onPause,
  onResume,
  onLeave,
}: {
  session: MockSession
  clockDeadlineMs: number | null
  clockFrozenSec: number | null
  paused: boolean
  onDraft: (playerId: string) => void
  onToggleUntouchable: (playerId: string) => void
  onMoveRoster: (fromIndex: number, toIndex: number) => void
  onSimToPick: () => void
  onPause: () => void
  onResume: () => void
  onLeave: () => void
}) {
  const {
    isBelowLg, done, userTurn, onClock, pickNow, total, currentRef, moreRef, historyRailRef, viewTeam, setViewTeam,
    moveFrom, setMoveFrom, tab, setTab, showBy, setShowBy, search, setSearch, posFilter, setPosFilter, teamFilter,
    setTeamFilter, statsFrom, setStatsFrom, setQueue, toasts, moreOpen, setMoreOpen, setSelectedId, setPage,
    setPageSize, playerSort, playerSortDir, detailsById, nbaTeams, userRank, adpRank, pickByPlayer, queuedPlayers,
    reserved, untouchablePlayers, canRoster, suggested, queuedSet, isSearching, listed, handlePlayerSort,
    resolvedPageSize, totalPages, safePage, paged, from, to, boardRounds, boardTeams, clockTitle, clockUnlimited,
    whoIsUp, toggleQueue, openPlayer, selectedPlayer, selectedFull, selectedMade, selectedStats, moveRow, moveDests,
  } = useMockDraftRoom({ session })

  const clockValue = (
    <ClockFace
      deadlineMs={clockDeadlineMs}
      frozenSec={clockFrozenSec}
      done={done}
      unlimited={clockUnlimited}
    />
  )

  const tabBtn = (key: RoomTab, label: string, active: boolean) => (
    <Toggle on={active} look="outline" key={key} onClick={() => setTab(key)}>
      {label}
    </Toggle>
  )

  const playersFilters = (
    <div className="flex flex-col gap-2 px-3 py-2 border-b border-line lg:flex-row lg:flex-wrap lg:items-center">
      <TextInput
        aria-label="Search players"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search players"
        className="py-2 text-base w-full lg:ml-auto lg:w-48 lg:text-xs lg:py-1 order-first lg:order-last"
      />
      <div className="flex flex-wrap gap-1.5 lg:hidden">
        {FILTER_POSITIONS.map((pos) => (
          <Toggle
            on={posFilter === pos}
            look="outline"
            key={pos}
            onClick={() => setPosFilter((cur) => (cur === pos ? 'all' : pos))}
            className="min-h-11 rounded-md px-3 text-sm"
          >
            {pos}
          </Toggle>
        ))}
      </div>
      <Select
        aria-label="Position"
        value={posFilter}
        onChange={(e) => setPosFilter(e.target.value)}
        className="py-1 text-xs hidden lg:block"
      >
        <option value="all">All pos.</option>
        {FILTER_POSITIONS.map((pos) => (
          <option key={pos} value={pos}>
            {pos}
          </option>
        ))}
      </Select>
      <div className="grid grid-cols-2 gap-2 lg:contents">
        <Select
          aria-label="NBA team"
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
          className="py-2 text-base lg:text-xs lg:py-1"
        >
          <option value="">All NBA teams</option>
          {nbaTeams.map((abbr) => (
            <option key={abbr} value={abbr}>
              {abbr}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Show stats from"
          value={statsFrom}
          onChange={(e) => setStatsFrom(e.target.value as StatsFrom)}
          className="py-2 text-base lg:text-xs lg:py-1"
        >
          <option value="projection">Projected</option>
          <option value="actual">Last year</option>
        </Select>
      </div>
    </div>
  )

  const listPager = (className = '') =>
    listed.length > 0 ? (
      <PaginationBar
        page={safePage}
        totalPages={totalPages}
        total={listed.length}
        pageSize={resolvedPageSize}
        from={from}
        to={to}
        onPage={setPage}
        onPageSize={setPageSize}
        className={className}
      />
    ) : null

  const playerTable = (
    <div>
      {listPager('border-b border-line')}
    <div className="overflow-auto max-h-[70vh]">
      <Table aria-label="Players to draft" size="own" head="own" box={false} className="text-sm">
        <thead className="sticky top-0 bg-sunken text-3xs uppercase text-muted">
          <tr>
            <PlayerSortHeader
              label="Rk"
              col="rk"
              sortBy={playerSort}
              sortDir={playerSortDir}
              onSort={handlePlayerSort}
              align="left"
            />
            <PlayerSortHeader
              label="Player"
              col="name"
              sortBy={playerSort}
              sortDir={playerSortDir}
              onSort={handlePlayerSort}
              align="left"
            />
            <th scope="col" className="px-2 py-2"><span className="sr-only">Actions</span></th>
            {LAST_YEAR_COLS.map((col) => (
              <PlayerSortHeader
                key={col.key}
                label={col.label}
                col={col.key}
                sortBy={playerSort}
                sortDir={playerSortDir}
                onSort={handlePlayerSort}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {paged.map((player) => {
            const full = detailsById.get(player.id)
            const stats: LastYearStats | null | undefined =
              statsFrom === 'projection' ? full?.projection : full?.last_year
            const made = pickByPlayer.get(player.id)
            return (
              <MockPlayerTableRow
                key={player.id}
                player={player}
                rank={isSearching ? adpRank.get(player.id) : userRank.get(player.id)}
                photoUrl={full?.photo_url || espnHeadshotUrl(player.espn_id)}
                stats={stats}
                madeLabel={
                  made ? `Drafted · ${teamLabel(made.team, session.userTeam)} · #${made.pick}` : null
                }
                inQueue={queuedSet.has(player.id)}
                untouchable={reserved.has(player.id)}
                isSuggested={suggested?.id === player.id}
                userTurn={userTurn}
                canDraft={canRoster(player)}
                showHold={!done}
                onDraft={onDraft}
                onToggleQueue={toggleQueue}
                onToggleUntouchable={onToggleUntouchable}
              />
            )
          })}
        </tbody>
      </Table>
      {listed.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">
          {isSearching ? 'No players match that name.' : 'No remaining players match those filters.'}
        </p>
      ) : null}
    </div>
      {listPager('border-t border-line')}
    </div>
  )

  const playerCards = (
    <div>
      {listPager('border-b border-line')}
      <div>
        {paged.map((player) => {
          const full = detailsById.get(player.id)
          const made = pickByPlayer.get(player.id)
          return (
            <MockPlayerCard
              key={player.id}
              player={player}
              rank={isSearching ? adpRank.get(player.id) : userRank.get(player.id)}
              photoUrl={full?.photo_url || espnHeadshotUrl(player.espn_id)}
              stats={statsFrom === 'projection' ? full?.projection : full?.last_year}
              madePick={made?.pick ?? null}
              inQueue={queuedSet.has(player.id)}
              untouchable={reserved.has(player.id)}
              isSuggested={suggested?.id === player.id}
              userTurn={userTurn}
              canDraft={canRoster(player)}
              showHold={!done}
              onOpen={openPlayer}
              onDraft={onDraft}
              onToggleQueue={toggleQueue}
              onToggleUntouchable={onToggleUntouchable}
            />
          )
        })}
      </div>
      {listed.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">
          {isSearching ? 'No players match that name.' : 'No remaining players match those filters.'}
        </p>
      ) : (
        listPager('border-t border-line')
      )}
    </div>
  )

  const navItems: { key: RoomTab; label: string }[] = [
    { key: 'players', label: 'Players' },
    { key: 'roster', label: 'Roster' },
    { key: 'history', label: 'History' },
    { key: 'board', label: 'Board' },
    { key: 'standings', label: 'Standings' },
  ]

  return (
    <div className="relative flex flex-col gap-3 min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
      {paused ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="text-sm font-semibold uppercase tracking-widest text-white/70">Mock draft paused</div>
            {!done && onClock != null ? (
              <div className="text-white text-lg font-semibold">
                Round {Math.floor((pickNow - 1) / session.teams) + 1} · Pick {pickNow}
                <span className="block mt-1 text-base font-medium text-white/80">
                  {userTurn ? 'You are on the clock' : `${teamLabel(onClock, session.userTeam)} is on the clock`}
                </span>
              </div>
            ) : null}
            {clockDeadlineMs != null || clockFrozenSec != null ? (
              <div className="text-white tabular-nums text-xl font-bold">
                <ClockFace
                  deadlineMs={clockDeadlineMs}
                  frozenSec={clockFrozenSec}
                  done={done}
                  unlimited={clockUnlimited}
                />{' '}
                left on the clock
              </div>
            ) : null}
            <Button variant="primary" size="bare"
              onClick={onResume}
              className="rounded-2xl px-12 py-5 text-3xl font-extrabold shadow-2xl hover:bg-accent-bright"
            >
              Resume
            </Button>
            <button type="button" onClick={onLeave} className="text-sm font-semibold text-white/70 hover:text-white">
              Leave Draft Room
            </button>
          </div>
        </div>
      ) : null}

      {isBelowLg ? (
      <div className="sticky top-0 z-40 rounded-lg border border-line bg-surface shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2 bg-accent-hover text-white">
          <div className="min-w-0 flex-1">
            <div className="text-3xs uppercase tracking-wide font-bold text-on-accent-soft">
              Round {Math.floor((pickNow - 1) / session.teams) + 1} · Pick {pickNow}
            </div>
            <div className="text-2xl font-bold tabular-nums leading-tight">{clockValue}</div>
            <div className="text-xs font-semibold truncate">{whoIsUp}</div>
          </div>
          <div className="relative" ref={moreRef}>
            <Button
              variant="on-dark"
              size="bare"
              aria-label="More actions"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((cur) => !cur)}
              className="min-h-11 min-w-11 text-xl font-bold leading-none"
            >
              …
            </Button>
            {moreOpen ? (
              <div className="absolute right-0 mt-1 w-48 rounded-md border border-line bg-surface shadow-lg py-1 z-50">
                {session.botDelaySec > 0 && !userTurn && !done && !paused ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSimToPick()
                      setMoreOpen(false)
                    }}
                    className="w-full min-h-11 px-4 text-left text-sm font-semibold text-ink-2 hover:bg-sunken"
                  >
                    Sim to my pick
                  </button>
                ) : null}
                {!done ? (
                  <button
                    type="button"
                    onClick={() => {
                      onPause()
                      setMoreOpen(false)
                    }}
                    className="w-full min-h-11 px-4 text-left text-sm font-semibold text-ink-2 hover:bg-sunken"
                  >
                    Pause
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    onLeave()
                    setMoreOpen(false)
                  }}
                  className="w-full min-h-11 px-4 text-left text-sm font-semibold text-ink-2 hover:bg-sunken"
                >
                  Leave
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex items-stretch border-t border-line">
          <div className="flex-1 overflow-x-auto">
            <TickerTrack
              session={session}
              pickNow={pickNow}
              total={total}
              done={done}
              userTurn={userTurn}
              currentRef={currentRef}
              windowed
            />
          </div>
        </div>
      </div>
      ) : (
      <Card look="outlined" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-accent-hover text-white text-sm font-semibold">
          <span>
            Mock draft · {session.teams}-team{session.threeRr ? ', 3RR' : ' snake'} · {session.rounds} rounds
          </span>
          <div className="flex items-center gap-2">
            {session.botDelaySec > 0 && !userTurn && !done && !paused ? (
              <Button
                variant="ghost"
                size="xs"
                onClick={onSimToPick}
                className="text-on-chip-blue hover:bg-row-blue bg-surface"
              >
                Sim to my pick
              </Button>
            ) : null}
            {!done ? (
              <Button variant="on-dark" size="xs" onClick={onPause}>
                Pause
              </Button>
            ) : null}
            <Button variant="on-dark" size="xs" onClick={onLeave}>
              Leave Draft Room
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-stretch gap-0 border-b border-line">
          <div className={`px-4 py-3 min-w-[10rem] ${userTurn && !done ? 'bg-accent text-white' : CLOCK_WAITING}`}>
            <div
              className={`text-3xs uppercase tracking-wide font-bold ${
                userTurn && !done ? 'text-on-accent-soft' : 'text-faint'
              }`}
            >
              {clockTitle}
            </div>
            <div className="text-2xl font-bold tabular-nums">{clockValue}</div>
          </div>
          <div className="flex-1 overflow-x-auto">
            <TickerTrack
              session={session}
              pickNow={pickNow}
              total={total}
              done={done}
              userTurn={userTurn}
              currentRef={currentRef}
              windowed
            />
          </div>
        </div>
      </Card>
      )}

      {userTurn && !done && isBelowLg ? (
        <div className="rounded-lg border-2 border-link bg-tint-blue px-4 py-3">
          <div className="text-sm font-extrabold text-title-blue tracking-wide">You’re on the clock</div>
          {suggested ? (
            <Button
              variant="primary"
              size="bare"
              onClick={() => onDraft(suggested.id)}
              className="mt-2 w-full min-h-11 text-sm font-bold ring-2 ring-glow shadow-md"
            >
              Draft {lastName(suggested.name)}
            </Button>
          ) : null}
        </div>
      ) : null}

      {userTurn && !done && !isBelowLg ? (
        <div className="rounded-lg border-2 border-link bg-tint-blue px-4 py-3 text-center">
          <div className="text-lg font-extrabold text-title-blue tracking-wide">
            You’re on the clock — make your pick
          </div>
          <div className="text-sm font-medium text-link-strong">
            Round {Math.floor((pickNow - 1) / session.teams) + 1} · Pick {pickNow} — select a player and hit Draft
          </div>
          {suggested ? (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm">
              <span className="font-semibold text-title-blue">
                Suggested from your queue: {suggested.name}
                {queuedPlayers.length > 1 ? (
                  <span className="font-medium text-link-strong">
                    {' '}
                    · {queuedPlayers.length - 1} more
                  </span>
                ) : null}
              </span>
              <Button
                variant="primary"
                size="xs"
                onClick={() => onDraft(suggested.id)}
                className="px-2.5 font-bold ring-2 ring-glow shadow-md"
              >
                Draft {lastName(suggested.name)}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-start">
        {!isBelowLg ? (
        <Card as="aside" look="raised" className="w-72 shrink-0 overflow-hidden">
          <RosterPanel
            session={session}
            viewTeam={viewTeam}
            setViewTeam={setViewTeam}
            moveFrom={moveFrom}
            setMoveFrom={setMoveFrom}
            onMoveRoster={onMoveRoster}
            largeHit={false}
            sheetMoves={false}
          />
        </Card>
        ) : null}

        <Card look="raised" className="flex-1 min-w-0 w-full overflow-hidden">
          <div className="hidden lg:flex flex-wrap items-center gap-2 px-4 py-2 border-b border-line">
            {tabBtn('players', 'Players', tab === 'players')}
            {tabBtn('board', 'Draft board', tab === 'board')}
            {tabBtn('standings', 'Standings', tab === 'standings')}
            {tab === 'board'
              ? (['round', 'team'] as BoardShowBy[]).map((mode) => (
                  <Toggle on={showBy === mode} look="outline" key={mode} onClick={() => setShowBy(mode)}>
                    {mode === 'round' ? 'Round' : 'Team'}
                  </Toggle>
                ))
              : null}
            {userTurn && !done ? (
              <span className="ml-auto px-2 py-1 rounded text-xs font-extrabold uppercase tracking-wide bg-accent text-white">
                Your pick
              </span>
            ) : null}
          </div>
          {!isBelowLg ? (
            <>
              <QueueBar
                queuedPlayers={queuedPlayers}
                onRemove={(id) => setQueue((cur) => cur.filter((x) => x !== id))}
                onDraft={onDraft}
                userTurn={userTurn}
                canDraft={canRoster}
                snap={false}
              />
              {!done ? (
                <UntouchableBar
                  players={untouchablePlayers}
                  onRemove={onToggleUntouchable}
                  onDraft={onDraft}
                  userTurn={userTurn}
                  canDraft={canRoster}
                  snap={false}
                />
              ) : null}
            </>
          ) : null}
          {isBelowLg && tab === 'roster' ? (
            <RosterPanel
              session={session}
              viewTeam={viewTeam}
              setViewTeam={setViewTeam}
              moveFrom={moveFrom}
              setMoveFrom={setMoveFrom}
              onMoveRoster={onMoveRoster}
              largeHit
              sheetMoves
            />
          ) : tab === 'history' ? (
            <PickHistoryList session={session} detailsById={detailsById} stacked={isBelowLg} />
          ) : tab === 'standings' ? (
            <MockProjectedStandings
              session={session}
              detailsById={detailsById}
              statsFrom={statsFrom}
              onStatsFrom={setStatsFrom}
            />
          ) : tab === 'board' ? (
            <>
              <div className="lg:hidden flex items-center gap-2 px-4 py-2 border-b border-line">
                {(['round', 'team'] as BoardShowBy[]).map((mode) => (
                  <Toggle
                    on={showBy === mode}
                    look="outline"
                    key={mode}
                    onClick={() => setShowBy(mode)}
                    className="min-h-11 rounded-md px-3 text-sm"
                  >
                    {mode === 'round' ? 'Round' : 'Team'}
                  </Toggle>
                ))}
              </div>
              <DraftBoardGrid
                showBy={showBy}
                boardTeams={boardTeams}
                boardRounds={boardRounds}
                userTeam={session.userTeam}
              />
            </>
          ) : (
            <>
              {playersFilters}
              {isBelowLg ? (
                <QueueBar
                  queuedPlayers={queuedPlayers}
                  onRemove={(id) => setQueue((cur) => cur.filter((x) => x !== id))}
                  onDraft={onDraft}
                  userTurn={userTurn}
                  canDraft={canRoster}
                  snap
                />
              ) : null}
              {isBelowLg && !done ? (
                <UntouchableBar
                  players={untouchablePlayers}
                  onRemove={onToggleUntouchable}
                  onDraft={onDraft}
                  userTurn={userTurn}
                  canDraft={canRoster}
                  snap
                />
              ) : null}
              {isBelowLg ? playerCards : playerTable}
            </>
          )}
        </Card>

        {!isBelowLg ? (
          <Card as="aside" look="raised" className="w-72 shrink-0 overflow-hidden flex flex-col max-h-[70vh]">
            <div className="px-4 py-2 border-b border-line text-sm font-semibold text-ink-2">
              Pick history
              {session.picks.length > 0 ? (
                <span className="ml-1.5 font-normal text-faint">{session.picks.length}</span>
              ) : null}
            </div>
            <div ref={historyRailRef} className="min-h-0 flex-1 overflow-y-auto">
              <PickHistoryList
                session={session}
                detailsById={detailsById}
                stacked
                ascending
                className="divide-y divide-line-soft"
              />
            </div>
          </Card>
        ) : null}
      </div>

      {isBelowLg ? (
        <nav
          className="fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="grid grid-cols-5">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                aria-current={tab === item.key ? 'page' : undefined}
                aria-label={item.label}
                className={`min-h-11 px-0.5 text-3xs font-bold leading-tight ${
                  tab === item.key ? 'text-link' : 'text-muted'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </nav>
      ) : null}

      <PickToasts
        toasts={toasts}
        userTeam={session.userTeam}
        placement={isBelowLg ? 'mobile' : 'desktop'}
      />

      {isBelowLg && selectedPlayer ? (
        <MockPlayerSheet
          player={selectedPlayer}
          photoUrl={selectedFull?.photo_url || espnHeadshotUrl(selectedPlayer.espn_id)}
          rank={isSearching ? adpRank.get(selectedPlayer.id) : userRank.get(selectedPlayer.id)}
          stats={selectedStats}
          statsLabel={statsFrom === 'projection' ? 'Projected' : 'Last year'}
          userTurn={userTurn && !selectedMade}
          canDraft={canRoster(selectedPlayer)}
          inQueue={queuedSet.has(selectedPlayer.id)}
          untouchable={reserved.has(selectedPlayer.id)}
          showHold={!done}
          draftedLabel={
            selectedMade
              ? `Drafted · ${teamLabel(selectedMade.team, session.userTeam)} · #${selectedMade.pick}`
              : null
          }
          onClose={() => setSelectedId(null)}
          onDraft={() => {
            onDraft(selectedPlayer.id)
            setSelectedId(null)
          }}
          onToggleQueue={() => toggleQueue(selectedPlayer.id)}
          onToggleUntouchable={() => onToggleUntouchable(selectedPlayer.id)}
        />
      ) : null}

      {isBelowLg && moveFrom != null && moveRow?.player ? (
        <RosterMoveSheet
          playerName={moveRow.player.name}
          dests={moveDests}
          onMove={(toIndex) => {
            onMoveRoster(moveFrom, toIndex)
            setMoveFrom(null)
          }}
          onClose={() => setMoveFrom(null)}
        />
      ) : null}
    </div>
  )
}
