import { useGetNbaTeamB2bRestQuery } from '../store/api/fantasyApi'
import PlayerNameLink from './PlayerNameLink'
import InjuryBadge from './InjuryBadge'
import { badgeFromStatus } from '../utils/injuryBadges'
import ErrorMessage from './ErrorMessage'
import InfoTip from './InfoTip'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import type { B2bLegSummary, B2bSetSummary, TeamB2bRestPlayer } from '../types/api'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useId,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { MOBILE_QUERY } from '../mobile/flag'
import { createPortal } from 'react-dom'
import { getErrorMessage } from '../utils/errorMessage'
import { statusKey } from '../mobile/ui'
import './teamB2bRest.css'

/** Stacked rows: at most this many B2B tiles visible without horizontal scroll. */
const MOBILE_B2B_VISIBLE_MAX = 8
const DESKTOP_B2B_VISIBLE_MAX = 8
const B2B_PLAYERS_PAGE_SIZE = 5

function useB2bPlayerPage(players: TeamB2bRestPlayer[]) {
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(players.length / B2B_PLAYERS_PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const start = current * B2B_PLAYERS_PAGE_SIZE
  const pagePlayers = players.slice(start, start + B2B_PLAYERS_PAGE_SIZE)

  const goToPage = useCallback(
    (next: number) => setPage(Math.max(0, Math.min(next, pageCount - 1))),
    [pageCount],
  )

  return { pagePlayers, current, pageCount, goToPage, start, total: players.length }
}

function B2bPlayersPager({
  total,
  start,
  shown,
  current,
  pageCount,
  onPage,
  mobile,
}: {
  total: number
  start: number
  shown: number
  current: number
  pageCount: number
  onPage: (page: number) => void
  mobile: boolean
}) {
  if (pageCount <= 1) return null
  const range =
    shown === 1 ? `${start + 1}` : `${start + 1}–${start + shown}`
  const pageBtn = mobile
    ? 'b2b-rest-pager-btn b2b-rest-pager-btn--mobile'
    : 'b2b-rest-pager-btn'
  return (
    <nav
      className={mobile ? 'b2b-rest-pager b2b-rest-pager--mobile' : 'b2b-rest-pager'}
      aria-label="B2B rest players pages"
    >
      <div className="b2b-rest-pager-copy">
        <p className="b2b-rest-pager-range" aria-live="polite">
          Showing <span className="b2b-rest-pager-range-strong">{range}</span> of{' '}
          <span className="b2b-rest-pager-range-strong">{total}</span> players · Page{' '}
          <span className="b2b-rest-pager-range-strong">{current + 1}</span> of {pageCount}
        </p>
      </div>
      <div className="b2b-rest-pager-nav" role="group" aria-label="Change page">
        <button
          type="button"
          className={pageBtn}
          disabled={current === 0}
          aria-label="Previous players page"
          onClick={() => onPage(current - 1)}
        >
          <span aria-hidden>‹</span>
          {!mobile ? <span className="b2b-rest-pager-btn-label">Prev</span> : null}
        </button>
        <button
          type="button"
          className={pageBtn}
          disabled={current >= pageCount - 1}
          aria-label="Next players page"
          onClick={() => onPage(current + 1)}
        >
          {!mobile ? <span className="b2b-rest-pager-btn-label">Next</span> : null}
          <span aria-hidden>›</span>
        </button>
      </div>
    </nav>
  )
}

function usePhoneWidth() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mq = window.matchMedia(MOBILE_QUERY)
      mq.addEventListener('change', onStoreChange)
      return () => mq.removeEventListener('change', onStoreChange)
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  )
}

const DESKTOP_INJURY_STYLES: Record<string, string> = {
  Out: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  'Day-To-Day': 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  Questionable: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  Doubtful: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  Probable: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
}

