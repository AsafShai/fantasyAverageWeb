// What the Shooting share image shows, worked out from the Shooting tab's own
// response: the same time frame, the same Baseline choice, the same words.
import type { NbaPlayerBio, ShootingBreakdownResponse, ShootingStatLine, ShotZoneKey, ShotZoneLine } from '../../types/api'
import { NORMAL_SIGMA, SAME_SHOTS, ZONES, fgSplitSummary, headline, pctOf, threesSummary, verdict } from '../shooting/format'
import { periodOf, type Period } from '../shooting/period'
import { splitName } from './playerDossierPayload'

export interface ShootingTile {
  stat: string
  pct: number | null
  baseline: number | null
  made: number
  attempts: number
  /** null when the luck test can't be drawn (no Baseline yet) */
  test: { sigma: number; low: number; high: number; outside: boolean; verdict: string; min: number; max: number } | null
}

export interface ShootingAreaRow {
  key: ShotZoneKey
  name: string
  sub: string
  share: [number, number]
  fg: [number | null, number | null]
  league: number | null
}

export interface ShootingThreeRow {
  kind: string
  last: number | null
  now: number | null
  league: number | null
  attempts: number
}

export interface ShootingShare {
  playerId: string
  name: string
  nameLead: string
  nameTail: string
  teamLine: string
  period: Period
  /** "This season · 21 games", "Last 15 Days · Nov 24 – Dec 8 · 7 games" */
  frame: string
  asOf: string
  seasons: [string, string]
  baselineLabel: string
  tiles: ShootingTile[]
  /** "Same shots, fewer go in." */
  line: string | null
  /** makes vs the league on the same shots, eFG% points; σ of it */
  makes: { value: number; sigma: number | null } | null
  /** league eFG% on shots like his, last season → now */
  difficulty: { last: number | null; now: number } | null
  areas: ShootingAreaRow[]
  points: number[][]
  zones: ShotZoneLine[]
  fgMove: { last: number; now: number; choice: number; making: number; sentence: string } | null
  threes: ShootingThreeRow[]
  threesLine: string | null
}

const STAT_ORDER = ['FG%', '3P%', 'FT%']

function tile(line: ShootingStatLine, baselineSeasons: number): ShootingTile {
  const b = line.baselines.find(x => x.baseline_seasons === baselineSeasons) ?? line.baselines[0]
  const pct = line.pct
  const base = b?.pct ?? null
  const ok = pct != null && base != null && b?.sigma != null && b.normal_low != null && b.normal_high != null
  return {
    stat: line.stat,
    pct,
    baseline: base,
    made: line.made,
    attempts: line.attempts,
    test: ok ? {
      sigma: b.sigma!,
      low: b.normal_low!,
      high: b.normal_high!,
      outside: Math.abs(b.sigma!) >= NORMAL_SIGMA,
      verdict: verdict(b.sigma!),
      min: Math.floor(Math.min(pct, b.normal_low!) - 2),
      max: Math.ceil(Math.max(pct, b.normal_high!) + 2),
    } : null,
  }
}

export function buildShootingShare(playerId: string, data: ShootingBreakdownResponse, baselineSeasons: number, bio: NbaPlayerBio | null | undefined): ShootingShare {
  const period = periodOf(data)
  const name = bio?.display_name || data.player_name
  const { lead, tail } = splitName(name)
  const games = `${data.games} ${data.games === 1 ? 'game' : 'games'}`
  const frame = period.season
    ? `${period.title} · ${games}`
    : `${period.title}${period.range && period.range !== period.title ? ` · ${period.range}` : ''} · ${games}`
  const layer = data.shots
  const [lastQ, nowQ] = layer?.quality ?? []
  const total = [0, 1].map(i => layer?.zones.reduce((s, z) => s + z.attempts[i], 0) ?? 0)
  const fgLast = layer?.fg_last ?? null
  const fgNow = layer?.fg_now ?? null
  const mix = layer?.mix_effect ?? null
  return {
    playerId,
    name,
    nameLead: lead,
    nameTail: tail,
    teamLine: bio ? `${bio.team} (${bio.team_abbr})${bio.position ? ` · ${bio.position}` : ''}${bio.jersey_number ? ` · #${bio.jersey_number}` : ''}` : '',
    period,
    frame,
    asOf: data.as_of,
    seasons: [layer?.seasons[0] ?? '', period.season ? data.season : period.key],
    baselineLabel: baselineSeasons === 1 ? 'last season' : `his ${baselineSeasons} seasons before this one`,
    tiles: [...data.stats].sort((a, b) => STAT_ORDER.indexOf(a.stat) - STAT_ORDER.indexOf(b.stat)).map(s => tile(s, baselineSeasons)),
    line: headline(layer),
    makes: nowQ?.shot_making != null ? { value: nowQ.shot_making, sigma: nowQ.shot_making_sigma } : null,
    difficulty: nowQ?.xefg != null ? { last: lastQ?.xefg ?? null, now: nowQ.xefg } : null,
    areas: (layer?.zones ?? []).map(z => ({
      key: z.key,
      name: ZONES[z.key].name,
      sub: ZONES[z.key].sub,
      share: [0, 1].map(i => (total[i] ? (z.attempts[i] / total[i]) * 100 : 0)) as [number, number],
      fg: [pctOf(z.made[0], z.attempts[0]), pctOf(z.made[1], z.attempts[1])],
      league: z.league_pct,
    })),
    points: layer?.points ?? [],
    zones: layer?.zones ?? [],
    fgMove: fgLast != null && fgNow != null && mix != null
      ? { last: fgLast, now: fgNow, choice: mix, making: fgNow - fgLast - mix, sentence: fgSplitSummary(mix, fgNow - fgLast - mix) }
      : null,
    threes: (layer?.threes ?? []).filter(t => t.attempts[0] + t.attempts[1] > 0).map(t => ({
      kind: t.kind,
      last: pctOf(t.made[0], t.attempts[0]),
      now: pctOf(t.made[1], t.attempts[1]),
      league: t.league_pct,
      attempts: t.attempts[1],
    })),
    threesLine: layer ? threesSummary(layer.threes) : null,
  }
}

/** Changes when anything on the image changes, so the PNG is made again. */
export function shootingShareKey(share: ShootingShare, baselineSeasons: number): string {
  return [share.playerId, share.frame, share.asOf, baselineSeasons, share.tiles.map(t => `${t.made}/${t.attempts}`).join(',')].join('|')
}

/** "Same shots" when shot difficulty moved under a point. */
export const sameShots = (d: { last: number | null; now: number }) => d.last != null && Math.abs(d.now - d.last) < SAME_SHOTS

/** Caption for the share sheet and "Copy message". */
export function shootingShareMessage(share: ShootingShare, url: string): string {
  const fg = share.tiles.find(t => t.stat === 'FG%')
  const lines = [`${share.name} · shooting, ${share.period.season ? 'this season' : share.period.title.toLowerCase()}`]
  if (share.line) lines.push(share.line)
  if (fg?.pct != null) lines.push(`FG% ${fg.pct.toFixed(1)}%${fg.baseline != null ? ` (Baseline ${fg.baseline.toFixed(1)}%)` : ''}${fg.test ? ` · ${fg.test.verdict.toLowerCase()}` : ''}`)
  lines.push(url)
  return lines.join('\n')
}
