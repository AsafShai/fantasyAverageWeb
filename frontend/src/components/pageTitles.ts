import { getNavGroups } from './navConfig'

const OTHER_TITLES: Record<string, string> = {
  '/minigames': 'Minigames',
  '/settings': 'Settings',
  // Read out before it moves on to the standings.
  '/heatmap': 'Heatmap',
}

/** A page's title from its menu entry. Team and player pages put the name in it themselves. */
export function titleForPath(pathname: string): string | null {
  const path = pathname.replace(/(.)\/+$/, '$1')
  if (path === '/') return null
  if (path.startsWith('/team/')) return 'Team'
  if (path.startsWith('/player/')) return 'Player'
  return OTHER_TITLES[path] ?? getNavGroups().flatMap(group => group.items).find(item => item.path === path)?.label ?? null
}
