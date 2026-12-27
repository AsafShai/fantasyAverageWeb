import { TeamSkeleton } from '../components/PageSkeleton'
import { PhoneTeamSkeleton } from '../mobile/PhoneSkeletons'
import { usePageTitle } from '../hooks/usePageTitle'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { CoverageNotice } from '../components/DateRangePicker'
import DataDateBadge from '../components/DataDateBadge'
import LiveBadge from '../components/live/LiveBadge'
import SlotUsageTable from '../components/SlotUsageTable'
import PlayerNameLink from '../components/PlayerNameLink'
import { PlayerHeadshot } from '../components/PlayerHeadshot'
import RosterCoverage from '../components/RosterCoverage'
import { wrapFriendlyName } from '../utils/wrapName'
import { TeamShareButton } from '../components/share/TeamShareButton'
import { StatsScheduleToggle, ScheduleHorizonToggle, WeekOpponent } from '../components/PlayerWeekColumns'
import { RosterDayContent } from '../components/RosterDayView'
import { RosterDayOnlyPlayedToggle, RosterDayStepper } from '../components/rosterDay/RosterDayControls'
import { SlotPill } from '../components/rosterDay/rosterDayCells'
import NoSpoilersSwitch from '../components/boxScores/NoSpoilersSwitch'
import { rosterDayNote } from '../utils/rosterDay'
import { isBackToBackGameDay, weekGameCount, weekOpponent } from '../utils/slateWindow'
import BackToBackMark from '../components/BackToBackMark'
import { useMobileRedesign } from '../mobile/flag'
import MobileTeamDetail from '../mobile/team/MobileTeamDetail'
import { ManagerHintsTeamSection } from '../components/hints/ManagerHintsCard'
import { TeamScoreboard } from '../components/team/TeamScoreboard'
import TeamTrades from '../components/team/TeamTrades'
import HeatmapStatsSwitch from '../components/team/HeatmapStatsSwitch'
import '../mobile/team/team.css'

import { CATEGORY_DISPLAY_NAMES, useTeamDetailPage } from '../hooks/useTeamDetailPage'
import { TeamRosterTable } from '../components/team/TeamRosterTable'
import { WeightedMark } from '../components/WeightedMark'

