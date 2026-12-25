import { OUT_CHIP, type Palette } from '../rotation.tones'
import { totalPlusMinus, mmss, seconds, type Rotation, type TeamRotation, type Side } from '../rotation'
import type { BoxTeamBox } from '../../../types/boxScore'
import { lastName, type Comparison } from './rotationView'
import type { TeamFouls } from '../fouls'

/** Colours and the summary line of the picked players. */

/** Pieces both layouts of the Rotation card use. */

export function pfClass(pf: number): string {
  if (pf >= 6) return `rounded-full px-1.5 font-bold ${OUT_CHIP}`
  if (pf === 5) return 'font-bold text-caution-strong'
  if (pf === 4) return 'font-bold text-warning-strong'
  return ''
}

export function pmClass(n: number): string {
  return n > 0 ? 'text-good-strong' : n < 0 ? 'text-bad' : 'text-muted'
}

export interface Shared {
  rotation: Rotation
  team: BoxTeamBox
  rot: TeamRotation
  side: Side
  colors: Palette
  picks: string[]
  setPicks: (next: string[]) => void
  cmp: Comparison
  mineIds?: ReadonlySet<string>
  dark: boolean
  /** This side's fouls, technicals and ejections; null when the plays carry no player ids. */
  fouls: TeamFouls | null
  showFouls: boolean
  setShowFouls: (on: boolean) => void
}

/** What the summary says: one pick = his stints, two or more = the stretches they shared. */
export function summary(shared: Shared) {
  const { cmp, side, rotation } = shared
  const live = rotation.live
  const elapsed = live && rotation.now != null ? rotation.now : rotation.total
  const n = cmp.picked.length
  if (n === 1) {
    const player = cmp.picked[0]
    const pm = totalPlusMinus(side, player.stints)
    return {
      together: false,
      name: player.player.name,
      total: mmss(seconds(player.stints)),
      count: `${player.stints.length} ${player.stints.length === 1 ? 'stint' : 'stints'}`,
      pct: '',
      pm,
      list: player.stints,
      shares: [] as { name: string; own: string; pct: string }[],
      nowNote: live && player.player.on_court ? 'on the court now' : '',
    }
  }
  const pm = totalPlusMinus(side, cmp.shared)
  const lastOpen = cmp.shared.length > 0 && cmp.shared[cmp.shared.length - 1].open
  return {
    together: true,
    name: cmp.picked.map(player => lastName(player.player.name)).join(' + '),
    total: mmss(cmp.sharedSeconds),
    count: `${cmp.shared.length} ${cmp.shared.length === 1 ? 'stretch' : 'stretches'}`,
    pct: `${Math.round((cmp.sharedSeconds / Math.max(elapsed, 1)) * 100)}% of the game${live ? ' so far' : ''}`,
    pm,
    list: cmp.shared,
    shares: cmp.picked.map(player => {
      const own = seconds(player.stints)
      return { name: lastName(player.player.name), own: mmss(own), pct: own > 0 ? `${Math.round((cmp.sharedSeconds / own) * 100)}%` : '—' }
    }),
    nowNote: live && lastOpen ? 'on together now' : '',
  }
}
