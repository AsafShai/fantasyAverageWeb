import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import DataDateBadge from '../../components/DataDateBadge'
import { MatchupExpandPanel } from '../../components/MatchupDisplay'
import { MyTeamMark } from '../../components/MyTeamMark'
import { BoardGap, NightFoot, PeriodCoverage } from '../../components/team/BoardStates'
import { NightStrip } from '../../components/team/NightStrip'
import { ShootingPart, SlotUsagePart, TeamSummary, TonightPoints } from '../../components/team/TeamRail'
import TeamTrades from '../../components/team/TeamTrades'
import { useBoardWindows } from '../../components/team/useBoardWindows'
import { useTeamTrades } from '../../components/team/useTeamTrades'
import { ZSheet } from '../../components/team/ZPanel'
import { TeamShareButton } from '../../components/share/TeamShareButton'
import { WeightedMark } from '../../components/WeightedMark'
import { useTeamBoard } from '../../hooks/useTeamBoard'
import { SCHEDULE_LENGTHS, type TeamDetailPage, type ViewId } from '../../hooks/useTeamDetailPage'
import type { TeamDetail } from '../../types/api'
import { formatShort } from '../../utils/dateRange'
import { averagesNote, liveMoment } from '../../utils/live'
import { analyzeSlotUsage, hasSlotUsage } from '../../utils/slotUsageAnalysis'
import { versus } from '../../utils/teamNights'
import { BottomSheet, PhoneCard, Segmented, tabKeys, tabPanelProps, tabProps, useSheetHistory } from '../../ui'
import { LiveBadgeMobile } from '../../ui/LiveBadgeMobile'
import { BoardOptions, ColorsKey, CustomDates } from './BoardSheets'
import { PhoneBoard, PhoneBoardHead } from './PhoneBoard'
import type { TeamTab } from './types'
import { useSlide } from './useSlide'
import './team.css'

const TABS: Record<TeamTab, string> = { roster: 'Roster', slots: 'Slot usage', trades: 'Trades', stats: 'Team Statistics' }

const VIEWS: { value: ViewId; label: string }[] = [
  { value: 'night', label: 'Night' },
  { value: 'schedule', label: 'Schedule' },
  { value: 'last_7', label: '7d' },
  { value: 'last_15', label: '15d' },
  { value: 'last_30', label: '30d' },
  { value: 'season', label: 'Season' },
  { value: 'custom', label: 'Custom' },
]

/** The Team page on a phone: the players first, the team's own numbers in tabs beside them. */
export default function MobileTeamDetail({ t, team }: { t: TeamDetailPage; team: TeamDetail }) {
  const { team_id: id, team_name: name } = team.team
  const tabsId = useId()
  const { hasTrades, isLoading, isError } = useTeamTrades(id)
  const trades = hasTrades && !isError
  const { tab, setTab } = t
  const shown = (tab === 'trades' && !trades) || (tab === 'slots' && !hasSlotUsage(team.slot_usage)) ? 'roster' : tab
  const tabs = (Object.keys(TABS) as TeamTab[]).filter(key => (key !== 'trades' || trades) && (key !== 'slots' || hasSlotUsage(team.slot_usage)))
  const unbalanced = hasSlotUsage(team.slot_usage) && analyzeSlotUsage(team.slot_usage, t.slotPace ?? { avgPace: null, gameDaysLeft: null }).balance !== null

  // A link to Trades of a team that has none lands on the players.
  useEffect(() => {
    if (!isLoading && !trades && tab === 'trades') setTab('roster')
  }, [isLoading, trades, tab, setTab])

  return (
    <div className="mr-root mr-page mr-tm-page mr-tm-phone" data-testid="mobile-team-page">
      <header className="mr-tm-ptop">
        <div className="mr-tm-ptop-line">
          <Link to="/teams" className="mr-tm-pback" aria-label="Back to Teams">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </Link>
          <h1>{name}</h1>
          <span className="mr-tm-share"><TeamShareButton teamId={id} teamName={name} teamCount={t.teamCount} sheet /></span>
        </div>
        <div className="mr-tm-ptop-line mr-tm-figs">
          <button type="button" onClick={() => setTab('stats')} title="Open team statistics">
            <b>#{team.ranking_stats.rank ?? '—'}</b>
            <TonightPoints team={team} />
            <span><b>{team.ranking_stats.total_points}</b> pts</span>
          </button>
          <MyTeamMark teamId={id} />
          <span className="mr-tm-figs-end">
            {team.data_date
              ? <DataDateBadge dataDate={team.data_date} />
              : <LiveBadgeMobile live={team.live} espnUpdatedAt={t.leagueSummary?.espn_updated_at} note={averagesNote(team.live, 'averages', true)} />}
          </span>
        </div>
        <div role="tablist" aria-label="Team page section" className="mr-tm-tabs mr-noscroll" onKeyDown={tabKeys}>
          {tabs.map(key => (
            <button key={key} type="button" className="mr-tm-tab" {...tabProps(tabsId, key, key === shown)} onClick={() => setTab(key)}>
              {TABS[key]}
              {key === 'slots' && unbalanced && <><i className="mr-tm-dot" aria-hidden="true" /><span className="sr-only"> (needs a rebalance)</span></>}
            </button>
          ))}
        </div>
      </header>
      <div {...tabPanelProps(tabsId, shown)} className={shown === 'roster' ? undefined : 'mr-tm-ppanel'}>
        {shown === 'roster' && <PhoneRoster t={t} team={team} />}
        {shown === 'slots' && <PhoneCard title="Slot usage"><SlotUsagePart t={t} team={team} /></PhoneCard>}
        {shown === 'trades' && <PhoneCard title="Trades"><TeamTrades teamId={id} /></PhoneCard>}
        {shown === 'stats' && (
          <>
            <PhoneCard title="Team statistics"><TeamSummary t={t} team={team} /></PhoneCard>
            <PhoneCard title="Shooting and averages"><ShootingPart t={t} team={team} /></PhoneCard>
          </>
        )}
      </div>
    </div>
  )
}

