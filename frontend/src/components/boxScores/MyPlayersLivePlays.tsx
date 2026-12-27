import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useGetGameBoxScoreQuery } from '../../store/api/fantasyApi'
import type { GameBoxScore } from '../../types/boxScore'
import { useMobileRedesign } from '../../mobile/flag'
import { PlayerHeadshot } from '../PlayerHeadshot'
import {
  BottomSheet,
  Button,
  Checkbox,
  ClearableSelectButton,
  Heading,
  PhoneButton,
  useClickAway,
  useOpenFocus,
  useSheetHistory,
} from '../../ui'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { PlayRow } from './playByPlayShared'
import type { MyAppearance } from './myPlayerGroups'
import {
  collectMineLivePlays,
  filterMineLivePlays,
  PLAY_EVENT_LABEL,
  playEventTypesIn,
  playFilterGames,
  type PlayEventType,
  type PlayFilterGame,
} from './myLivePlays'

const SHEET_ID = 'my-live-plays'

function LiveBoxLoader({
  gameId,
  live,
  onBox,
}: {
  gameId: string
  live: boolean
  onBox: (gameId: string, box: GameBoxScore | null, failed: boolean) => void
}) {
  const query = useGetGameBoxScoreQuery(gameId, { pollingInterval: live ? 60_000 : 0 })
  const box = query.data?.game_id === gameId ? query.data : null
  useEffect(() => {
    onBox(gameId, box, query.isError)
  }, [gameId, box, query.isError, onBox])
  return null
}

function toggleHidden<T>(hidden: ReadonlySet<T>, value: T): Set<T> {
  const next = new Set(hidden)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  return next
}

function teamLogo(logo: string, abbr: string) {
  return logo || nbaTeamLogoUrl(abbr, 64)
}

function TeamLogo({ src, size = 16 }: { src: string; size?: number }) {
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
      onError={event => { event.currentTarget.style.visibility = 'hidden' }}
    />
  )
}

function selectSummary(emptyLabel: string, chosen: string[]) {
  if (chosen.length === 0) return emptyLabel
  if (chosen.length === 1) return chosen[0]
  return `${chosen.length} selected`
}

function GroupCheckbox({
  checked,
  mixed,
  label,
  className,
  onChange,
}: {
  checked: boolean
  mixed: boolean
  label: string
  className: string
  onChange: () => void
}) {
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed
  }, [mixed])
  return (
    <Checkbox
      ref={box}
      className={className}
      checked={checked}
      aria-label={label}
      onChange={onChange}
    />
  )
}

function GameMark({ game, size = 16 }: { game: PlayFilterGame; size?: number }) {
  return (
    <>
      <TeamLogo src={teamLogo(game.awayLogo, game.awayAbbr)} size={size} />
      <span>{game.awayAbbr}</span>
      <span aria-hidden="true">@</span>
      <TeamLogo src={teamLogo(game.homeLogo, game.homeAbbr)} size={size} />
      <span>{game.homeAbbr}</span>
    </>
  )
}

function FoldChevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      className={`h-4 w-4 shrink-0 text-faint transition-transform${open ? '' : ' -rotate-90'}`}
    >
      <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function gameCheckState(game: PlayFilterGame, selected: ReadonlySet<string>) {
  const on = game.players.filter(player => selected.has(player.id)).length
  return { allOn: on === game.players.length, mixed: on > 0 && on < game.players.length }
}

function gamePlayerCount(game: PlayFilterGame, selected: ReadonlySet<string>) {
  const on = game.players.filter(player => selected.has(player.id)).length
  const total = game.players.length
  if (on === total) return total === 1 ? '1 player' : `${total} players`
  return `${on} of ${total} players`
}

interface PhoneMenuPos {
  top: number
  left: number
  width: number
  maxHeight: number
}

