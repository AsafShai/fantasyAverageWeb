import { isCategoryMetric, mapMetricLabel, NIGHT_Z, type NightScatter, type NightScatterRow } from './nightScatter'
import type { NightPlayerStatView } from './fantasyNight'

/*
 * The player map as a poster: what it says about the night. The chart itself is
 * the page's own (nightStrip.ts), drawn at a fixed size.
 */

export interface PosterTeam {
  key: string
  name: string
  count: number
  average: number
  /** Among the fantasy teams on the map, by the average of their players. */
  place: number
  teams: number
  /** Its players on the good side of everyone's average. */
  better: number
  /** Who was counted: the players it started, as Fantasy Night ranks teams, or all of them when it started nobody on the map. */
  basis: 'starters' | 'players'
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length

/** The highlighted team in numbers: its starters against every team's starters, and against the average of everyone on the map. */
export function posterTeam(rows: readonly NightScatterRow[], average: number, key: string | null, lowIsBest: boolean): PosterTeam | null {
  const teamsOf = (list: readonly NightScatterRow[]) => {
    const byTeam = new Map<string, NightScatterRow[]>()
    for (const d of list) if (d.row.fantasyTeam) byTeam.set(d.row.fantasyTeam.key, [...(byTeam.get(d.row.fantasyTeam.key) ?? []), d])
    return byTeam
  }
  if (!key) return null
  const starters = teamsOf(rows.filter(d => d.lineup === 'started')), basis = starters.has(key) ? 'starters' : 'players'
  const byTeam = basis === 'starters' ? starters : teamsOf(rows)
  const own = byTeam.get(key)
  if (!own) return null
  const beats = (a: number, b: number) => (lowIsBest ? a < b : a > b)
  const averages = [...byTeam.values()].map(list => mean(list.map(d => d.value))), mine = mean(own.map(d => d.value))
  return {
    key, name: own[0].row.fantasyTeam?.name ?? '', count: own.length, average: mine, teams: averages.length,
    place: averages.filter(v => beats(v, mine)).length + 1, better: own.filter(d => beats(d.value, average)).length, basis,
  }
}

const FULL_NAMES: Record<string, string> = {
  PTS: 'Points', REB: 'Rebounds', AST: 'Assists', STL: 'Steals', BLK: 'Blocks', '3PM': 'Three-pointers made', 'FG%': 'Field goal %', 'FT%': 'Free throw %', TO: 'Turnovers',
  minutes: 'Minutes played', usage: 'Usage rate',
}

/** What the map shows, for someone who never saw the page: the stat as the page names it, and in words. */
export function describeMapStat(metric: string, values: NightPlayerStatView): { name: string; about: string } {
  const name = mapMetricLabel(metric, values)
  if (metric === NIGHT_Z) return { name, about: 'All categories together, as a z-score' }
  const full = FULL_NAMES[metric] ?? name
  return { name, about: isCategoryMetric(metric) && values === 'z' ? `${full}: z-score, then the real number` : full }
}

/** The message that goes with the image: which night, which stat, whose players, and who is counted. */
export function nightMapMessage({ dateLabel, stat, team, scatter, who, url }: {
  dateLabel: string
  stat: { name: string; about: string }
  team: PosterTeam | null
  scatter: Pick<NightScatter, 'rows' | 'average' | 'format'>
  who: string
  url: string
}): string {
  const { rows, average, format } = scatter, best = rows[0]
  return [
    `🏀 *Fantasy Night · Player map* · ${dateLabel}`,
    `📊 *${stat.name}*${stat.about === stat.name ? '' : ` (${stat.about})`}`,
    team ? `👥 *${team.name}*${team.basis === 'starters' ? ' starters' : ''}: ${format(team.average)} on average, ${ordinal(team.place)} of ${team.teams} teams · ${team.better} of ${team.count} ${team.basis === 'starters' ? 'started' : 'players'} above the night’s average (${format(average)})`
      : best ? `🥇 Best: *${best.name}* (${format(best.value)}) · night’s average ${format(average)}` : null,
    `🔎 ${who}`,
    `🔗 ${url}`,
  ].filter(Boolean).join('\n')
}

export function ordinal(n: number): string {
  const tens = n % 100
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}
