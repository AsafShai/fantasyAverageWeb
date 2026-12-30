import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useTeamBoard } from '../../hooks/useTeamBoard'
import { SCHEDULE_LENGTHS, type TeamDetailPage, type ViewId } from '../../hooks/useTeamDetailPage'
import { ensureMobileFonts } from '../../mobile/fonts'
import type { TeamDetail } from '../../types/api'
import { formatShort } from '../../utils/dateRange'
import { liveMoment } from '../../utils/live'
import { Button, CloseIcon, Dialog, Segmented, useClickAway } from '../../ui'
import DataDateBadge from '../DataDateBadge'
import DateRangePicker from '../DateRangePicker'
import LiveBadge from '../live/LiveBadge'
import { MatchupExpandPanel } from '../MatchupDisplay'
import { MyTeamMark } from '../MyTeamMark'
import { TeamShareButton } from '../share/TeamShareButton'
import { WeightedMark } from '../WeightedMark'
import { B2bKey } from './boardParts'
import { BoardGap, NightFoot, PeriodCoverage } from './BoardStates'
import { DeskBoard } from './DeskBoard'
import { NightStrip } from './NightStrip'
import { TeamRail } from './TeamRail'
import { useBoardWindows } from './useBoardWindows'
import { ZPopover } from './ZPanel'

const VIEWS: { value: ViewId; label: string }[] = [
  { value: 'night', label: 'This night' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'last_7', label: '7 days' },
  { value: 'last_15', label: '15 days' },
  { value: 'last_30', label: '30 days' },
  { value: 'season', label: 'Season' },
  { value: 'custom', label: 'Custom' },
]

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return <button type="button" className="mr-tm-chip" aria-pressed={on} title={title} onClick={onClick}>{children}</button>
}

