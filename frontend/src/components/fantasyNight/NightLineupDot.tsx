import type { NightPlayerRow } from './fantasyNight'
import { nightLineupOf } from './nightScatter'

/** The players table's light before a fantasy team's name: green when it started him. */
export function NightLineupDot({ row }: { row: NightPlayerRow }) {
  const lineup = nightLineupOf(row)
  return lineup && <span role="img" aria-label={lineup.label} title={lineup.label} className={`mr-1 inline-block h-2 w-2 rounded-full ${lineup.dot}`} />
}
