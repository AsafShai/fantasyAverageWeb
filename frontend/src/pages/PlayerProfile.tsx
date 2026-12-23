import { useState } from 'react'
import WaiverClearTag from '../components/WaiverClearTag'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useUrlState } from '../hooks/useUrlState'
import { PLAYER_PROFILE_URL_SCHEMA, PLAYER_TAB_OPTIONS, WEIGHTS_NOTE, timeFrameScope } from './playerProfileTabs'
import type { CustomDateRange, PlayerStatKey, TimePeriod } from '../types/api'
import TimePeriodSelector from '../components/TimePeriodSelector'
import { CoverageNotice } from '../components/DateRangePicker'
import LoadingSpinner from '../components/LoadingSpinner'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import PlayerTrendsCard from '../components/PlayerTrendsCard'
import PlayerNextGameCard from '../components/PlayerNextGameCard'
import PlayerGameLog from '../components/PlayerGameLog'
import PlayerFantasyValueCard from '../components/PlayerFantasyValueCard'
import PlayerPastSeasonsCard from '../components/PlayerPastSeasonsCard'
import PlayerLeagueHistoryCard from '../components/leagueHistory/PlayerLeagueHistoryCard'
import { backLabel, usePlayerProfileData } from '../hooks/usePlayerProfileData'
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


const STAT_ROWS: { key: PlayerStatKey; label: string; isPct?: boolean }[] = [
  { key: 'minutes', label: 'MIN' },
  { key: 'fgm', label: 'FGM' },
  { key: 'fga', label: 'FGA' },
  { key: 'fg_percentage', label: 'FG%', isPct: true },
  { key: 'ftm', label: 'FTM' },
  { key: 'fta', label: 'FTA' },
  { key: 'ft_percentage', label: 'FT%', isPct: true },
  { key: 'three_pm', label: '3PM' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'pts', label: 'PTS' },
  { key: 'gp', label: 'GP' },
]

function formatStat(value: number, isPct?: boolean): string {
  if (isPct) return `${(value * 100).toFixed(1)}%`
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(1)
}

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
  const injury = usePlayerInjuryBadge(bio?.display_name)

  if (!playerId) return <ErrorMessage message="Missing player id" />
  if (bioLoading) return <LoadingSpinner />
  if (bioError || !bio) return <ErrorMessage message={getErrorMessage(bioError, 'Failed to load player')} />

  const stats = showAverages ? statsResponse?.averages : statsResponse?.totals
  const hasData = Boolean(statsResponse?.has_data && stats)

  return (
    <div className="max-w-5xl mx-auto px-4">
      <div className="mb-4">
        <button
          type="button"
          onClick={handleBack}
          className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
        >
          {backLabel(from)}
        </button>
      </div>

      <div className="mb-8 flex flex-col sm:flex-row gap-6 items-start">
        <div className="shrink-0 w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden bg-gray-200 dark:bg-gray-700 border border-gray-200 dark:border-gray-600">
          {bio.photo_url ? (
            <img
              src={bio.photo_url}
              alt={bio.display_name}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-3xl text-gray-400">
              🏀
            </div>
          )}
        </div>

        <div className="min-w-0">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-1">
            {bio.display_name}
            {bio.jersey_number ? (
              <span className="ml-2 text-gray-500 dark:text-gray-400 font-semibold text-2xl">
                #{bio.jersey_number}
              </span>
            ) : null}
          </h1>
          <p className="text-gray-700 dark:text-gray-300 text-lg mb-2">
            {nbaTeamId ? (
              <Link to={`/nba-teams?team=${encodeURIComponent(nbaTeamId)}`} className="text-blue-600 dark:text-blue-400 hover:underline">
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
                  className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 hover:bg-blue-200 dark:hover:bg-blue-900/60"
                >
                  Rostered by {fantasyEntry.fantasy_team_name}
                </Link>
              ) : (
                <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-300 dark:border-gray-600">
                  {fantasyEntry.status === 'WAIVERS' ? 'Waivers' : 'Free Agent'}
                </span>
              )}
              {fantasyEntry.status === 'WAIVERS' && <WaiverClearTag clearsAt={fantasyEntry.waiver_clears_at} large />}
              <button
                type="button"
                onClick={() => {
                  const link = tradeLinkForPlayer(fantasyEntry, teams, myTeamId)
                  navigate(link.path, { state: link.state })
                }}
                className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded bg-blue-600 text-white border border-blue-600 hover:bg-blue-700"
              >
                Trade Analyzer
              </button>
            </>)}
            <PlayerShareButton playerId={playerId} playerName={bio.display_name} />
          </div>
          <div className="mb-3 empty:hidden">
            <NextGameLink proTeam={fantasyEntry?.pro_team ?? bio.team_abbr} />
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Conference</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-medium">{bio.conference}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Division</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-medium">{bio.division}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Height</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-medium">{bio.height ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Age</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-medium">{bio.age ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Nationality</dt>
              <dd className="text-gray-900 dark:text-gray-100 font-medium">{bio.nationality ?? '—'}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div role="tablist" aria-label="Player page section" className="mb-6 grid grid-cols-4 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800">
        {PLAYER_TAB_OPTIONS.map((option) => {
          const selected = tab === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setUrl({ tab: option.value })}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                selected
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100'
              }`}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      {(tab === 'stats' || tab === 'shooting') && (
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <span className="text-sm font-medium text-gray-600 dark:text-gray-300 shrink-0">
          Time frame <span className="font-normal text-gray-400 dark:text-gray-500">· {timeFrameScope(tab)}</span>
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

      <div className="bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700 p-6">
        <div className={`flex flex-col sm:flex-row justify-between items-start gap-3 ${statsOpen ? 'mb-4' : ''}`}>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            <FoldTitle open={statsOpen} onToggle={toggleStats}>
              Stats <span className="text-base font-normal text-gray-500 dark:text-gray-400">· {periodLabel}</span>
            </FoldTitle>
          </h2>
          {statsOpen && <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start gap-3">
            <div className="flex self-start border border-gray-300 dark:border-gray-600 rounded overflow-hidden">
              <button
                type="button"
                className={`flex-1 sm:flex-none px-3 py-1.5 text-sm whitespace-nowrap transition-all duration-200 border-r border-gray-300 dark:border-gray-600 ${
                  showAverages
                    ? 'bg-blue-600 text-white font-medium'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
                onClick={() => setShowAverages(true)}
              >
                Per Game
              </button>
              <button
                type="button"
                className={`flex-1 sm:flex-none px-3 py-1.5 text-sm whitespace-nowrap transition-all duration-200 ${
                  !showAverages
                    ? 'bg-blue-600 text-white font-medium'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'
                }`}
                onClick={() => setShowAverages(false)}
              >
                Totals
              </button>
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
          <div className="py-10">
            <LoadingSpinner />
          </div>
        ) : statsError ? (
          <ErrorMessage message={getErrorMessage(statsError, 'Failed to load player stats')} />
        ) : !hasData || !stats ? (
          <div className="py-12 text-center text-gray-400 text-sm">
            No stats available for this time range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  {STAT_ROWS.map((row) => (
                    <th
                      key={row.key}
                      className="px-3 py-2 text-center text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                    >
                      {row.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-900">
                <tr>
                  {STAT_ROWS.map((row) => (
                    <td
                      key={row.key}
                      className="px-3 py-3 text-center text-gray-900 dark:text-gray-100 font-medium whitespace-nowrap"
                    >
                      {formatStat(stats[row.key], row.isPct)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
        </>)}
      </div>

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
  )
}

export default PlayerProfile
