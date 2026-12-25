import { useMemo, useState } from 'react'
import type { LiveBlock, RankMover } from '../types/api'
import { liveMoment } from '../utils/live'
import { moversSubtitle, type MoversView } from '../utils/liveTonight'

const namesOf = (movers: RankMover[], key: 'team_name' | 'category') =>
  [...new Set(movers.map(m => m[key]))].sort((a, b) => a.localeCompare(b))

/**
 * Rank movers of the Today page, on desktop and phone: which list shows (while tonight
 * is live a Tonight / vs yesterday switch picks), and the team and category filters.
 */
export function useRankMovers({ movers: lastNight, tonightMovers, live }: {
  movers: RankMover[]
  tonightMovers?: RankMover[]
  live?: LiveBlock
}) {
  const [view, setView] = useState<MoversView>('tonight')
  const [teams, setTeams] = useState<string[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const switchable = !!liveMoment(live) && tonightMovers !== undefined
  const movers = switchable && view === 'tonight' ? tonightMovers : lastNight
  const teamOptions = useMemo(() => namesOf(movers, 'team_name'), [movers])
  const categoryOptions = useMemo(() => namesOf(movers, 'category'), [movers])
  const filtered = useMemo(
    () => movers.filter(m => (!teams.length || teams.includes(m.team_name)) && (!categories.length || categories.includes(m.category))),
    [movers, teams, categories],
  )
  return {
    view, setView, switchable, movers, filtered,
    subtitle: switchable ? moversSubtitle(live, view) : null,
    teams, setTeams, teamOptions, categories, setCategories, categoryOptions,
  }
}