function placePhoneMenu(
  anchor: DOMRect,
  align: 'left' | 'right',
  minWidth: number,
  menuHeight: number,
): PhoneMenuPos {
  const pad = 8
  const gap = 4
  const width = Math.min(Math.max(anchor.width, minWidth), window.innerWidth - pad * 2)
  let left = align === 'right' ? anchor.right - width : anchor.left
  left = Math.max(pad, Math.min(left, window.innerWidth - width - pad))
  const below = window.innerHeight - anchor.bottom - pad
  const above = anchor.top - pad
  const needed = menuHeight || 180
  const openUp = below < needed && above > below
  const maxHeight = Math.max(120, (openUp ? above : below) - gap)
  const height = menuHeight ? Math.min(menuHeight, maxHeight) : maxHeight
  const top = openUp ? Math.max(pad, anchor.top - gap - height) : anchor.bottom + gap
  return { top, left, width, maxHeight }
}

function useDropUp(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  menu: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const anchor = box.current?.getBoundingClientRect()
      const node = menu.current
      const height = node?.offsetHeight ?? 0
      if (!anchor || !node || !height) return
      const below = window.innerHeight - anchor.bottom - 8
      const above = anchor.top - 8
      const dropUp = below < height && above > below
      node.classList.toggle('bottom-full', dropUp)
      node.classList.toggle('mb-1', dropUp)
      node.classList.toggle('mt-1', !dropUp)
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (observer && menu.current) observer.observe(menu.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  })
}

function PhoneFilterMenu({
  open,
  anchor,
  menu,
  listId,
  label,
  align,
  minWidth,
  children,
}: {
  open: boolean
  anchor: RefObject<HTMLElement | null>
  menu: RefObject<HTMLDivElement | null>
  listId: string
  label: string
  align: 'left' | 'right'
  minWidth: number
  children: ReactNode
}) {
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect()
      const node = menu.current
      if (!rect || !node) return
      const pos = placePhoneMenu(rect, align, minWidth, node.scrollHeight)
      node.style.top = `${pos.top}px`
      node.style.left = `${pos.left}px`
      node.style.width = `${pos.width}px`
      node.style.maxHeight = `${pos.maxHeight}px`
      node.style.visibility = 'visible'
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (observer && menu.current) observer.observe(menu.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, menu, align, minWidth])
  if (!open) return null
  return createPortal(
    <div
      ref={menu}
      id={listId}
      role="group"
      aria-label={label}
      tabIndex={-1}
      style={{ position: 'fixed', visibility: 'hidden' }}
      className="z-[70] overflow-y-auto rounded-mr-ctl border border-mr-border bg-mr-card py-1 font-mr shadow-lg outline-none"
    >
      {children}
    </div>,
    document.body,
  )
}

