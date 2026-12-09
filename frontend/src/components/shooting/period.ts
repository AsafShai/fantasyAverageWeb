// How the Shooting tab names the stretch it shows: the whole season, or the
// player page's time frame (last night, last 7 / 15 / 30 days, custom dates).
// Last season is always the other side of the comparison.
import { createContext, useContext } from 'react'
import type { ShootingBreakdownResponse } from '../../types/api'
import { MIN_QUALITY_SHOTS, fmtDay } from './format'

export interface Period {
  season: boolean
  /** key and legend label: '2026-27', 'Last 15 Days', 'Nov 1 – Nov 5' */
  key: string
  /** card title: 'This season', 'Last 15 Days', 'Nov 1 – Nov 5' */
  title: string
  /** in a sentence: 'this season', 'in the last 15 days', 'last night', 'from Nov 1 to Nov 5' */
  when: string
  /** lower-case short form for legends: 'this season', 'last 15 days' */
  legend: string
  /** the dates, 'Nov 23 – Dec 7'; '' for the season */
  range: string
}

export const SEASON_PERIOD: Period = { season: true, key: 'this season', title: 'This season', when: 'this season', legend: 'this season', range: '' }

export function periodOf(data: Pick<ShootingBreakdownResponse, 'season' | 'time_period' | 'period_start' | 'period_end'>): Period {
  const tp = data.time_period ?? 'season'
  if (tp === 'season') return { ...SEASON_PERIOD, key: data.season }
  const a = data.period_start ? fmtDay(data.period_start) : ''
  const b = data.period_end ? fmtDay(data.period_end) : ''
  const range = a && b ? (a === b ? a : `${a} – ${b}`) : ''
  if (tp === 'last_night') return { season: false, key: 'Last night', title: 'Last night', when: 'last night', legend: 'last night', range }
  const days = { last_7: 7, last_15: 15, last_30: 30 }[tp as 'last_7' | 'last_15' | 'last_30']
  if (days) {
    return { season: false, key: `Last ${days} Days`, title: `Last ${days} Days`, when: `in the last ${days} days`, legend: `last ${days} days`, range }
  }
  return { season: false, key: range || 'Custom', title: range || 'Custom', when: a && b ? `from ${a} to ${b}` : 'in these dates', legend: range || 'these dates', range }
}

export const PeriodContext = createContext<Period>(SEASON_PERIOD)
export const usePeriod = () => useContext(PeriodContext)

/** "Shot difficulty and makes vs the league need 50 shots; he has 31 in the last 7 days." Null when they show. */
export function qualityNote(data: ShootingBreakdownResponse, p: Period): string | null {
  const now = data.shots?.quality[1]
  if (!now || now.xefg != null || now.attempts <= 0) return null
  return `Shot difficulty and makes vs the league need ${MIN_QUALITY_SHOTS} shots; he has ${now.attempts} ${p.when}.`
}

/** The (i) next to the range legend: what Baseline and the normal range mean for this stretch. */
export function normalRangeTip(p: Period): string {
  return `Baseline: what he shot before this season (made ÷ attempted). Normal range: where his % ${p.when} lands about 7 times in 8 ` +
    'from luck alone if he still shot his Baseline, for this many attempts (±1.5 standard deviations, σ).'
}
