import { useState } from 'react'
import { useGetLeagueShotsQuery } from '../store/api/fantasyApi'
import { Link } from 'react-router'
import LoadingSpinner from './LoadingSpinner'
import ErrorMessage from './ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import DataDateBadge from './DataDateBadge'
import type { TeamShotStats } from '../types/api'
import { MyTeamMark } from './MyTeamMark'
import { myTeamRowClass } from '../myTeam/display'
import { useMyTeam } from '../context/MyTeamContext'
import { useMobileRedesign } from '../mobile/flag'
import { ShootingStatsMobile } from '../mobile/pages/analytics/ShootingStatsMobile'
import { Card, Heading, Table, ARROWS, SortHeader } from '../ui'
import { BANNER } from '../ui/tones'

const ShootingStatsSection = () => {
  const { isMyTeam } = useMyTeam()
  const mobile = useMobileRedesign()
  const [sortBy, setSortBy] = useState<string>('fg_percentage')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')

  const { data, error, isLoading } = useGetLeagueShotsQuery()

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(column)
      setSortOrder('desc')
    }
  }

  const formatPercentage = (value: number) => {
    return (value * 100).toFixed(4) + '%'
  }

  let leagueAverageFG = 0
  let leagueAverageFT = 0
  if (data?.shots) {
    leagueAverageFG = data.shots.reduce((acc, curr) => acc + curr.fg_percentage, 0) / data.shots.length
    leagueAverageFT = data.shots.reduce((acc, curr) => acc + curr.ft_percentage, 0) / data.shots.length
  }

  const getPercentageColor = (percentage: number, type: 'fg' | 'ft') => {
    if (type === 'fg') {
      if (percentage >= leagueAverageFG) return 'text-success'
      if (percentage >= leagueAverageFG - 0.03) return 'text-warning'
      return 'text-danger'
    }
    if (type === 'ft') {
      if (percentage >= leagueAverageFT) return 'text-success'
      if (percentage >= leagueAverageFT - 0.03) return 'text-warning'
      return 'text-danger'
    }
  }

  if (isLoading) return <LoadingSpinner />
  if (error) return <ErrorMessage message={getErrorMessage(error, 'Failed to load shots data')} />

  const rawShots = data?.shots || []

  const shots = [...rawShots].sort((a, b) => {
    const aValue = a[sortBy as keyof TeamShotStats]
    const bValue = b[sortBy as keyof TeamShotStats]

    if (typeof aValue === 'number' && typeof bValue === 'number') {
      return sortOrder === 'asc' ? aValue - bValue : bValue - aValue
    }

    const aTeamName = a.team.team_name.toLowerCase()
    const bTeamName = b.team.team_name.toLowerCase()
    if (aTeamName && bTeamName && aTeamName < bTeamName) return sortOrder === 'asc' ? -1 : 1
    if (aTeamName && bTeamName && aTeamName > bTeamName) return sortOrder === 'asc' ? 1 : -1
    return 0
  })

  const columns = [
    { key: 'team', label: 'Team' },
    { key: 'fgm', label: 'FGM' },
    { key: 'fga', label: 'FGA' },
    { key: 'fg_percentage', label: 'FG%' },
    { key: 'ftm', label: 'FTM' },
    { key: 'fta', label: 'FTA' },
    { key: 'ft_percentage', label: 'FT%' },
    { key: 'gp', label: 'GP' },
  ]

  if (mobile) {
    return (
      <ShootingStatsMobile
        shots={shots}
        dataDate={data?.data_date}
        sort={{ key: sortBy, dir: sortOrder }}
        onSort={(s) => { setSortBy(s.key); setSortOrder(s.dir) }}
        isMyTeam={isMyTeam}
        pctTone={(pct, type) => {
          const avg = type === 'fg' ? leagueAverageFG : leagueAverageFT
          return pct >= avg ? 'good' : pct >= avg - 0.03 ? 'mid' : 'bad'
        }}
      />
    )
  }

  return (
    <Card look="raised">
      <div className={`px-6 py-4 border-b border-line rounded-t-lg ${BANNER.shooting}`}>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div>
            <Heading size="page" className="text-white">League Shooting Statistics</Heading>
            <p className="text-white/85 mt-1">
              Field goal and free throw shooting stats for all teams. Click column headers to sort.
            </p>
          </div>
          {data?.data_date && <DataDateBadge dataDate={data.data_date} />}
        </div>
      </div>

      <Table aria-label="League shooting" size="xl" lines tall>
        <thead>
          <tr>
            {columns.map((column) => (
              <SortHeader
                key={column.key}
                active={sortBy === column.key}
                dir={sortOrder}
                onSort={() => handleSort(column.key)}
                mark={ARROWS}
                className="hover:bg-sunken-2"
              >
                {column.label}
              </SortHeader>
            ))}
          </tr>
        </thead>
        <tbody className="bg-surface divide-y divide-line">
          {shots.map((team: TeamShotStats) => (
            <tr key={team.team.team_id} className="hover:bg-tint-orange-hover transition-colors duration-150 border-b border-line-soft">
              <th scope="row" className={`ui-row-name ${myTeamRowClass(isMyTeam(team.team.team_id))}`}>
                <Link
                  to={`/team/${team.team.team_id}`}
                  className="text-accent hover:text-accent-hover font-semibold transition-colors duration-150 hover:underline"
                >
                  {team.team.team_name}
                </Link>
                <MyTeamMark teamId={team.team.team_id} />
              </th>
              <td className="font-medium">{team.fgm}</td>
              <td className="font-medium">{team.fga}</td>
              <td className={`font-medium ${getPercentageColor(team.fg_percentage, 'fg')}`}>
                {formatPercentage(team.fg_percentage)}
              </td>
              <td className="font-medium">{team.ftm}</td>
              <td className="font-medium">{team.fta}</td>
              <td className={`font-medium ${getPercentageColor(team.ft_percentage, 'ft')}`}>
                {formatPercentage(team.ft_percentage)}
              </td>
              <td className="font-medium">{team.gp}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  )
}

export default ShootingStatsSection