/** The Team page on a computer: the players on the left, everything about the team in a column on the right. */
export function TeamDesk({ t, team }: { t: TeamDetailPage; team: TeamDetail }) {
  const board = useTeamBoard(t)
  const windows = useBoardWindows(t, team, board)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [picking, setPicking] = useState(false)
  const [pickingDates, setPickingDates] = useState(false)
  const views = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const [topHeight, setTopHeight] = useState(0)
  useClickAway(views, () => setPickingDates(false), { open: pickingDates })
  // The table's font; the rest of the desktop site keeps its own.
  useLayoutEffect(() => ensureMobileFonts(), [])
  // The table's heading sticks right under the dates and the controls, however many lines those take.
  useLayoutEffect(() => {
    const box = top.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => setTopHeight(box.offsetHeight))
    watch.observe(box)
    return () => watch.disconnect()
  }, [])

  const { team_id: id, team_name: name } = team.team
  const pickView = (view: ViewId) => {
    if (view === 'custom' && (!t.customRange || t.viewId === 'custom')) return setPickingDates(now => !now)
    setPickingDates(false)
    t.pickView(view)
  }
  const period = t.view === 'period'

  return (
    <div className="mr-root mr-page mr-tm-page mr-tm-desk">
      <header className="mr-tm-top">
        <Link to="/teams" className="mr-link">‹ Back to Teams</Link>
        <h1 className="mr-tm-title">{name}<MyTeamMark teamId={id} /></h1>
        {team.data_date
          ? <DataDateBadge dataDate={team.data_date} />
          : <LiveBadge live={team.live} espnUpdatedAt={t.leagueSummary?.espn_updated_at} align="left" />}
        <div className="mr-tm-actions">
          <span className="mr-tm-share"><TeamShareButton teamId={id} teamName={name} teamCount={t.teamCount} /></span>
          <a className="mr-tm-chip" href={team.espn_url} target="_blank" rel="noopener noreferrer">ESPN</a>
        </div>
      </header>
      <div className="mr-tm-cols">
        <section className="mr-tm-panel mr-tm-roster" aria-label="Roster" style={{ '--rh': `${topHeight}px` } as CSSProperties}>
          <h2 className="sr-only">Players</h2>
          <div className="mr-tm-roster-top" ref={top}>
            <NightStrip
              arrows months={t.months} night={t.night} tonight={t.tonight} first={t.firstNight} last={t.lastNight}
              live={liveMoment(team.live) === 'live'} onPick={t.pickNight}
            />
            <div className="mr-tm-tools">
              <div ref={views} className="relative">
                <Segmented label="What the table shows" className="mr-fit" options={VIEWS} value={t.viewId} onChange={pickView} />
                {pickingDates && (
                  <div className="absolute left-0 top-full z-20">
                    <DateRangePicker
                      seasonStart={t.leagueSummary?.season_start}
                      initialStart={t.customRange?.start ?? ''}
                      initialEnd={t.customRange?.end ?? ''}
                      onApply={range => { t.pickRange(range); setPickingDates(false) }}
                    />
                  </div>
                )}
              </div>
              {t.viewId === 'custom' && t.customRange && (
                <button type="button" className="mr-tm-chip" aria-label="Clear custom range" onClick={t.clearRange}>
                  {formatShort(t.customRange.start)} – {formatShort(t.customRange.end)} <span aria-hidden="true">×</span>
                </button>
              )}
              {period && <WeightedMark />}
              <span className="flex-1" />
              {(t.view === 'ahead' || t.view === 'schedule') && <B2bKey />}
              {t.view === 'schedule' && (
                <>
                  <VolumeKey />
                  <Segmented
                    label="Days in the schedule" className="mr-fit"
                    options={SCHEDULE_LENGTHS.map(days => ({ value: String(days), label: `${days} days` }))}
                    value={String(t.scheduleLength)}
                    onChange={value => t.setScheduleLength(Number(value) as TeamDetailPage['scheduleLength'])}
                  />
                </>
              )}
              {t.sort && <button type="button" className="mr-link" onClick={t.resetSort}>Lineup order</button>}
              {t.viewId === 'night' && t.isTonight && <Chip on={t.noSpoilers} onClick={() => t.setNoSpoilers(!t.noSpoilers)}>No spoilers</Chip>}
              {board.canFilterPlayed && <Chip on={t.onlyPlayed} onClick={() => t.setOnlyPlayed(!t.onlyPlayed)} title="Only players with a stat line">Played only</Chip>}
              {period && (
                <>
                  <Segmented
                    label="Numbers" className="mr-fit"
                    options={[{ value: 'game', label: 'Per game' }, { value: 'total', label: 'Totals' }]}
                    value={t.showAverages ? 'game' : 'total'}
                    onChange={value => t.setShowAverages(value === 'game')}
                  />
                  <Chip on={picking} onClick={() => setPicking(!picking)} title="Choose who counts in the team's numbers">Who counts</Chip>
                </>
              )}
              {board.canColor && <Chip on={t.heatmap} onClick={() => t.setHeatmap(!t.heatmap)} title="Color every number by its Z score">Heatmap</Chip>}
            </div>
          </div>
          <PeriodCoverage t={t} team={team} />
          {board.rows?.some(row => row.player) ? (
            <DeskBoard
              t={t} board={board} rows={board.rows} lit={windows.lit} picking={picking && period}
              onMatchup={windows.openMatchup}
              onZ={(row, from) => {
                const same = windows.z?.key === (row === 'team' ? 'team' : row.key)
                setAnchor(from)
                if (same) windows.closeZ()
                else windows.openZ(row)
              }}
            />
          ) : <BoardGap t={t} board={board} />}
          <NightFoot t={t} lit={windows.lit} onPick={windows.toggleLit} />
        </section>
        <TeamRail t={t} team={team} />
      </div>
      {windows.z && anchor && <ZPopover detail={windows.z} weights={board.weights} anchor={anchor} onClose={windows.closeZ} />}
      {windows.matchup && (
        <Dialog look="sidebar" label={`${windows.matchup.player_name} against ${windows.matchup.opponent}`} onClose={windows.closeMatchup}>
          <div className="flex items-center justify-between gap-3 px-4 pt-4">
            <p className="text-base font-semibold text-ink">{windows.matchup.player_name}</p>
            <Button variant="ghost" size="icon" aria-label="Close matchup" onClick={windows.closeMatchup}><CloseIcon /></Button>
          </div>
          <div className="mr-tm-side p-4"><MatchupExpandPanel matchup={windows.matchup} integerProjectionToggle layout="card" /></div>
        </Dialog>
      )}
    </div>
  )
}

export function VolumeKey() {
  return (
    <p className="mr-tm-volkey" aria-label="NBA games that day: 10 or more is high volume, 5 or fewer is low">
      <span className="mr-tm-nba mr-high">10+<i> NBA</i></span> high
      <span className="mr-tm-nba mr-low">1–5</span> low
    </p>
  )
}