function injuryBadge(status: string, mobile: boolean, source?: 'report' | 'espn' | null) {
  const key = statusKey(status)
  if (key === 'ACTIVE' || key === 'AVAILABLE') return null
  if (source === 'espn') {
    return (
      <span className={`inline-flex shrink-0${mobile ? ' b2b-rest-mobile-injury' : ''}`}>
        <InjuryBadge info={badgeFromStatus('', status, 'espn')} />
      </span>
    )
  }
  const cls = DESKTOP_INJURY_STYLES[status] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
  const size = mobile ? 'text-[11px]' : 'text-[10px]'
  return (
    <span
      className={`inline-flex shrink-0 px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${size} ${cls}${
        mobile ? ' b2b-rest-mobile-injury' : ''
      }`}
    >
      {status}
    </span>
  )
}

interface TeamB2bRestSectionProps {
  teamId: string
  variant?: 'desktop' | 'mobile'
}

function formatNextB2bLine(days: number | null | undefined): string {
  if (days == null) return 'No B2B left'
  if (days === 0) return 'Next B2B today'
  if (days === 1) return 'Next B2B in 1 day'
  return `Next B2B in ${days} days`
}

function b2bHeadSubtitle(nextB2bInDays: number | null | undefined): string {
  return `completed sets · ${formatNextB2bLine(nextB2bInDays)}`
}

/** Tiles use the team's B2B sequence #, not 1…n within the player's row. */
function playerB2bSets(row: TeamB2bRestPlayer): B2bSetSummary[] {
  if (row.b2b_sets?.length) {
    return row.b2b_sets
  }
  const pattern = row.b2b_pattern ?? []
  const teamIdx = row.b2b_team_indices ?? []
  return pattern.map((split, i) => ({
    split,
    b2b_index: teamIdx[i] ?? i + 1,
    legs: [],
  }))
}

function B2bSetHighlightBar({
  count,
  value,
  onChange,
}: {
  count: number
  value: number | null
  onChange: (next: number | null) => void
}) {
  const labelId = useId()
  return (
    <div className="b2b-rest-pick" role="toolbar" aria-label="Highlight a team B2B set across players">
      <span className="b2b-rest-pick-label" id={labelId}>
        Highlight set
      </span>
      <div className="b2b-rest-pick-chips" role="group" aria-labelledby={labelId}>
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className={`b2b-rest-pick-chip${value === n ? ' b2b-rest-pick-chip--on' : ''}`}
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
          >
            B2B #{n}
          </button>
        ))}
      </div>
      {value != null ? (
        <button type="button" className="b2b-rest-pick-reset" onClick={() => onChange(null)}>
          Reset
        </button>
      ) : null}
    </div>
  )
}

function B2bPatternLegend() {
  return (
    <span className="b2b-rest-legend">
      <span className="b2b-rest-legend-item">
        <span className="b2b-rest-legend-swatch b2b-rest-legend-swatch--split" aria-hidden />
        Rested
      </span>
      <span className="b2b-rest-legend-item">
        <span className="b2b-rest-legend-swatch b2b-rest-legend-swatch--played" aria-hidden />
        Played both games
      </span>
    </span>
  )
}

function formatB2bLegLine(leg: B2bLegSummary): string {
  const d = new Date(`${leg.date}T12:00:00`)
  const when = Number.isNaN(d.getTime())
    ? leg.date
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const played = leg.player_played
    ? `Played · ${
        leg.player_minutes != null && leg.player_minutes >= 1
          ? `${Math.round(leg.player_minutes)} min`
          : '<1 min'
      }`
    : 'Did not play'
  return `${when} vs ${leg.opponent_abbreviation} · ${played}`
}

function B2bSetTip({ legs, style }: { legs: B2bLegSummary[]; style: { top: number; left: number } }) {
  return (
    <div className="b2b-seg-tip" style={style} role="tooltip">
      <ul className="b2b-seg-tip-list">
        {legs.map((leg) => (
          <li
            key={`${leg.date}-${leg.opponent_abbreviation}`}
            className={leg.player_played ? 'b2b-seg-tip-leg b2b-seg-tip-leg--played' : 'b2b-seg-tip-leg b2b-seg-tip-leg--sat'}
          >
            {formatB2bLegLine(leg)}
          </li>
        ))}
      </ul>
    </div>
  )
}

