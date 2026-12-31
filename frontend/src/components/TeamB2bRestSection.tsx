import { useState, type ReactNode } from 'react'
import type { B2bSetSummary } from '../types/api'
import { B2bHistoryTrack, B2bFrac, B2bSetHighlightBar } from './b2bRest/B2bHistoryTrack'
import { playerB2bSets } from './b2bRest/b2bSets'
import PlayerNameLink from './PlayerNameLink'
import { B2bPlayersPager } from './b2bRest/b2bPlayers'
import { injuryBadge } from './b2bRest/b2bInjury'
import { usePhoneWidth, useB2bPlayerPage } from './b2bRest/useB2bPlayers'
import { useGetNbaTeamB2bRestQuery } from '../store/api/fantasyApi'
import { METRIC_GLOSSARY } from '../constants/metricGlossary'
import ErrorMessage from './ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import InfoTip from './InfoTip'
import './teamB2bRest.css'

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
              className="b2b-rest-mobile-name-link text-link-strong hover:underline"
            />
            {injuryStatus ? injuryBadge(injuryStatus, mobile, injurySource, playerName) : null}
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
          className="b2b-rest-player-link text-link-strong hover:underline font-medium"
        />
        {injuryStatus ? injuryBadge(injuryStatus, mobile, injurySource, playerName) : null}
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
      : 'b2b-rest-shell b2b-rest-shell--desktop w-full rounded-xl border border-line bg-surface shadow-sm'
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
      : 'b2b-rest-shell b2b-rest-shell--desktop w-full rounded-xl border border-line bg-surface shadow-sm',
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
            <div className="b2b-rest-cols">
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
