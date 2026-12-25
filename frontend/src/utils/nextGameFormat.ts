import type { PlayerNextGameProjection, ProjectionStats } from '../types/api'
import { coherentInts } from './coherentRound'
// Formatting for the next-game projection line (profile card, phone and desktop).

export function fmtStat(n: number, integer: boolean): string {
  return integer ? String(Math.round(n)) : n.toFixed(1)
}

export function pctCell(pctVal: number, made: number, att: number, integer: boolean): { pct: string; frac: string } {
  if (!(att > 0)) return { pct: '—', frac: '' }
  if (integer) {
    const m = Math.round(made), a = Math.round(att)
    return { pct: a > 0 ? `${Math.round((m / a) * 100)}%` : '—', frac: `${m}/${a}` }
  }
  return { pct: `${(pctVal * 100).toFixed(1)}%`, frac: `${made.toFixed(1)}/${att.toFixed(1)}` }
}

export function formatGameDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function relativeDay(iso: string): string | null {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const days = Math.round((d.getTime() - today.getTime()) / 86400000)
  if (days < 0) return null
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

/** The projected line as text. Integer mode rounds makes and points so they agree with each other. */
export function projectionLine(stats: ProjectionStats, integerMode: boolean) {
  const whole = integerMode ? coherentInts(stats) : null
  const shot = (key: 'fgm' | 'fga' | 'ftm' | 'fta') => (whole ? String(whole[key]) : stats[key].toFixed(1))
  return {
    fg: pctCell(stats.fg_pct, whole ? whole.fgm : stats.fgm, whole ? whole.fga : stats.fga, integerMode),
    ft: pctCell(stats.ft_pct, whole ? whole.ftm : stats.ftm, whole ? whole.fta : stats.fta, integerMode),
    fgm: shot('fgm'),
    fga: shot('fga'),
    ftm: shot('ftm'),
    fta: shot('fta'),
    value: (key: keyof ProjectionStats) =>
      whole && (key === 'pts' || key === 'three_pm') ? String(whole[key]) : fmtStat(stats[key] as number, integerMode),
  }
}

/** "vs BOS", and the line above the projection: which game it is for. */
export function nextGameTitle(data: Pick<PlayerNextGameProjection, 'is_home' | 'opponent' | 'game_date' | 'scheduled'>) {
  const vs = `${data.is_home ? 'vs' : '@'} ${data.opponent}`
  const rel = data.game_date ? relativeDay(data.game_date) : null
  const date = data.game_date ? ` · ${formatGameDate(data.game_date)}${rel ? ` (${rel})` : ''}` : ''
  const when = data.scheduled ? `Next game: ${vs}${date}` : `Next game unavailable — showing ${vs}${date} (last played, debug)`
  return { vs, when }
}