function B2bFrac({ satOnce, participated }: { satOnce: number; participated: number }) {
  return (
    <span className="b2b-rest-frac" title="Split nights / B2Bs played">
      {satOnce}
      <span className="b2b-rest-frac-dim">/</span>
      {participated}
    </span>
  )
}

function B2bHistoryTrack({
  sets,
  satOnce,
  participated,
  detail,
  mobile,
  highlightedB2b,
}: {
  sets: B2bSetSummary[]
  satOnce: number
  participated: number
  detail?: string
  mobile?: boolean
  highlightedB2b: number | null
}) {
  const aria = `${satOnce} of ${participated} back-to-backs with a split night. ${detail ?? ''}`.trim()
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null)
  const [tipPos, setTipPos] = useState({ top: 0, left: 0 })
  const segRefs = useRef<Array<HTMLButtonElement | null>>([])
  const activeIndex = pinnedIndex ?? hoverIndex
  const trackStyle = { '--b2b-seg-count': String(sets.length) } as CSSProperties

  const placeTip = useCallback((index: number) => {
    const el = segRefs.current[index]
    if (!el) return
    const rect = el.getBoundingClientRect()
    const width = 300
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8)
    setTipPos({ top: rect.bottom + 8, left })
  }, [])

  useEffect(() => {
    if (activeIndex == null) return
    placeTip(activeIndex)
    const onScroll = () => placeTip(activeIndex)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [activeIndex, placeTip])

  useEffect(() => {
    if (pinnedIndex == null) return
    const close = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (segRefs.current.some((el) => el?.contains(target))) return
      setPinnedIndex(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('touchstart', close)
    }
  }, [pinnedIndex])

  const stopRowNav = (e: SyntheticEvent) => {
    e.stopPropagation()
  }

  return (
    <div className="b2b-rest-history" aria-label={aria} onClick={mobile ? stopRowNav : undefined}>
      <div className="b2b-rest-track-wrap" onClick={mobile ? stopRowNav : undefined}>
        <div
          className="b2b-rest-track"
          style={trackStyle}
          role="group"
          aria-label="Back-to-back set history"
          data-scroll={
            sets.length > (mobile ? MOBILE_B2B_VISIBLE_MAX : DESKTOP_B2B_VISIBLE_MAX) ? true : undefined
          }
        >
          {sets.map((set, index) => {
            const b2bNum = set.b2b_index
            const role =
              set.split
                ? `B2B #${b2bNum}: rested one game in this back-to-back`
                : `B2B #${b2bNum}: played both games in this back-to-back`
            const spotlight = highlightedB2b != null && b2bNum === highlightedB2b
            const dim = highlightedB2b != null && !spotlight
            return (
              <div
                key={b2bNum}
                className={`b2b-seg-cell${spotlight ? ' b2b-seg-cell--spotlight' : ''}${dim ? ' b2b-seg-cell--dim' : ''}`}
              >
                <button
                  type="button"
                  ref={(el) => {
                    segRefs.current[index] = el
                  }}
                  className={`b2b-seg${set.split ? ' b2b-seg--split' : ' b2b-seg--played'}${activeIndex === index ? ' b2b-seg--active' : ''}${spotlight ? ' b2b-seg--spotlight' : ''}${dim ? ' b2b-seg--dim' : ''}`}
                  aria-label={role}
                  aria-expanded={activeIndex === index && set.legs.length > 0}
                  onMouseEnter={() => {
                    setHoverIndex(index)
                    if (set.legs.length > 0) placeTip(index)
                  }}
                  onMouseLeave={() => setHoverIndex(null)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setPinnedIndex((prev) => (prev === index ? null : index))
                    if (set.legs.length > 0) placeTip(index)
                  }}
                />
                <span className="b2b-seg-num" aria-hidden>
                  B2B #{b2bNum}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {activeIndex != null && sets[activeIndex]?.legs.length
        ? createPortal(
            <B2bSetTip legs={sets[activeIndex].legs} style={{ top: tipPos.top, left: tipPos.left }} />,
            document.body,
          )
        : null}
    </div>
  )
}

function B2bRestRow({
  playerId,
  playerName,
  satOnce,
  participated,
  injuryStatus,
  injurySource,
  detail,
  sets,
  mobile,
  highlightedB2b,
}: {
  playerId: string
  playerName: string
  satOnce: number
  participated: number
  injuryStatus?: string | null
  injurySource?: 'report' | 'espn' | null
  detail?: string
  sets: B2bSetSummary[]
  mobile: boolean
  highlightedB2b: number | null
}) {
  const track = (
    <B2bHistoryTrack
      sets={sets}
      satOnce={satOnce}
      participated={participated}
      detail={detail}
      mobile={mobile}
      highlightedB2b={highlightedB2b}
    />
  )

  if (mobile) {
    return (
      <li className="b2b-rest-row b2b-rest-row--mobile">
        <div className="b2b-rest-row-head">
          <div className="b2b-rest-mobile-name">
            <PlayerNameLink
              name={playerName}
              playerId={playerId}
              className="b2b-rest-mobile-name-link text-blue-700 dark:text-blue-300 hover:underline"
            />
            {injuryStatus ? injuryBadge(injuryStatus, mobile, injurySource) : null}
          </div>
          <B2bFrac satOnce={satOnce} participated={participated} />
        </div>
        {track}
      </li>
    )
  }

  return (
    <li className="b2b-rest-row">
      <div className="b2b-rest-name min-w-0">
        <PlayerNameLink
          name={playerName}
          playerId={playerId}
          className="b2b-rest-player-link text-blue-700 dark:text-blue-300 hover:underline font-medium"
        />
        {injuryStatus ? injuryBadge(injuryStatus, mobile, injurySource) : null}
      </div>
      <B2bFrac satOnce={satOnce} participated={participated} />
      {track}
    </li>
  )
}

export default function TeamB2bRestSection({ teamId, variant = 'desktop' }: TeamB2bRestSectionProps) {
  const { data, isLoading, error } = useGetNbaTeamB2bRestQuery(teamId, { skip: !teamId })
  const [highlightedB2b, setHighlightedB2b] = useState<number | null>(null)
  const tip = METRIC_GLOSSARY.b2bRestSatOnce
  const mobileShell = variant === 'mobile'
  const phoneWidth = usePhoneWidth()
  /** Stacked rows below md; desktop table at md+. Mobile NBA page always stacked. */
  const rowLayoutMobile = mobileShell || (variant === 'desktop' && phoneWidth)
  const players = data?.players ?? []
  const {
    pagePlayers,
    current: playerPage,
    pageCount: playerPageCount,
    goToPage: goToPlayerPage,
    start: playerPageStart,
    total: playerTotal,
  } = useB2bPlayerPage(players)

  if (isLoading) {
    const loadingShell = mobileShell
      ? 'mr-nba-b2b-panel b2b-rest-shell b2b-rest-shell--mobile'
      : 'b2b-rest-shell b2b-rest-shell--desktop w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/80 shadow-sm'
    return (
      <div className={loadingShell} aria-busy="true">
        <FilePlaceholderHeader mobile={mobileShell} />
        <p className={mobileShell ? 'mr-meta b2b-rest-empty' : 'b2b-rest-empty'}>Loading…</p>
      </div>
    )
  }
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load B2B rest')} />
  if (!data) return null

  const shellClass = [
    mobileShell
      ? 'mr-nba-b2b-panel b2b-rest-shell b2b-rest-shell--mobile'
      : 'b2b-rest-shell b2b-rest-shell--desktop w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/80 shadow-sm',
    rowLayoutMobile && !mobileShell ? 'b2b-rest-shell--mobile' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const header = (
    <header className="b2b-rest-head">
      <div className="b2b-rest-head-copy">
        <p className="b2b-rest-head-title">
          Players rest on B2B
          <InfoTip title={tip.title} body={tip.body} formula={tip.formula} />
        </p>
        <p className={mobileShell ? 'b2b-rest-head-sub mr-meta' : 'b2b-rest-head-sub'}>
          {b2bHeadSubtitle(data.next_b2b_in_days)}
        </p>
      </div>
      <TeamB2bStatChip count={data.team_b2b_count} />
    </header>
  )

  let body: ReactNode
  if (data.team_b2b_count === 0) {
    body = (
      <p className={mobileShell ? 'mr-nba-empty b2b-rest-empty' : 'b2b-rest-empty'}>
        No finished back-to-backs for this team yet.
      </p>
    )
  } else if (players.length === 0) {
    body = (
      <p className={mobileShell ? 'mr-nba-empty b2b-rest-empty' : 'b2b-rest-empty'}>
        No split-night patterns yet — everyone played both legs or sat both.
      </p>
    )
  } else {
    body = (
      <>
        {rowLayoutMobile ? (
          <ul className="b2b-rest-list" aria-label="Players with back-to-back split patterns">
            {pagePlayers.map((row) => (
              <B2bRestRow
                key={row.player_id}
                playerId={row.player_id}
                playerName={row.player_name}
                satOnce={row.sat_once}
                participated={row.participated}
                injuryStatus={row.injury_status}
                injurySource={row.injury_source}
                detail={row.detail}
                sets={playerB2bSets(row)}
                mobile
                highlightedB2b={highlightedB2b}
              />
            ))}
          </ul>
        ) : (
          <div className="b2b-rest-grid">
            <div className="b2b-rest-cols" role="row">
              <span className="b2b-rest-col b2b-rest-col--name">Player</span>
              <span className="b2b-rest-col b2b-rest-col--sat">Sat</span>
              <span className="b2b-rest-col b2b-rest-col--pattern">
                B2B history
                <InfoTip title={tip.title} body={tip.body} formula={tip.formula} />
              </span>
            </div>
            <ul className="b2b-rest-list" aria-label="Players with back-to-back split patterns">
              {pagePlayers.map((row) => (
                <B2bRestRow
                  key={row.player_id}
                  playerId={row.player_id}
                  playerName={row.player_name}
                  satOnce={row.sat_once}
                  participated={row.participated}
                  injuryStatus={row.injury_status}
                injurySource={row.injury_source}
                  detail={row.detail}
                  sets={playerB2bSets(row)}
                  mobile={false}
                  highlightedB2b={highlightedB2b}
                />
              ))}
            </ul>
          </div>
        )}
        <B2bPlayersPager
          total={playerTotal}
          start={playerPageStart}
          shown={pagePlayers.length}
          current={playerPage}
          pageCount={playerPageCount}
          onPage={goToPlayerPage}
          mobile={mobileShell || rowLayoutMobile}
        />
        <footer className="b2b-rest-legend-foot">
          <B2bPatternLegend />
        </footer>
      </>
    )
  }

  const showPick = data.team_b2b_count > 0 && players.length > 0

  return (
    <div className={shellClass}>
      {header}
      {showPick ? (
        <B2bSetHighlightBar
          count={data.team_b2b_count}
          value={highlightedB2b}
          onChange={setHighlightedB2b}
        />
      ) : null}
      <div className={rowLayoutMobile ? 'b2b-rest-mobile-body' : undefined}>{body}</div>
    </div>
  )
}

function TeamB2bStatChip({ count }: { count: number }) {
  return (
    <div
      className="b2b-rest-head-stat"
      role="status"
      aria-label={`${count} total B2B so far this season`}
    >
      <span className="b2b-rest-head-stat-value">{count}</span>
      <span className="b2b-rest-head-stat-label">Total B2B so far</span>
    </div>
  )
}

function FilePlaceholderHeader({ mobile }: { mobile: boolean }) {
  return (
    <header className="b2b-rest-head b2b-rest-head--loading">
      <div className="b2b-rest-head-copy">
        <p className="b2b-rest-head-title">Players rest on B2B</p>
        {!mobile ? <p className="b2b-rest-head-sub">completed sets</p> : null}
      </div>
    </header>
  )
}