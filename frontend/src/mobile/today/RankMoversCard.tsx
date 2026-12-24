import { useRankMovers } from '../../hooks/useRankMovers'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import type { LiveBlock, RankMover } from '../../types/api'
import { type MoversView } from '../../utils/liveTonight'
import { Segmented } from '../../ui'
import { useMyTeam } from '../../context/MyTeamContext'
import { MyTeamMark } from '../../components/MyTeamMark'
import { PhoneCard } from '../../ui/PhoneCard'
import { MultiSelectSheet } from './MultiSelectSheet'
import { arrowDelta, groupMovers, partLabel } from './groupMovers'

const VIEWS: { value: MoversView; label: string }[] = [
  { value: 'tonight', label: 'Tonight' },
  { value: 'yesterday', label: 'vs yesterday' },
]

/**
 * Rank movers vs yesterday, one line per team ("▼6 Khachapuri's · STL −3 · 3PM −2").
 * While tonight is live a Tonight / vs yesterday switch picks `tonightMovers`.
 */
export function RankMoversCard(props: { movers: RankMover[]; tonightMovers?: RankMover[]; live?: LiveBlock }) {
  const { view, setView, switchable, movers, filtered, subtitle, teams, setTeams, teamOptions, categories, setCategories, categoryOptions } = useRankMovers(props)
  const navigate = useNavigate()
  const { myTeamId, isMyTeam } = useMyTeam()
  const groups = useMemo(() => groupMovers(filtered, myTeamId), [filtered, myTeamId])

  return (
    <PhoneCard
      title="Rank movers"
      action={
        <Link to="/rankings?view=rankings" className="mr-link">
          Rankings ›
        </Link>
      }
    >
      {switchable && <Segmented label="Rank movers period" size="sm" options={VIEWS} value={view} onChange={setView} className="mr-today-mswitch" />}
      <div className="mr-today-frow">
        {!switchable && <span className="mr-meta">vs yesterday</span>}
        {movers.length > 0 && (
          <>
            <MultiSelectSheet id="today-mover-teams" label="teams" title="Teams" options={teamOptions} selected={teams} onChange={setTeams} />
            <MultiSelectSheet
              id="today-mover-cats"
              label="categories"
              title="Categories"
              options={categoryOptions}
              selected={categories}
              onChange={setCategories}
            />
          </>
        )}
      </div>

      {subtitle && <p className="mr-meta mr-today-msub">{subtitle}</p>}

      {movers.length === 0 ? (
        <p className="mr-meta">{switchable && view === 'tonight' ? 'No rank changes yet tonight.' : 'Movers appear after the second scoring period.'}</p>
      ) : groups.length === 0 ? (
        <p className="mr-meta">No movers match the selected filters.</p>
      ) : (
        <ul className="mr-today-movers mr-noscroll" aria-label="Rank movers by team">
          {groups.map((g) => {
            const dir = g.total == null || g.total === 0 ? 'same' : g.total > 0 ? 'up' : 'down'
            return (
              <li key={g.team_id}>
                <button
                  type="button"
                  className={`mr-today-mvr ${isMyTeam(g.team_id) ? 'mr-me' : ''}`.trim()}
                  onClick={() => navigate(`/team/${g.team_id}`)}
                >
                  <span className={`mr-today-md mr-num mr-today-${dir}`} role="img" aria-label={g.total ? `Total ${g.total > 0 ? 'up' : 'down'} ${Math.abs(g.total)}` : 'Total unchanged'}>
                    {arrowDelta(g.total)}
                  </span>
                  <span className="mr-today-mt">
                    <b className="mr-today-name">
                      <span className="mr-today-trunc">{g.team_name}</span>
                      <MyTeamMark teamId={g.team_id} />
                    </b>
                    <span className="mr-meta">{g.parts.map(partLabel).join(' · ') || 'categories unchanged'}</span>
                  </span>
                  <span className="mr-today-chev" aria-hidden="true">›</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {movers.length > 0 && (
        <Link to="/rankings?view=rankings" className="mr-btn">
          All changes in Rankings
        </Link>
      )}
    </PhoneCard>
  )
}