function PhoneMultiSelect<T extends string>({
  label,
  allLabel,
  emptyLabel,
  options,
  selected,
  onToggle,
  onReset,
}: {
  label: string
  allLabel: string
  emptyLabel: string
  options: { id: T; label: string; content?: ReactNode }[]
  selected: ReadonlySet<T>
  onToggle: (id: T) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  const close = () => setOpen(false)
  useClickAway([box, menu], close, { open })
  useOpenFocus(menu, open)
  const chosen = options.filter(option => selected.has(option.id)).map(option => option.label)
  const allOn = chosen.length === options.length
  const summary = allOn ? allLabel : selectSummary(emptyLabel, chosen)
  return (
    <div className="relative min-w-0 flex-1" ref={box}>
      <button
        type="button"
        className={`mr-select mr-wide w-full${!allOn ? ' border-mr-primary! text-mr-primary!' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${summary}`}
        onClick={() => setOpen(current => !current)}
      >
        <span className="mr-select-label">{summary}</span>
        <span className="mr-caret" aria-hidden="true">▾</span>
      </button>
      <PhoneFilterMenu
        open={open}
        anchor={box}
        menu={menu}
        listId={listId}
        label={label}
        align="left"
        minWidth={256}
      >
        {!allOn && (
          <div className="flex justify-end px-3 py-1.5">
            <button type="button" className="mr-link" onClick={onReset}>Reset</button>
          </div>
        )}
        {options.map(option => (
          <label key={option.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 px-3 py-2 text-compact text-mr-text">
            <Checkbox
              className="size-4.5 accent-mr-primary"
              checked={selected.has(option.id)}
              aria-label={option.label}
              onChange={() => onToggle(option.id)}
            />
            {option.content ?? option.label}
          </label>
        ))}
      </PhoneFilterMenu>
    </div>
  )
}

function DesktopMultiSelect<T extends string>({
  label,
  allLabel,
  emptyLabel,
  options,
  selected,
  onToggle,
  onReset,
}: {
  label: string
  allLabel: string
  emptyLabel: string
  options: { id: T; label: string; content?: ReactNode }[]
  selected: ReadonlySet<T>
  onToggle: (id: T) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  useDropUp(open, box, menu)
  useClickAway(box, () => setOpen(false), { open })
  useOpenFocus(menu, open)
  const chosen = options.filter(option => selected.has(option.id)).map(option => option.label)
  const allOn = chosen.length === options.length
  const summary = allOn ? allLabel : selectSummary(emptyLabel, chosen)
  return (
    <div className="relative min-w-0 flex-1" ref={box}>
      <ClearableSelectButton
        active={!allOn}
        aria-label={`${label}: ${summary}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(current => !current)}
        onClear={allOn ? undefined : onReset}
        clearLabel={`Reset ${label.toLowerCase()}`}
        caret={<span aria-hidden="true" className="pr-1.5 text-faint">▾</span>}
        className="w-full text-xs"
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
      </ClearableSelectButton>
      {open && (
        <div
          ref={menu}
          id={listId}
          role="group"
          aria-label={label}
          tabIndex={-1}
          className="absolute left-0 z-20 mt-1 w-max min-w-64 rounded-lg border border-line bg-surface py-1.5 shadow-lg outline-none"
        >
          {options.map(option => (
            <label
              key={option.id}
              className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-ink-2 hover:bg-sunken"
            >
              <Checkbox
                checked={selected.has(option.id)}
                onChange={() => onToggle(option.id)}
                aria-label={option.label}
                className="h-4 w-4"
              />
              {option.content ?? option.label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

function PhoneGamePlayerSelect({
  games,
  selected,
  onTogglePlayer,
  onToggleGame,
  onReset,
}: {
  games: PlayFilterGame[]
  selected: ReadonlySet<string>
  onTogglePlayer: (id: string) => void
  onToggleGame: (game: PlayFilterGame) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  const players = games.flatMap(game => game.players)
  const chosen = players.filter(player => selected.has(player.id)).map(player => player.name)
  const allOn = chosen.length === players.length
  const summary = allOn ? 'All games' : selectSummary('No players', chosen)
  const close = () => {
    setOpen(false)
    setExpanded(new Set())
  }
  useClickAway([box, menu], close, { open })
  useOpenFocus(menu, open)
  return (
    <div className="relative min-w-0 flex-1" ref={box}>
      <button
        type="button"
        className={`mr-select mr-wide w-full${!allOn ? ' border-mr-primary! text-mr-primary!' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Game: ${summary}`}
        onClick={() => {
          if (open) close()
          else setOpen(true)
        }}
      >
        <span className="mr-select-label">{summary}</span>
        <span className="mr-caret" aria-hidden="true">▾</span>
      </button>
      <PhoneFilterMenu
        open={open}
        anchor={box}
        menu={menu}
        listId={listId}
        label="Game"
        align="right"
        minWidth={288}
      >
        {!allOn && (
          <div className="flex justify-end px-3 py-1.5">
            <button type="button" className="mr-link" onClick={onReset}>Reset</button>
          </div>
        )}
        {games.map(game => {
          const state = gameCheckState(game, selected)
          const playersOpen = expanded.has(game.id)
          const countLabel = gamePlayerCount(game, selected)
          return (
            <div key={game.id} role="group" aria-label={game.label}>
              <div className="flex min-h-10 items-center gap-2 px-3 py-1.5">
                <GroupCheckbox
                  className="size-4 accent-mr-primary"
                  checked={state.allOn}
                  mixed={state.mixed}
                  label={game.label}
                  onChange={() => onToggleGame(game)}
                />
                <button
                  type="button"
                  className="mr-fold min-w-0 flex-1"
                  aria-expanded={playersOpen}
                  aria-label={`${game.label}, ${countLabel}`}
                  onClick={() => setExpanded(current => toggleHidden(current, game.id))}
                >
                  <span className="inline-flex min-w-0 flex-1 items-center gap-1 text-xs font-bold text-mr-text">
                    <GameMark game={game} />
                  </span>
                  <span className="shrink-0 text-2xs font-semibold text-mr-muted">{countLabel}</span>
                  <svg aria-hidden viewBox="0 0 20 20" className={`mr-fold-chev${playersOpen ? '' : ' mr-fold-closed'}`}>
                    <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
              {playersOpen && game.players.map(player => (
                <label key={player.id} className="flex min-h-10 items-center gap-2 px-3 py-1.5 pl-8">
                  <Checkbox
                    className="size-4 accent-mr-primary"
                    checked={selected.has(player.id)}
                    aria-label={player.name}
                    onChange={() => onTogglePlayer(player.id)}
                  />
                  <PlayerHeadshot playerId={player.id} size={22} />
                  <span className="min-w-0 truncate text-xs text-mr-text">{player.name}</span>
                </label>
              ))}
            </div>
          )
        })}
      </PhoneFilterMenu>
    </div>
  )
}

function DesktopGamePlayerSelect({
  games,
  selected,
  onTogglePlayer,
  onToggleGame,
  onReset,
}: {
  games: PlayFilterGame[]
  selected: ReadonlySet<string>
  onTogglePlayer: (id: string) => void
  onToggleGame: (game: PlayFilterGame) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const box = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const listId = useId()
  const close = () => {
    setOpen(false)
    setExpanded(new Set())
  }
  useDropUp(open, box, menu)
  useClickAway(box, close, { open })
  useOpenFocus(menu, open)
  const players = games.flatMap(game => game.players)
  const chosen = players.filter(player => selected.has(player.id)).map(player => player.name)
  const allOn = chosen.length === players.length
  const summary = allOn ? 'All games' : selectSummary('No players', chosen)
  return (
    <div className="relative min-w-0 flex-1" ref={box}>
      <ClearableSelectButton
        active={!allOn}
        aria-label={`Game: ${summary}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => {
          if (open) close()
          else setOpen(true)
        }}
        onClear={allOn ? undefined : onReset}
        clearLabel="Reset game"
        caret={<span aria-hidden="true" className="pr-1.5 text-faint">▾</span>}
        className="w-full text-xs"
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
      </ClearableSelectButton>
      {open && (
        <div
          ref={menu}
          id={listId}
          role="group"
          aria-label="Game"
          tabIndex={-1}
          className="absolute right-0 z-20 mt-1 w-max min-w-72 rounded-lg border border-line bg-surface py-1.5 shadow-lg outline-none"
        >
          {games.map(game => {
            const state = gameCheckState(game, selected)
            const playersOpen = expanded.has(game.id)
            const countLabel = gamePlayerCount(game, selected)
            return (
              <div key={game.id} role="group" aria-label={game.label}>
                <div className="flex items-center gap-2.5 px-3 py-2 hover:bg-sunken">
                  <GroupCheckbox
                    checked={state.allOn}
                    mixed={state.mixed}
                    label={game.label}
                    onChange={() => onToggleGame(game)}
                    className="h-4 w-4"
                  />
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    aria-expanded={playersOpen}
                    aria-label={`${game.label}, ${countLabel}`}
                    onClick={() => setExpanded(current => toggleHidden(current, game.id))}
                  >
                    <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-sm font-semibold text-ink-2">
                      <GameMark game={game} size={20} />
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-muted">{countLabel}</span>
                    <FoldChevron open={playersOpen} />
                  </button>
                </div>
                {playersOpen && game.players.map(player => (
                  <label
                    key={player.id}
                    className="flex cursor-pointer items-center gap-2.5 py-2 pl-9 pr-3 text-sm text-ink-2 hover:bg-sunken"
                  >
                    <Checkbox
                      checked={selected.has(player.id)}
                      onChange={() => onTogglePlayer(player.id)}
                      aria-label={player.name}
                      className="h-4 w-4"
                    />
                    <PlayerHeadshot playerId={player.id} size={28} />
                    <span className="min-w-0 truncate">{player.name}</span>
                  </label>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function LivePlaysFeed({
  appearances,
  boxes,
  loading,
  anyFailed,
  onOpenGame,
  phone,
  live,
}: {
  appearances: MyAppearance[]
  boxes: GameBoxScore[]
  loading: boolean
  anyFailed: boolean
  onOpenGame: (gameId: string) => void
  phone: boolean
  live: boolean
}) {
  const [hiddenTypes, setHiddenTypes] = useState<Set<PlayEventType>>(() => new Set())
  const [hiddenPlayers, setHiddenPlayers] = useState<Set<string>>(() => new Set())
  const allPlays = useMemo(() => collectMineLivePlays(boxes, appearances), [boxes, appearances])
  const eventTypes = useMemo(() => playEventTypesIn(allPlays), [allPlays])
  const games = useMemo(() => playFilterGames(allPlays, appearances), [allPlays, appearances])
  const players = useMemo(() => games.flatMap(game => game.players), [games])
  const selectedTypes = useMemo(
    () => new Set(eventTypes.filter(type => !hiddenTypes.has(type))),
    [eventTypes, hiddenTypes],
  )
  const selectedPlayers = useMemo(
    () => new Set(players.map(player => player.id).filter(id => !hiddenPlayers.has(id))),
    [players, hiddenPlayers],
  )
  const shown = filterMineLivePlays(allPlays, selectedTypes, selectedPlayers)
  const filtersOn = hiddenTypes.size > 0 || hiddenPlayers.size > 0
  const canFilter = eventTypes.length > 0 || players.length > 1
  const typeOptions = eventTypes.map(type => ({ id: type, label: PLAY_EVENT_LABEL[type] }))
  const FilterSelect = phone ? PhoneMultiSelect : DesktopMultiSelect
  const GameSelect = phone ? PhoneGamePlayerSelect : DesktopGamePlayerSelect
  const toggleGame = (game: PlayFilterGame) => {
    const ids = game.players.map(player => player.id)
    const allOn = ids.every(id => !hiddenPlayers.has(id))
    setHiddenPlayers(current => {
      const next = new Set(current)
      for (const id of ids) {
        if (allOn) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {canFilter && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {eventTypes.length > 0 && (
            <FilterSelect
              label="Event type"
              allLabel="All types"
              emptyLabel="No types"
              options={typeOptions}
              selected={selectedTypes}
              onToggle={type => setHiddenTypes(current => toggleHidden(current, type))}
              onReset={() => setHiddenTypes(new Set())}
            />
          )}
          {players.length > 1 && (
            <GameSelect
              games={games}
              selected={selectedPlayers}
              onTogglePlayer={playerId => setHiddenPlayers(current => toggleHidden(current, playerId))}
              onToggleGame={toggleGame}
              onReset={() => setHiddenPlayers(new Set())}
            />
          )}
        </div>
      )}
      {loading && boxes.length === 0 ? (
        <p className="px-1 py-6 text-center text-xs text-faint">Loading plays…</p>
      ) : shown.length === 0 ? (
        <p className="px-1 py-6 text-center text-xs text-faint">
          {filtersOn
            ? 'No plays match these filters.'
            : live ? 'None of your players in a play yet.' : 'None of your players in a play.'}
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg border border-line-soft">
          <div aria-hidden="true" className="sticky top-0 z-10 flex items-center gap-2 border-b border-line-soft bg-overlay px-2 py-1 text-3xs font-semibold uppercase tracking-wide text-faint backdrop-blur">
            <span className="w-11 shrink-0 text-right">Time</span>
            <span className="min-w-0 flex-1">Play</span>
            <span className="w-16 shrink-0 text-center">Score</span>
          </div>
          <ol>
            {shown.map(row => (
              <PlayRow
                key={row.key}
                play={row.play}
                game={row.game}
                mineNames={row.mineNames}
                showPeriod
                matchup={row.matchup}
                onOpenMatchup={() => onOpenGame(row.game.game_id)}
              />
            ))}
          </ol>
        </div>
      )}
      {anyFailed && (
        <p className="mt-2 text-xs text-danger" role="alert">Could not load every box.</p>
      )}
    </div>
  )
}

interface MyPlayersLivePlaysParts {
  loaders: ReactNode
  trigger: ReactNode
  pane: ReactNode
  sheet: ReactNode
  phone: boolean
}

/** Merged play-by-play for rostered players in games that have tipped. */
function useMyPlayersLivePlays({
  appearances,
  gameIds,
  liveGameIds,
  onOpenGame,
  desktopOpen,
  onDesktopOpen,
}: {
  appearances: MyAppearance[]
  gameIds: string[]
  liveGameIds: string[]
  onOpenGame: (gameId: string) => void
  desktopOpen: boolean
  onDesktopOpen: () => void
}): MyPlayersLivePlaysParts | null {
  const phone = useMobileRedesign()
  const titleId = useId()
  const sheet = useSheetHistory(SHEET_ID)
  const [boxes, setBoxes] = useState<Record<string, GameBoxScore>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})

  const onBox = useCallback((gameId: string, box: GameBoxScore | null, isError: boolean) => {
    setBoxes(current => {
      if (!box) {
        if (!(gameId in current)) return current
        const next = { ...current }
        delete next[gameId]
        return next
      }
      if (current[gameId] === box) return current
      return { ...current, [gameId]: box }
    })
    setFailed(current => {
      if (Boolean(current[gameId]) === isError) return current
      return { ...current, [gameId]: isError }
    })
  }, [])

  if (gameIds.length === 0 || appearances.length === 0) return null

  const loaded = gameIds.map(id => boxes[id]).filter((box): box is GameBoxScore => Boolean(box))
  const loading = gameIds.some(id => !boxes[id] && !failed[id])
  const anyFailed = gameIds.some(id => failed[id])
  const live = liveGameIds.length > 0
  const title = live ? 'Live plays' : 'Plays'
  const liveIds = new Set(liveGameIds)
  const openGame = (gameId: string) => {
    if (phone) sheet.hide()
    onOpenGame(gameId)
  }

  const feed = (
    <LivePlaysFeed
      appearances={appearances}
      boxes={loaded}
      loading={loading}
      anyFailed={anyFailed}
      onOpenGame={openGame}
      phone={phone}
      live={live}
    />
  )

  const trigger = phone ? (
    <PhoneButton size="sm" aria-haspopup="dialog" aria-expanded={sheet.open} onClick={sheet.show}>
      {title}
    </PhoneButton>
  ) : (
    <Button variant="outline" size="sm" aria-expanded={desktopOpen} onClick={onDesktopOpen}>
      {title}
    </Button>
  )

  return {
    phone,
    loaders: gameIds.map(gameId => (
      <LiveBoxLoader key={gameId} gameId={gameId} live={liveIds.has(gameId)} onBox={onBox} />
    )),
    trigger,
    pane: (
      <section
        aria-labelledby={titleId}
        className="flex max-h-[min(32rem,calc(100dvh-4.5rem))] min-h-[16rem] min-w-0 flex-col border-t border-line-card px-3 py-3 lg:sticky lg:top-3 lg:max-h-[calc(100dvh-4.5rem)] lg:border-l lg:border-t-0"
      >
        <Heading as="h3" size="card" id={titleId}>{title}</Heading>
        <p className="mb-2 mt-0.5 text-xs text-muted">Your players · newest first</p>
        {feed}
      </section>
    ),
    sheet: (
      <BottomSheet open={sheet.open} onClose={sheet.hide} title={title}>
        <p className="mb-2 text-xs text-muted">Your players · newest first</p>
        {feed}
      </BottomSheet>
    ),
  }
}

/** Loads boxes once, then lets My players place the header control, desktop pane, or phone sheet. */
export default function MyPlayersLivePlays({
  children,
  ...props
}: {
  appearances: MyAppearance[]
  gameIds: string[]
  liveGameIds: string[]
  onOpenGame: (gameId: string) => void
  desktopOpen: boolean
  onDesktopOpen: () => void
  children: (parts: MyPlayersLivePlaysParts) => ReactNode
}) {
  const parts = useMyPlayersLivePlays(props)
  if (!parts) return children({
    loaders: null,
    trigger: null,
    pane: null,
    sheet: null,
    phone: false,
  })
  return children(parts)
}
