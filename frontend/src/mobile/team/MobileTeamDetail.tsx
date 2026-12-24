import { useEffect } from 'react'
import DataDateBadge from '../../components/DataDateBadge'
import { TeamScoreboard } from '../../components/team/TeamScoreboard'
import { averagesNote, liveSectionNote, startersNote, tonightGp, tonightPoints } from '../../utils/live'
import { LiveBadgeMobile } from '../../ui/LiveBadgeMobile'
import { PhoneCard, Segmented } from '../../ui'
import MobileRoster from './MobileRoster'
import MobileRosterCoverage from './MobileRosterCoverage'
import type { MobileTeamDetailProps, TeamTab } from './types'
import { ManagerHintsTeamSection } from '../../components/hints/ManagerHintsCard'
import TeamTrades from '../../components/team/TeamTrades'
import { useTeamTrades } from '../../components/team/useTeamTrades'
import './team.css'

const TAB_OPTIONS: { value: TeamTab; label: string }[] = [
  { value: 'roster', label: 'Roster' },
  { value: 'slots', label: 'Slots & coverage' },
  { value: 'trades', label: 'Trades' },
  { value: 'stats', label: 'Team Statistics' },
]

const pct3 = (v: number) => (v * 100).toFixed(2) + '%'

/**
 * Phone Team page: header card, then Roster, Slots & coverage, Trades
 * (only when this team has any), and Team Statistics last.
 * All state lives in TeamDetail; this only lays it out.
 */
export default function MobileTeamDetail(p: MobileTeamDetailProps) {
  const t = p.team
  const { tab, onTab } = p
  const pointsTonight = tonightPoints(t.live, t.tonight)
  const { hasTrades, isLoading, isError } = useTeamTrades(t.team.team_id)
  const showTrades = hasTrades && !isError
  const tabs = showTrades ? TAB_OPTIONS : TAB_OPTIONS.filter(option => option.value !== 'trades')

  useEffect(() => {
    if (!isLoading && !showTrades && tab === 'trades') onTab('roster')
  }, [isLoading, showTrades, tab, onTab])

  return (
    <div className="mr-root mr-page mr-tm-page" data-testid="mobile-team-page">
      <TeamScoreboard
        teamId={t.team.team_id}
        teamName={t.team.team_name}
        rank={t.ranking_stats.rank}
        totalPoints={t.ranking_stats.total_points}
        gp={t.raw_averages.gp}
        teamCount={p.teamCount}
        categories={t.category_ranks}
        espnUrl={t.espn_url}
        share={p.share}
        badge={t.data_date
          ? <DataDateBadge dataDate={t.data_date} />
          : <LiveBadgeMobile live={t.live} espnUpdatedAt={p.espnUpdatedAt} note={averagesNote(t.live, 'averages', true)} />}
        pointsTonight={pointsTonight}
        pointsDown={(t.tonight?.points ?? 0) < 0}
        gpTonight={tonightGp(t.live, t.tonight)}
        playingNote={startersNote(t.live, t.tonight)}
        liveNote={liveSectionNote(t.live, 'stats')}
      />

      <ManagerHintsTeamSection teamId={t.team.team_id} layout="desktop" teamDetail={t} slotPace={p.slotPace} />

      <Segmented label="Team page section" options={tabs} value={showTrades || p.tab !== 'trades' ? p.tab : 'roster'} onChange={p.onTab} />

      {p.tab === 'stats' && (
        <>
          <PhoneCard title="Team statistics">
            <div>
              <div className="mr-kv"><span>Overall rank</span><b>#{t.ranking_stats.rank}</b></div>
              <div className="mr-kv">
                <span>Total points</span>
                <b>
                  {tonightPoints(t.live, t.tonight) && (
                    <span className={`mr-delta ${(t.tonight?.points ?? 0) < 0 ? 'mr-delta-down' : 'mr-delta-up'}`}>{tonightPoints(t.live, t.tonight)} </span>
                  )}
                  {t.ranking_stats.total_points}
                </b>
              </div>
              <div className="mr-kv">
                <span>Field goals</span>
                <b>{t.shot_chart.fgm}/{t.shot_chart.fga} ({pct3(t.shot_chart.fg_percentage)})</b>
              </div>
              <div className="mr-kv">
                <span>Free throws</span>
                <b>{t.shot_chart.ftm}/{t.shot_chart.fta} ({pct3(t.shot_chart.ft_percentage)})</b>
              </div>
              <div className="mr-kv">
                <span>Total Games Played</span>
                <b>
                  {t.raw_averages.gp}
                  {tonightGp(t.live, t.tonight) && <span className="mr-delta mr-delta-up">{tonightGp(t.live, t.tonight)}</span>}
                </b>
              </div>
            </div>
          </PhoneCard>
          <PhoneCard title="Shot chart">
            <div className="mr-tiles mr-c3">
              {[
                ['FGM', t.shot_chart.fgm],
                ['FGA', t.shot_chart.fga],
                ['FG%', pct3(t.shot_chart.fg_percentage)],
                ['FTM', t.shot_chart.ftm],
                ['FTA', t.shot_chart.fta],
                ['FT%', pct3(t.shot_chart.ft_percentage)],
              ].map(([k, v]) => (
                <div key={k} className="mr-tile">
                  <span className="mr-tile-k truncate">{k}</span>
                  <span className="mr-tile-v">{v}</span>
                </div>
              ))}
            </div>
          </PhoneCard>
          <PhoneCard title="Per-game averages">
            <div className="mr-tiles mr-c4">
              {p.perGameCategories.map((k) => (
                <div key={k} className="mr-tile" title={p.categoryNames[k] ?? k}>
                  <span className="mr-tile-k truncate">{k}</span>
                  <span className="mr-tile-v">{(t.raw_averages.stats?.[k] ?? 0).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </PhoneCard>
        </>
      )}

      {p.tab === 'roster' && <MobileRoster {...p} />}

      {p.tab === 'trades' && showTrades && <TeamTrades teamId={t.team.team_id} />}

      {p.tab === 'slots' && (
        <>
          {t.slot_usage && Object.keys(t.slot_usage).length > 0 && (
            <PhoneCard title="Slot usage">
              {liveSectionNote(t.live, 'slots') && <span className="mr-meta">{liveSectionNote(t.live, 'slots')}</span>}
              {p.slotMeta}
              <div className="mr-tm-slots">{p.slotUsageNode}</div>
            </PhoneCard>
          )}
          <MobileRosterCoverage
            players={t.players ?? []}
            horizon={p.horizon}
            onHorizonChange={p.onHorizon}
            selectedDate={p.coverageDate}
            onSelectDate={p.onCoverageDate}
          />
        </>
      )}
    </div>
  )
}