function PhoneRoster({ t, team }: { t: TeamDetailPage; team: TeamDetail }) {
  const board = useTeamBoard(t)
  const windows = useBoardWindows(t, team, board)
  const zSheet = useSheetHistory('team-z')
  const matchupSheet = useSheetHistory('team-matchup')
  const options = useSheetHistory('team-options')
  const colors = useSheetHistory('team-colors')
  const dates = useSheetHistory('team-dates')
  const [picking, setPicking] = useState(false)
  const period = t.view === 'period'
  const hasRows = !!board.rows?.some(row => row.player)
  const { head, body, at, onHeadScroll, onBodyScroll, onMore } = useSlide(`${t.view}|${t.scheduleLength}|${hasRows}`)
  const openZ: Parameters<typeof PhoneBoardHead>[0]['onZ'] = row => {
    windows.openZ(row)
    zSheet.show()
  }
  const range = t.viewId === 'custom' ? t.customRange : null

  return (
    <section className="mr-tm-proster" aria-label="Roster">
      <h2 className="sr-only">Players</h2>
      <div className="mr-tm-psticky">
        <NightStrip
          months={t.months} night={t.night} tonight={t.tonight} first={t.firstNight} last={t.lastNight}
          live={liveMoment(team.live) === 'live'} onPick={t.pickNight}
        />
        <div className="mr-tm-pviews">
          <Segmented
            label="What the table shows" options={VIEWS} value={t.viewId}
            onChange={view => (view === 'custom' && (!t.customRange || t.viewId === 'custom') ? dates.show() : t.pickView(view))}
          />
          <button type="button" className="mr-tm-optbtn" aria-label="View options" aria-haspopup="dialog" onClick={options.show}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></svg>
          </button>
        </div>
        {(range || t.view === 'schedule' || (period && (board.weighted || picking))) && (
          <div className="mr-tm-pcap">
            {range && <><b>{formatShort(range.start)} – {formatShort(range.end)}</b><button type="button" className="mr-link" aria-label="Clear custom range" onClick={t.clearRange}>Clear ×</button></>}
            {period && <WeightedMark />}
            {period && picking && <button type="button" className="mr-link" onClick={() => setPicking(false)}>Done choosing</button>}
            {t.view === 'schedule' && (
              <>
                <Segmented
                  label="Days in the schedule" size="sm" className="mr-fit"
                  options={SCHEDULE_LENGTHS.map(days => ({ value: String(days), label: `${days} days` }))}
                  value={String(t.scheduleLength)}
                  onChange={value => t.setScheduleLength(Number(value) as TeamDetailPage['scheduleLength'])}
                />
                <button type="button" className="mr-link" aria-pressed={t.sort?.key === 'games'} onClick={() => t.onSort('games')}>
                  Most games{t.sort?.key === 'games' && <span aria-hidden="true">{t.sort.dir === 'desc' ? ' ▼' : ' ▲'}</span>}
                </button>
              </>
            )}
          </div>
        )}
        {hasRows && <PhoneBoardHead t={t} board={board} box={head} onScroll={onHeadScroll} at={at} onMore={onMore} onZ={openZ} />}
      </div>
      <PeriodCoverage t={t} team={team} />
      {t.sort && hasRows && <button type="button" className="mr-link mr-tm-unsort" onClick={t.resetSort}>Back to lineup order</button>}
      {hasRows && board.rows ? (
        <PhoneBoard
          t={t} board={board} rows={board.rows} box={body} onScroll={onBodyScroll} lit={windows.lit} picking={picking && period} onZ={openZ}
          onMatchup={matchup => { windows.openMatchup(matchup); matchupSheet.show() }}
        />
      ) : <BoardGap t={t} board={board} />}
      <NightFoot t={t} lit={windows.lit} onPick={windows.toggleLit} />
      <div className="mr-tm-pend">
        <button type="button" className="mr-link" aria-haspopup="dialog" onClick={colors.show}>Colors and statuses</button>
        <a className="mr-link" href={team.espn_url} target="_blank" rel="noopener noreferrer">Open on ESPN ↗</a>
      </div>

      <ZSheet open={zSheet.open} detail={windows.z} weights={board.weights} onClose={zSheet.hide} />
      <BottomSheet
        open={matchupSheet.open && !!windows.matchup} onClose={matchupSheet.hide}
        title={windows.matchup ? `${windows.matchup.player_name} · ${versus({ opponent: windows.matchup.opponent, home: windows.matchup.is_home })}` : 'Matchup'}
      >
        {windows.matchup && <MatchupExpandPanel matchup={windows.matchup} integerProjectionToggle layout="card" minutesStepper />}
      </BottomSheet>
      <BoardOptions t={t} board={board} open={options.open} onClose={options.hide} picking={picking} onPicking={setPicking} />
      <CustomDates t={t} open={dates.open} onClose={dates.hide} />
      <ColorsKey open={colors.open} onClose={colors.hide} />
    </section>
  )
}