const TeamDetail = () => {
  const mobileRedesign = useMobileRedesign()
  const t = useTeamDetailPage(mobileRedesign)
  usePageTitle(t.team_detail?.team.team_name ?? 'Team')
  if (t.isLoading) return mobileRedesign ? <PhoneTeamSkeleton /> : <TeamSkeleton />
  if (t.error) return <ErrorMessage message={getErrorMessage(t.error, 'Failed to load team details')} />
  const team = t.team_detail
  if (!team) return <ErrorMessage message="Team not found" />

  if (mobileRedesign) {
    return (
      <MobileTeamDetail
        team={team}
        teamCount={t.teamCount}
        espnUpdatedAt={t.leagueSummary?.espn_updated_at}
        share={<TeamShareButton teamId={team.team.team_id} teamName={team.team.team_name} teamCount={t.teamCount} sheet />}
        perGameCategories={t.perGameCategories}
        categoryNames={CATEGORY_DISPLAY_NAMES}
        tab={t.mobileTab}
        onTab={t.setMobileTab}
        mode={t.tableMode}
        onMode={t.setTableMode}
        rosterDay={t.rosterDay}
        rosterDayFetching={t.rosterDayFetching}
        rosterDayError={t.rosterDayError}
        rosterDayDate={t.rosterDate || t.rosterDay?.date || t.today}
        rosterDayLast={t.rosterDay?.last_date ?? t.today}
        onRosterDate={t.changeRosterDate}
        rosterDayOnlyPlayed={t.rosterDayOnlyPlayed}
        onRosterDayOnlyPlayed={t.setRosterDayOnlyPlayed}
        noSpoilers={t.noSpoilers}
        onNoSpoilers={t.setNoSpoilers}
        matchups={t.matchupMap}
        matchupsPending={t.matchupsPending}
        timePeriod={t.timePeriod}
        onTimePeriod={t.setTimePeriod}
        customRange={t.customRange}
        onCustomRange={t.setCustomRange}
        seasonStart={t.leagueSummary?.season_start}
        periodLabel={t.periodLabel}
        showAverages={t.showAverages}
        onShowAverages={t.setShowAverages}
        statHeatmap={t.statHeatmap}
        onStatHeatmap={t.setStatHeatmap}
        rosterStatMeta={t.rosterStatMeta}
        isDarkTheme={t.isDarkTheme}
        dailyZSource={t.dailyZSource}
        dailySeasonPlayers={t.dailySeasonPlayers}
        formatUsg={t.formatUsg}
        sortBy={t.sortBy}
        sortOrder={t.sortOrder}
        onSort={t.handleSort}
        showSortReset={t.showStatsSortReset}
        onResetSort={t.resetStatsSort}
        players={t.sortedPlayers}
        statColumns={t.statColumns}
        formatStat={t.formatStat}
        isIncluded={t.isPlayerIncluded}
        onToggleIncluded={t.togglePlayerInclusion}
        allIncluded={t.allIncluded}
        onToggleAll={t.toggleAllPlayers}
        includedCount={t.playersForAverage.length}
        teamAverage={t.teamAverage as unknown as Record<string, number>}
        weekDays={t.weekDays}
        horizon={t.scheduleHorizon}
        onHorizon={t.setScheduleHorizon}
        focusDate={t.scheduleSpotlightDate}
        onFocusDate={t.setScheduleFocusDate}
        opponentOn={(proTeam, date) => weekOpponent(t.opponents, proTeam, date)}
        isBackToBackOn={(proTeam, date) => isBackToBackGameDay(t.opponents, proTeam, date)}
        gamesIn={proTeam => weekGameCount(t.opponents, proTeam, t.weekDays)}
        whoPlays={t.scheduleSpotlightRows}
        whoPlaysHeading={t.scheduleSummaryHeading}
        slotPace={t.slotPace}
        slotMeta={t.slotUsageSubtitle && <span className="mr-meta">{t.slotUsageSubtitle}</span>}
        slotUsageNode={
          <SlotUsageTable
            embedded
            slotUsage={team.slot_usage}
            avgPace={t.leagueSummary?.nba_avg_pace}
            gameDaysLeft={t.leagueSummary?.nba_game_days_left}
            gameDaysElapsed={t.leagueSummary?.nba_game_days_elapsed}
            tonightNote={t.slotTonight}
          />
        }
        coverageDate={t.coverageDate}
        onCoverageDate={t.pickCoverageDate}
      />
    )
  }
  const pct = (value: number) => `${(value * 100).toFixed(2)}%`
  return (
    <div className="mr-root mr-page mr-tm-page mr-tm-desk">
      <TeamScoreboard
        teamId={team.team.team_id}
        teamName={team.team.team_name}
        rank={team.ranking_stats.rank}
        totalPoints={team.ranking_stats.total_points}
        gp={team.raw_averages.gp}
        teamCount={t.teamCount}
        categories={team.category_ranks}
        espnUrl={team.espn_url}
        share={<TeamShareButton teamId={team.team.team_id} teamName={team.team.team_name} teamCount={t.teamCount} />}
        badge={team.data_date
          ? <DataDateBadge dataDate={team.data_date} />
          : <LiveBadge live={team.live} espnUpdatedAt={t.leagueSummary?.espn_updated_at} align="left" />}
        pointsTonight={t.pointsTonight}
        pointsDown={(team.tonight?.points ?? 0) < 0}
        gpTonight={t.gpTonight}
        playingNote={t.playingNote}
        liveNote={t.statsLive}
      />
      <ManagerHintsTeamSection
        teamId={t.teamIdNumber}
        layout="desktop"
        teamDetail={team}
        slotPace={t.slotPace}
      />
      <div className="mr-tm-context">
        <section className="mr-tm-panel mr-tm-shoot" aria-label="Team statistics">
          <h2>Shooting and averages</h2>
          <div className="mr-tm-shoot-body">
            <p className="mr-tm-subhead">Shot chart</p>
            <dl className="mr-tm-kvs" style={{ flexGrow: 8 }}>
              <div><dt>Field goals</dt><dd>{team.shot_chart.fgm}/{team.shot_chart.fga} ({pct(team.shot_chart.fg_percentage)})</dd></div>
              <div><dt>Free throws</dt><dd>{team.shot_chart.ftm}/{team.shot_chart.fta} ({pct(team.shot_chart.ft_percentage)})</dd></div>
              <div><dt>FGM</dt><dd>{team.shot_chart.fgm}</dd></div>
              <div><dt>FGA</dt><dd>{team.shot_chart.fga}</dd></div>
              <div><dt>FG%</dt><dd>{pct(team.shot_chart.fg_percentage)}</dd></div>
              <div><dt>FTM</dt><dd>{team.shot_chart.ftm}</dd></div>
              <div><dt>FTA</dt><dd>{team.shot_chart.fta}</dd></div>
              <div><dt>FT%</dt><dd>{pct(team.shot_chart.ft_percentage)}</dd></div>
            </dl>
            <p className="mr-tm-subhead">Per game</p>
            <dl className="mr-tm-kvs" style={{ flexGrow: Math.max(t.perGameCategories.length, 1) }}>
              {t.perGameCategories.map(key => (
                <div key={key}><dt>{CATEGORY_DISPLAY_NAMES[key] ?? key}</dt><dd>{(team.raw_averages.stats?.[key] ?? 0).toFixed(2)}</dd></div>
              ))}
            </dl>
          </div>
        </section>
        {team.slot_usage && Object.keys(team.slot_usage).length > 0 && (
          <section className="mr-tm-panel" id="slot-usage" aria-label="Slot usage">
            <h2>Slot usage</h2>
            {t.slotUsageSubtitle && <p className="mr-meta">{t.slotUsageSubtitle}</p>}
            <SlotUsageTable
              embedded
              slotUsage={team.slot_usage}
              avgPace={t.leagueSummary?.nba_avg_pace}
              gameDaysLeft={t.leagueSummary?.nba_game_days_left}
              gameDaysElapsed={t.leagueSummary?.nba_game_days_elapsed}
              tonightNote={t.slotTonight}
            />
          </section>
        )}
        <section className="mr-tm-panel" aria-label="Roster coverage">
          <RosterCoverage
            embedded
            players={team.players ?? []}
            teamId={t.teamIdNumber}
            horizon={t.scheduleHorizon}
            onHorizonChange={t.setScheduleHorizon}
            externalSelectedDate={t.showSchedule ? t.scheduleSpotlightDate : null}
            onSelectDate={t.pickCoverageDate}
          />
        </section>
        <TeamTrades teamId={t.teamIdNumber} />
      </div>

      <section className="mr-tm-panel mr-tm-roster" aria-label="Roster">
      <div>
        <div className="mr-tm-roster-bar">
          <div>
            <div className="flex items-center gap-2">
              <h2>Roster</h2>
              {t.showStats && <WeightedMark />}
            </div>
            <p className="mr-meta">{t.rosterSubtitle}</p>
          </div>
          {!team.players && (
            <p className="mr-meta">Player data unavailable</p>
          )}
          <StatsScheduleToggle mode={t.tableMode} onChange={t.setTableMode} includeDaily variant="segmented" />
        </div>
        <div className="mr-tm-roster-tools">
          {t.showDaily ? (
            <>
              {t.rosterIsToday && <NoSpoilersSwitch on={t.noSpoilers} onChange={t.setNoSpoilers} />}
              {t.rosterPlayedFilter && (
                <RosterDayOnlyPlayedToggle checked={t.rosterDayOnlyPlayed} onChange={t.setRosterDayOnlyPlayed} />
              )}
              {!t.rosterIsToday && <HeatmapStatsSwitch on={t.statHeatmap} onChange={t.setStatHeatmap} />}
              <RosterDayStepper
                date={t.rosterDate || t.rosterDay?.date || t.today}
                firstDate={t.rosterDay?.first_date}
                lastDate={t.rosterDay?.last_date ?? t.today}
                note={t.rosterDay && !t.rosterDayFetching ? rosterDayNote(t.rosterDay, undefined, t.noSpoilers) : t.rosterDayFetching ? 'Loading this day…' : undefined}
                onChange={t.changeRosterDate}
              />
            </>
          ) : t.showStats ? (
            <>
              <div className="mr-seg mr-sm mr-fit" role="group" aria-label="Stat basis">
                <button type="button" className="mr-seg-btn" aria-pressed={t.showAverages} onClick={() => t.setShowAverages(true)}>Per Game</button>
                <button type="button" className="mr-seg-btn" aria-pressed={!t.showAverages} onClick={() => t.setShowAverages(false)}>Totals</button>
              </div>
              <HeatmapStatsSwitch on={t.statHeatmap} onChange={t.setStatHeatmap} />
              <TimePeriodSelector
                value={t.timePeriod}
                onChange={t.setTimePeriod}
                customRange={t.customRange}
                onCustomRangeChange={t.setCustomRange}
              />
              {t.showStatsSortReset && (
                <button type="button" className="mr-link" onClick={t.resetStatsSort}>Reset sort</button>
              )}
            </>
          ) : (
            <ScheduleHorizonToggle value={t.scheduleHorizon} onChange={t.setScheduleHorizon} variant="segmented" />
          )}
        </div>
        {t.showSchedule && t.weekDays.length > 0 && (
          <div className="mr-tm-roster-body">
            <div className="mr-tm-days">
              {t.weekDays.map(day => {
                const focused = day.date === t.scheduleSpotlightDate
                return (
                  <button
                    key={day.date}
                    type="button"
                    aria-pressed={focused}
                    onClick={() => t.setScheduleFocusDate(day.date)}
                    className="mr-tm-daychip"
                  >
                    <b>{day.weekday}</b>
                    <span>{day.label}</span>
                  </button>
                )
              })}
            </div>
            <div className="mr-tm-who-card">
              <p className="mr-tm-subhead">
                Who plays{t.scheduleSummaryHeading ? ` · ${t.scheduleSummaryHeading}` : ''}?
              </p>
              {t.scheduleSpotlightRows.length === 0 ? (
                <p className="mr-meta">No games for your roster this day.</p>
              ) : (
                <ul className="mr-tm-who">
                  {t.scheduleSpotlightRows.map(p => {
                    const opp = weekOpponent(t.opponents, p.pro_team, t.scheduleSpotlightDate!)
                    const b2b = isBackToBackGameDay(t.opponents, p.pro_team, t.scheduleSpotlightDate!)
                    return (
                      <li key={p.player_id}>
                        <SlotPill slot={p.lineup_slot} />
                        <PlayerHeadshot playerId={p.player_id} />
                        <PlayerNameLink name={wrapFriendlyName(p.player_name)} playerId={p.player_id} />
                        {b2b ? <BackToBackMark /> : null}
                        <span className="mr-meta">
                          {p.pro_team}
                          {opp && (
                            <span>
                              {' '}
                              <WeekOpponent opponent={opp} />
                            </span>
                          )}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
        {t.showStats && t.timePeriod === 'custom' && t.customRange && (
          <CoverageNotice
            requestedStart={t.customRange.start}
            requestedEnd={t.customRange.end}
            actualStart={team.actual_start}
            actualEnd={team.actual_end}
          />
        )}
        {t.showDaily ? (
          t.rosterDayError && !t.rosterDayFetching ? (
            <ErrorMessage message={getErrorMessage(t.rosterDayError, 'Failed to load the roster for this day')} />
          ) : (
            <RosterDayContent
              day={t.rosterDay}
              loading={t.rosterDayFetching && !t.rosterDay}
              matchups={t.matchupMap}
              onlyPlayed={t.rosterPlayedFilter && t.rosterDayOnlyPlayed}
              noSpoilers={t.noSpoilers}
              zSource={t.dailyZSource}
              seasonPlayers={t.dailySeasonPlayers}
              statHeatmap={t.statHeatmap}
              isDarkTheme={t.isDarkTheme}
            />
          )
        ) : !team.players ? (
          <div className="py-12 text-center text-faint text-sm">
            Roster data is currently unavailable. Team stats above are from the last known snapshot.
          </div>
        ) : (
          <TeamRosterTable t={t} />
        )}
      </div>
      </section>
    </div>
  )
}

export default TeamDetail
