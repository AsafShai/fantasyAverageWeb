import { useState } from 'react'
import { PLAYER_STAT_ROWS, formatPlayerStat } from '../utils/playerStatRows'
import WaiverClearTag from '../components/WaiverClearTag'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useUrlState } from '../hooks/useUrlState'
import { PLAYER_PROFILE_URL_SCHEMA, PLAYER_TAB_OPTIONS, WEIGHTS_NOTE, timeFrameScope } from './playerProfileTabs'
import type { CustomDateRange, TimePeriod } from '../types/api'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { CoverageNotice } from '../components/DateRangePicker'
import { PlayerSkeleton } from '../components/PageSkeleton'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import PlayerTrendsCard from '../components/PlayerTrendsCard'
import PlayerNextGameCard from '../components/PlayerNextGameCard'
import PlayerGameLog from '../components/PlayerGameLog'
import PlayerFantasyValueCard from '../components/PlayerFantasyValueCard'
import PlayerPastSeasonsCard from '../components/PlayerPastSeasonsCard'
import PlayerLeagueHistoryCard from '../components/leagueHistory/PlayerLeagueHistoryCard'
import { backLabel, usePlayerProfileData } from '../hooks/usePlayerProfileData'
import { usePageTitle } from '../hooks/usePageTitle'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { FoldTitle } from '../components/FoldTitle'
import { NextGameLink } from '../components/NextGameLink'
import InjuryBadge from '../components/InjuryBadge'
import { usePlayerInjuryBadge } from '../hooks/useInjuryBadges'
import { useMobileRedesign } from '../mobile/flag'
import { useMyTeam } from '../context/MyTeamContext'
import { tradeLinkForPlayer } from '../mobile/player/tradePreset'
import PlayerProfileMobile from '../mobile/profile/PlayerProfileMobile'
import { PlayerShareButton } from '../components/share/PlayerShareButton'
import ShootingTab from '../components/shooting/ShootingTab'
import { CategoryWeightsPanel } from '../components/playerRankings/CategoryWeightsPanel'
import { Button, Heading, Card, Loading, Skeleton, Toggle, Table, tabKeys, tabProps, tabPanelProps } from '../ui'

const PlayerProfile = () => {
  // Phones with the redesign on get the mobile layout; desktop is unchanged.
  const mobile = useMobileRedesign()
  return mobile ? <PlayerProfileMobile /> : <PlayerProfileDesktop />
}

