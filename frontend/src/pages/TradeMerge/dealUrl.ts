import type { TimePeriod } from '../../types/api'
import { DEFAULT_CATEGORIES, type RankingCategory } from '../../utils/playerRankings'
import { EMPTY_DEAL, FA, sanitizeDeal, type Deal, type Move } from './dealModel'

const PERIODS: TimePeriod[] = ['season', 'last_30', 'last_15', 'last_7']

export interface DealUrlState {
  deal: Deal
  period: TimePeriod
  weights: Record<RankingCategory, number>
}

const evenWeights = () => Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c, 1])) as Record<RankingCategory, number>

/** Compact move: key~from~to (to empty while waiting). */
const encodeMove = (m: Move) => `${m.key}~${m.from}~${m.to ?? ''}`

function decodeMove(raw: string): Move | null {
  const [key, from, to] = raw.split('~')
  if (!key || from == null || from === '') return null
  const fromId = Number(from)
  if (!Number.isFinite(fromId)) return null
  if (to == null || to === '') return { key, from: fromId, to: null }
  const toId = Number(to)
  return Number.isFinite(toId) ? { key, from: fromId, to: toId } : null
}

/** Encode the open deal so a copied link restores teams, moves, period and weights. */
export function encodeDealUrl(state: DealUrlState): URLSearchParams {
  const params = new URLSearchParams()
  const { deal, period, weights } = state
  if (deal.teams.length) params.set('teams', deal.teams.join(','))
  if (deal.faIn || deal.moves.some(m => m.from === FA || m.to === FA)) params.set('fa', '1')
  if (deal.moves.length) params.set('moves', deal.moves.map(encodeMove).join(','))
  if (deal.poolL != null) params.set('pl', String(deal.poolL))
  if (deal.poolR != null) params.set('pr', String(deal.poolR))
  if (period !== 'season') params.set('period', period)
  const changed = DEFAULT_CATEGORIES.filter(c => (weights[c] ?? 1) !== 1)
  if (changed.length) params.set('w', changed.map(c => `${c}:${weights[c]}`).join(','))
  return params
}

export function decodeDealUrl(params: URLSearchParams): DealUrlState | null {
  if (![...params.keys()].some(k => ['teams', 'moves', 'fa', 'period', 'w', 'pl', 'pr'].includes(k))) return null
  const teams = (params.get('teams') ?? '').split(',').map(Number).filter(n => Number.isFinite(n) && n > 0)
  const moves = (params.get('moves') ?? '').split(',').map(decodeMove).filter((m): m is Move => m != null)
  const lane = (raw: string | null) => {
    if (raw == null || raw === '') return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  }
  const periodRaw = params.get('period')
  const period = PERIODS.includes(periodRaw as TimePeriod) ? (periodRaw as TimePeriod) : 'season'
  const weights = evenWeights()
  for (const part of (params.get('w') ?? '').split(',')) {
    const [cat, value] = part.split(':')
    const n = Number(value)
    if (cat && Number.isFinite(n)) weights[cat as RankingCategory] = n
  }
  return {
    deal: sanitizeDeal({
      ...EMPTY_DEAL,
      teams,
      faIn: params.get('fa') === '1' || moves.some(m => m.from === FA),
      moves,
      poolL: lane(params.get('pl')),
      poolR: lane(params.get('pr')),
    }),
    period,
    weights,
  }
}

export function dealShareUrl(origin: string, pathname: string, state: DealUrlState): string {
  const params = encodeDealUrl(state)
  const q = params.toString()
  return `${origin}${pathname}${q ? `?${q}` : ''}`
}
