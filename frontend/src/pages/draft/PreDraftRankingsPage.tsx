import {
DndContext,
closestCenter,
DragOverlay,
type Modifier
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Link } from 'react-router'
import type { AdpMetric } from '../../types/api'
import {
BLEND_LABEL,
SITE_LABEL,
LAST_YEAR_COLS
} from '../../utils/adp'
import { SortableRankRow, RankRowBody, RankRowFooter } from './preDraft/RankRow'
import { Heading, Card, TextInput, Select, Toggle, Checkbox, Button, MenuItem, Dialog, arrowKeys } from '../../ui'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import BlendWeightsPanel from '../../components/draft/BlendWeightsPanel'
import PaginationBar from '../../components/draft/PaginationBar'
import PlayerDetailSheet from '../../components/draft/PlayerDetailSheet'
import MoveToModal from '../../components/draft/MoveToModal'
import EspnHelperInstallDialog from '../../components/draft/EspnHelperInstallDialog'
import { usePreDraftRankings } from './preDraft/usePreDraftRankings'

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const
const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })

const MENU_KEYS = arrowKeys({ items: '[role="menuitem"]' })

export default function PreDraftRankingsPage() {
  const {
    source, setSource, sites, available, toggleSite, weights, isLoading, error, activeId, search, setSearch, posFilter,
    setPosFilter, teamFilter, setTeamFilter, selectedId, setSelectedId, setMovePlayerId, importMsg, espnMsg,
    espnHelper, espnHelpOpen, setEspnHelpOpen, pendingImport, setPendingImport, resetOpen, setResetOpen, moreOpen,
    setMoreOpen, setStatsFrom, setPageSize, resetMenuRef, moreMenuRef, fileRef, listRef, isBelowLg, board, dirty,
    savedRankById, saveRankings, restoreSaved, resetToBlend, teams, visible, resolvedPageSize, totalPages, safePage,
    from, to, onMoveNeedIds, closeMoveTo, playersById, pagedFull, rankById, selectPlayer, startMoveTo,
    resolvedStatsFrom, actualSeasonShort, projectionSeasonShort, statsTitle, playerStats, selectedPlayer, selectedRank,
    movePlayer, moveRank, activePlayer, activeRank, sensors, onDragStart, onDragOver, onDragEnd, onDragCancel,
    moveSelected, confirmMoveTo, exportCsv, applyOnEspn, importCsv, confirmPendingImport, goToPage, undo, redo,
  } = usePreDraftRankings()

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load ADP')} />

  return (
    <div className={`max-w-screen-2xl mx-auto px-4 sm:px-6 ${dirty ? 'pb-24 lg:pb-0' : ''}`}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-3 mb-4">
        <div>
          <Heading as="h1" size="page" className="text-ink-2">Pre-Draft Rankings</Heading>
          <p className="hidden sm:block text-sm text-muted mt-1">
            Drag the handle to reorder. Board is ordered from {BLEND_LABEL[source]} — switching that re-sorts
            every player. Edits stay on this page until you save.
          </p>
          <p className="sm:hidden text-sm text-muted mt-1">
            Drag to reorder. Tap a player for stats and actions.
          </p>
          {dirty ? (
            <p className="text-xs font-medium text-warning-strong mt-1">Unsaved changes</p>
          ) : null}
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1">
          <Link to="/draft/rankings-adp" className="text-sm text-link-strong hover:underline whitespace-nowrap">
            Rankings &amp; ADP
          </Link>
          <Link to="/draft/board" className="text-sm text-link-strong hover:underline whitespace-nowrap">
            Open draft board
          </Link>
        </div>
      </div>

      <Card look="raised" className="p-3 sm:p-4 mb-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <TextInput
aria-label="Search player"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player…"
            className="px-3 py-2 text-base sm:py-1.5 sm:text-sm w-full sm:w-48"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="NBA team"
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="py-2 text-base sm:py-1.5 sm:text-sm"
            >
              <option value="">All teams</option>
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            {POSITIONS.map((pos) => (
              <Toggle
                on={posFilter.includes(pos)}
                look="outline"
                key={pos}
                onClick={() => setPosFilter((prev) => (prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos]))}
                className="py-1.5 min-w-[2.5rem] sm:py-1"
              >
                {pos}
              </Toggle>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Show stats from</span>
            {([
              ['actual', actualSeasonShort],
              ['projection', `${projectionSeasonShort} proj`],
            ] as const).map(([mode, label]) => (
              <Toggle
                on={resolvedStatsFrom === mode}
                look="outline"
                key={mode}
                onClick={() => setStatsFrom(mode)}
                className="py-1.5 sm:py-1"
              >
                {label}
              </Toggle>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Blend sites</span>
          {available.map((site) => (
            <label key={site} className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
              <Checkbox
                checked={sites.includes(site)}
                onChange={() => toggleSite(site)}
              />
              {SITE_LABEL[site]}
            </label>
          ))}
          <span className="hidden lg:inline text-xs text-faint">Shared with the ADP / Rankings page</span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span
              className="text-xs font-semibold uppercase tracking-wide text-muted"
              title="Re-sorts your whole board into this blend's order. Undoable, and stays unsaved until you press Save."
            >
              Order by
            </span>
            {(['adp', 'rank'] as AdpMetric[]).map((key) => (
              <Toggle
                on={source === key}
                look="outline"
                key={key}
                onClick={() => setSource(key)}
                className="py-1.5 sm:py-1"
              >
                {BLEND_LABEL[key]}
              </Toggle>
            ))}
          </div>
        </div>
        <BlendWeightsPanel sites={sites} weights={weights} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={dirty ? 'primary' : 'outline'}
            onClick={saveRankings}
            disabled={!dirty}
            className={`py-2 sm:py-1.5 text-xs ${dirty ? 'font-medium ring-2 ring-glow shadow-md' : 'text-faint disabled:opacity-100'}`}
          >
            Save rankings
          </Button>
          <div className="hidden sm:flex flex-wrap items-center gap-2">
            <div ref={resetMenuRef} className="relative">
              <Button
                className="text-xs"
                onClick={() => {
                  setMoreOpen(false)
                  setResetOpen((o) => !o)
                }}
                aria-expanded={resetOpen}
                aria-haspopup="menu"
              >
                Reset <span aria-hidden="true">▾</span>
              </Button>
              {resetOpen && (
                <div
                  role="menu"
                  onKeyDown={MENU_KEYS}
                  className="absolute left-0 mt-1 z-20 min-w-[13rem] rounded-md border border-line bg-surface shadow-lg py-1"
                >
                  <MenuItem role="menuitem" disabled={!dirty} onClick={restoreSaved} className="py-2.5 text-ink-3 sm:py-2 sm:text-xs">
                    Restore saved board
                  </MenuItem>
                  <MenuItem role="menuitem" onClick={resetToBlend} className="py-2.5 text-ink-3 sm:py-2 sm:text-xs">
                    {`Reset to ${BLEND_LABEL[source]} order`}
                  </MenuItem>
                </div>
              )}
            </div>
            <Button className="text-xs" onClick={undo}>
              Undo
            </Button>
            <Button className="text-xs" onClick={redo}>
              Redo
            </Button>
            <Button className="text-xs" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button className="text-xs" onClick={() => fileRef.current?.click()}>
              Import CSV
            </Button>
            <Button
              className="text-xs hidden lg:inline-flex"
              onClick={() => void applyOnEspn()}
              title={espnHelper ? 'Helper connected' : 'Requires the Chrome helper'}
            >
              Apply on ESPN
            </Button>
          </div>
          <div ref={moreMenuRef} className="relative sm:hidden ml-auto">
            <Button
              className="text-xs"
              onClick={() => {
                setResetOpen(false)
                setMoreOpen((o) => !o)
              }}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
            >
              More
            </Button>
            {moreOpen && (
              <div
                role="menu"
                  onKeyDown={MENU_KEYS}
                className="absolute right-0 mt-1 z-20 min-w-[13rem] rounded-md border border-line bg-surface shadow-lg py-1"
              >
                <MenuItem
                  role="menuitem"
                  disabled={!dirty}
                  onClick={() => {
                    restoreSaved()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Restore saved board
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    resetToBlend()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  {`Reset to ${BLEND_LABEL[source]} order`}
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    undo()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Undo
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    redo()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Redo
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    exportCsv()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Export CSV
                </MenuItem>
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    fileRef.current?.click()
                    setMoreOpen(false)
                  }}
                  className="py-2.5 text-ink-3 sm:py-2 sm:text-xs"
                >
                  Import CSV
                </MenuItem>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            aria-label="Import CSV"
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) importCsv(file)
              e.target.value = ''
            }}
          />
        </div>
        {selectedPlayer ? (
          <div className="hidden lg:flex flex-wrap items-center gap-2 pt-1 border-t border-line-soft">
            <span className="text-xs text-muted">Selected</span>
            <span className="text-sm font-medium text-ink-2">{selectedPlayer.name}</span>
            <span className="text-xs text-faint">#{selectedRank > 0 ? selectedRank : '—'}</span>
            <Button className="text-xs" onClick={() => moveSelected(-1)} aria-label="Move up">
              ↑ Up
            </Button>
            <Button className="text-xs" onClick={() => moveSelected(1)} aria-label="Move down">
              ↓ Down
            </Button>
            <Button className="text-xs" onClick={() => setMovePlayerId(selectedPlayer.id)}>
              Move to…
            </Button>
          </div>
        ) : (
          <p className="hidden lg:block text-xs text-faint">Click a player to select, then use ↑/↓ or drag the handle.</p>
        )}
        {espnMsg ? (
          <p className="text-sm text-ink-4">{espnMsg}</p>
        ) : null}
        {importMsg ? (
          <p
            className={`text-sm ${
              importMsg.startsWith('Imported ')
                ? 'text-ink-4'
                : 'text-bad'
            }`}
          >
            {importMsg}
          </p>
        ) : null}
      </Card>

      {/* overflow-x-clip, not hidden: hidden would make the card a scroll
          container and pin the sticky column header to it instead of the page. */}
      <Card look="raised" ref={listRef} className="overflow-x-clip">
        {/* Changing page scrolls the list top into view, so the pager has to exist up here
            too -- otherwise every click leaves the controls off-screen below the fold. */}
        {visible.length > 0 ? (
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            total={visible.length}
            pageSize={resolvedPageSize}
            from={from}
            to={to}
            onPage={goToPage}
            onPageSize={setPageSize}
            className="border-b border-line"
          />
        ) : null}
        <div className="lg:hidden sticky top-14 z-20 flex items-center gap-1.5 px-3 py-2 bg-sunken border-b border-line text-2xs font-medium uppercase tracking-wider text-muted">
          <div className="w-7 shrink-0" />
          <div className="w-6 shrink-0 text-right">Rank</div>
          <div className="min-w-0 flex-1">Player</div>
        </div>
        <div className="hidden lg:flex sticky top-14 z-20 items-center gap-3 px-3 py-2 bg-sunken border-b border-line text-2xs font-medium uppercase tracking-wider text-muted">
          <div className="w-8 shrink-0" />
          <div className="w-10 shrink-0 text-right">Rank</div>
          <div className="min-w-0 flex-1">Player</div>
          <div className="flex items-center shrink-0" title={statsTitle}>
            {LAST_YEAR_COLS.map((col) => (
              <div key={col.key} className="w-11 text-right">
                {col.label}
              </div>
            ))}
          </div>
          <div
            className="w-24 shrink-0 text-right"
            title={`Pick order if the board were sorted by ${BLEND_LABEL[source]}.`}
          >
            Blend #
          </div>
          <div
            className="w-16 shrink-0 text-right"
            title={`Average ${source === 'adp' ? 'ADP' : 'ranking'} across the checked sites that list this player.`}
          >
            {BLEND_LABEL[source]}
          </div>
          <div className="w-14 shrink-0 text-right" title="Your rank minus Blend rank. Negative means you are higher on them.">
            Δ vs Blend
          </div>
          <div
            className="w-16 shrink-0 text-right leading-tight"
            title={`Your board position minus that player's ${BLEND_LABEL[source === 'adp' ? 'rank' : 'adp']} position, shown under each delta. Positive means you have him lower than that consensus.`}
          >
            Δ vs {BLEND_LABEL[source === 'adp' ? 'rank' : 'adp']}
          </div>
          <div
            className="w-24 shrink-0 text-right leading-tight"
            title="Your rank minus last saved rank. Negative means you moved them up since the last save. Dash if you have not saved yet."
          >
            Δ vs Last Rankings
          </div>
          <div className="w-[4.25rem] shrink-0" />
        </div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <SortableContext items={pagedFull.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            {pagedFull.map((p) => (
              <SortableRankRow
                key={p.id}
                player={p}
                rank={rankById.get(p.id) ?? 0}
                lastRank={savedRankById?.get(p.id) ?? null}
                stats={playerStats(p)}
                metric={source}
                selected={selectedId === p.id}
                onSelect={selectPlayer}
                onMoveTo={startMoveTo}
              />
            ))}
          </SortableContext>
          <DragOverlay dropAnimation={{ duration: 180, easing: 'ease-out' }}>
            {activePlayer ? (
              <div className="flex flex-col px-3 py-2 rounded-lg border border-line-blue-strong bg-surface shadow-xl w-[calc(100vw-1.5rem)] max-w-lg">
                <div className="flex items-start lg:items-center gap-3">
                  <div className="w-8 shrink-0 flex items-center justify-center text-faint">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                      <circle cx="5" cy="3" r="1.4" />
                      <circle cx="11" cy="3" r="1.4" />
                      <circle cx="5" cy="8" r="1.4" />
                      <circle cx="11" cy="8" r="1.4" />
                      <circle cx="5" cy="13" r="1.4" />
                      <circle cx="11" cy="13" r="1.4" />
                    </svg>
                  </div>
                  <RankRowBody
                    player={activePlayer}
                    rank={activeRank > 0 ? activeRank : 0}
                    lastRank={savedRankById?.get(activePlayer.id) ?? null}
                    stats={playerStats(activePlayer)}
                    metric={source}
                  />
                </div>
                <RankRowFooter
                  player={activePlayer}
                  rank={activeRank > 0 ? activeRank : 0}
                  lastRank={savedRankById?.get(activePlayer.id) ?? null}
                  stats={playerStats(activePlayer)}
                  metric={source}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
        {visible.length === 0 ? (
          <p className="text-center text-sm text-muted py-8">No players match these filters.</p>
        ) : (
          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            total={visible.length}
            pageSize={resolvedPageSize}
            from={from}
            to={to}
            onPage={goToPage}
            onPageSize={setPageSize}
            className="border-t border-line"
          />
        )}
      </Card>
      {isBelowLg && selectedPlayer && !movePlayer && !activeId ? (
        <PlayerDetailSheet
          player={selectedPlayer}
          rank={selectedRank > 0 ? selectedRank : 0}
          lastRank={savedRankById?.get(selectedPlayer.id) ?? null}
          stats={playerStats(selectedPlayer)}
          statsLabel={
            resolvedStatsFrom === 'projection'
              ? `${projectionSeasonShort} projections`
              : actualSeasonShort
          }
          dirty={dirty}
          onClose={() => setSelectedId(null)}
          onMoveUp={() => moveSelected(-1)}
          onMoveDown={() => moveSelected(1)}
          onMoveTo={() => setMovePlayerId(selectedPlayer.id)}
          onSave={saveRankings}
        />
      ) : null}
      {movePlayer ? (
        <MoveToModal
          player={movePlayer}
          currentRank={moveRank > 0 ? moveRank : 1}
          order={board.order}
          playersById={playersById}
          onConfirm={(rank) => confirmMoveTo(movePlayer.id, rank)}
          onClose={closeMoveTo}
          onNeedIds={onMoveNeedIds}
        />
      ) : null}
      {espnHelpOpen ? (
        <EspnHelperInstallDialog onClose={() => setEspnHelpOpen(false)} onRetry={() => void applyOnEspn()} />
      ) : null}
      {pendingImport ? (
        <Dialog onClose={() => setPendingImport(null)} labelledBy="import-confirm-title" layerClassName="z-[60]">
          <Heading size="card" id="import-confirm-title">
            Replace current order?
          </Heading>
          <p className="text-sm text-muted mt-2">
            This will replace your current order with {pendingImport.matched} players from this CSV. The change
            stays unsaved until you click Save.
          </p>
          {pendingImport.unknown.length ? (
            <p className="text-sm text-warning-strong mt-2">
              {pendingImport.unknown.length} id{pendingImport.unknown.length === 1 ? '' : 's'} in the file are not on
              the current board and will be skipped.
            </p>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setPendingImport(null)} className="py-2.5 flex-1 sm:flex-none sm:py-1.5">
              Cancel
            </Button>
            <Button variant="primary" onClick={confirmPendingImport} size="md" className="flex-1 sm:flex-none py-2.5 sm:py-1.5">
              Replace order
            </Button>
          </div>
        </Dialog>
      ) : null}
      {dirty && !selectedId ? (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-overlay backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="primary" onClick={saveRankings} size="md" className="w-full py-2.5">
            Save rankings
          </Button>
        </div>
      ) : null}
    </div>
  )
}