const PlayerProfileDesktop = () => {
  const { playerId = '' } = useParams<{ playerId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [{ tab }, setUrl] = useUrlState(PLAYER_PROFILE_URL_SCHEMA)
  const [timePeriod, setTimePeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  const [showAverages, setShowAverages] = useState(true)
  const [statsOpen, toggleStats] = useSectionOpen('stats')
  const { teams, myTeamId } = useMyTeam()

  const handleBack = () => {
    if (from) {
      navigate(from)
      return
    }
    if (window.history.length > 1) {
      navigate(-1)
      return
    }
    navigate('/')
  }

  const {
    bio, bioError, bioLoading,
    statsResponse, statsError, statsLoading, statsFetching,
    allPlayers, allPlayersLoading, fantasyEntry, nbaTeamId, periodPlayersFetching,
    apiCategories, rankCategories, rankSummary, weights, setWeights, weighted, periodLabel,
  } = usePlayerProfileData(playerId, timePeriod, customRange)
  usePageTitle(bio?.display_name ?? 'Player')
  const injury = usePlayerInjuryBadge(bio?.display_name)

  if (!playerId) return <ErrorMessage message="Missing player id" />
  if (bioLoading) return <PlayerSkeleton />
  if (bioError || !bio) return <ErrorMessage message={getErrorMessage(bioError, 'Failed to load player')} />

  const stats = showAverages ? statsResponse?.averages : statsResponse?.totals
  const hasData = Boolean(statsResponse?.has_data && stats)

  return (
    <div className="max-w-5xl mx-auto px-4">
      <div className="mb-4">
        <Button variant="link" onClick={handleBack} className="text-sm">
          {backLabel(from)}
        </Button>
      </div>

      <div className="mb-8 flex flex-col sm:flex-row gap-6 items-start">
        <div className="shrink-0 w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden bg-track border border-line">
          {bio.photo_url ? (
            <img
              src={bio.photo_url}
              alt={bio.display_name}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-3xl text-faint">
              🏀
            </div>
          )}
        </div>

        <div className="min-w-0">
          <Heading as="h1" size="hero" brand className="mb-1">
            {bio.display_name}
            {bio.jersey_number ? (
              <span className="ml-2 text-muted font-semibold text-2xl">
                #{bio.jersey_number}
              </span>
            ) : null}
          </Heading>
          <p className="text-ink-3 text-lg mb-2">
            {nbaTeamId ? (
              <Link to={`/nba-teams?team=${encodeURIComponent(nbaTeamId)}`} className="text-link hover:underline">
                {bio.team} ({bio.team_abbr})
              </Link>
            ) : (
              <>{bio.team} ({bio.team_abbr})</>
            )}
            {' · '}
            {fantasyEntry?.positions?.length ? fantasyEntry.positions.join('/') : bio.position}
          </p>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {injury && <InjuryBadge info={injury} className="px-2 py-0.5 text-xs" />}
            {fantasyEntry && (<>
              {fantasyEntry.status === 'ONTEAM' && fantasyEntry.fantasy_team_name ? (
                <Link
                  to={`/team/${fantasyEntry.team_id}`}
                  className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-chip-blue text-link-strong border border-line-blue-strong hover:border-focus"
                >
                  Rostered by {fantasyEntry.fantasy_team_name}
                </Link>
              ) : (
                <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-sunken-2 text-ink-4 border border-line-strong">
                  {fantasyEntry.status === 'WAIVERS' ? 'Waivers' : 'Free Agent'}
                </span>
              )}
              {fantasyEntry.status === 'WAIVERS' && <WaiverClearTag clearsAt={fantasyEntry.waiver_clears_at} large />}
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  const link = tradeLinkForPlayer(fantasyEntry, teams, myTeamId)
                  navigate(link.path, { state: link.state })
                }}
                className="py-0.5 font-medium inline-flex items-center border border-accent"
              >
                Trade Analyzer
              </Button>
            </>)}
            <PlayerShareButton playerId={playerId} playerName={bio.display_name} />
          </div>
          <div className="mb-3 empty:hidden">
            <NextGameLink proTeam={fantasyEntry?.pro_team ?? bio.team_abbr} />
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-muted">Conference</dt>
              <dd className="text-ink font-medium">{bio.conference}</dd>
            </div>
            <div>
              <dt className="text-muted">Division</dt>
              <dd className="text-ink font-medium">{bio.division}</dd>
            </div>
            <div>
              <dt className="text-muted">Height</dt>
              <dd className="text-ink font-medium">{bio.height ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-muted">Age</dt>
              <dd className="text-ink font-medium">{bio.age ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-muted">Nationality</dt>
              <dd className="text-ink font-medium">{bio.nationality ?? '—'}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div role="tablist" onKeyDown={tabKeys} aria-label="Player page section" className="mb-6 grid grid-cols-4 gap-1 rounded-xl bg-sunken-2 p-1">
        {PLAYER_TAB_OPTIONS.map((option) => {
          const selected = tab === option.value
          return (
            <Toggle
              on={selected}
              look="tabs"
              key={option.value}
              {...tabProps('player', option.value, selected)}
              onClick={() => setUrl({ tab: option.value })}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${selected ? 'shadow-sm' : 'text-muted'}`}
            >
              {option.label}
            </Toggle>
          )
        })}
      </div>

      <div {...tabPanelProps('player', tab)}>
      {(tab === 'stats' || tab === 'shooting') && (
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <span className="text-sm font-medium text-ink-4 shrink-0">
          Time frame <span className="font-normal text-faint">· {timeFrameScope(tab)}</span>
        </span>
        <TimePeriodSelector
          value={timePeriod}
          onChange={setTimePeriod}
          customRange={customRange}
          onCustomRangeChange={setCustomRange}
        />
      </div>
      )}

      {tab === 'stats' && (<>

      {fantasyEntry && (
        <CategoryWeightsPanel
          className="mb-4"
          maxColumns={2}
          categories={rankCategories}
          weights={weights}
          onChange={setWeights}
          note={WEIGHTS_NOTE}
        />
      )}

      {(allPlayersLoading || fantasyEntry) && (
        <PlayerFantasyValueCard
          positions={fantasyEntry?.positions ?? []}
          summary={rankSummary}
          categories={rankCategories}
          loading={allPlayersLoading || periodPlayersFetching}
          periodLabel={periodLabel}
          weights={weighted ? weights : undefined}
        />
      )}

      <Card className="p-6">
        <div className={`flex flex-col sm:flex-row justify-between items-start gap-3 ${statsOpen ? 'mb-4' : ''}`}>
          <Heading size="page">
            <FoldTitle open={statsOpen} onToggle={toggleStats}>
              Stats <span className="text-base font-normal text-muted">· {periodLabel}</span>
            </FoldTitle>
          </Heading>
          {statsOpen && <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start gap-3">
            <div className="flex self-start border border-line-strong rounded overflow-hidden">
              <Toggle
                on={showAverages}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-sm whitespace-nowrap border-r border-line-strong ${showAverages ? 'font-medium' : ''}`}
                onClick={() => setShowAverages(true)}
              >
                Per Game
              </Toggle>
              <Toggle
                on={!showAverages}
                className={`flex-1 sm:flex-none px-3 py-1.5 text-sm whitespace-nowrap ${!showAverages ? 'font-medium' : ''}`}
                onClick={() => setShowAverages(false)}
              >
                Totals
              </Toggle>
            </div>
          </div>}
        </div>

        {statsOpen && (<>

        {timePeriod === 'custom' && customRange && (
          <CoverageNotice
            requestedStart={customRange.start}
            requestedEnd={customRange.end}
            actualStart={statsResponse?.actual_start ?? undefined}
            actualEnd={statsResponse?.actual_end ?? undefined}
          />
        )}

        {statsLoading || statsFetching ? (
          <Loading><Skeleton className="h-[78px] w-full" /></Loading>
        ) : statsError ? (
          <ErrorMessage message={getErrorMessage(statsError, 'Failed to load player stats')} />
        ) : !hasData || !stats ? (
          <div className="py-12 text-center text-faint text-sm">
            No stats available for this time range.
          </div>
        ) : (
          <Table aria-label="Stats" lines>
            <thead>
              <tr>
                {PLAYER_STAT_ROWS.map((row) => (
                  <th
                    scope="col"
                    key={row.key}
                    className="text-center"
                  >
                    {row.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-surface">
              <tr>
                {PLAYER_STAT_ROWS.map((row) => (
                  <td
                    key={row.key}
                    className="py-3 text-center text-ink font-medium whitespace-nowrap"
                  >
                    {formatPlayerStat(stats[row.key], row.isPct)}
                  </td>
                ))}
              </tr>
            </tbody>
          </Table>
        )}
        </>)}
      </Card>

      <PlayerPastSeasonsCard playerId={playerId} />

      <PlayerTrendsCard
        playerId={Number(playerId)}
        categories={apiCategories}
        reverseCategories={allPlayers?.reverse_categories}
        timePeriod={timePeriod}
        customRange={customRange}
      />
      </>)}

      {tab === 'games' && (<>
      <PlayerNextGameCard playerId={playerId} />

      {/* the whole season game by game: the longest section, and not tied to the time frame */}
      <PlayerGameLog playerId={playerId} playerName={bio.display_name} />
      </>)}

      {tab === 'history' && (
      <PlayerLeagueHistoryCard playerId={playerId} />
      )}

      {tab === 'shooting' && <ShootingTab playerId={playerId} timePeriod={timePeriod} customRange={customRange} />}
      </div>
    </div>
  )
}

export default PlayerProfile
