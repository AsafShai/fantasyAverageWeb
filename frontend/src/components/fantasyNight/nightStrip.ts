import type { TipRow } from '../../utils/scatterMap'

/*
 * The player map's chart: one vertical value axis, every player a small cut-out
 * photo standing on his value. Players move sideways only to avoid covering each
 * other, so that direction means nothing; where photos do not fit, a player is a
 * dot, and zooming in turns dots into photos. Drawn straight into an <svg>
 * outside React, so a zoom can redraw every frame. NightStripChart is its React
 * shell; nightScatter.ts supplies the data and the words.
 */

export interface StripDot {
  key: string
  name: string
  value: number
  /** Colors the value: green above zero, red below. */
  z: number
  /** A cut-out photo on a transparent background. */
  image: string | null
  /** A player of the picked fantasy team: a blue line under the photo, or a ring around the dot. */
  marked: boolean
  /** Where his fantasy team had him: a small inlay in the middle of that line, green for a starter and gray for the bench. */
  lineup: 'started' | 'bench' | null
}

export interface StripAxis {
  lo: number
  hi: number
  /** 0 is the middle of the chart, with a strong line, green above it and red below. */
  zero: boolean
  /** With `zero`: false keeps the line and the colors but gives each side only the room its players need. */
  centered?: boolean
  /** The lowest value is the best one, so it goes on top. */
  flip: boolean
  title: string
  minStep: number
  tick(value: number, step: number): string
}

/** One box score stat in the tooltip, a box tinted by its z-score; `on` marks the one on the map. */
export interface TipCell { k: string; v: string; z: number | null; on: boolean }

export interface StripInput<R extends StripDot> {
  /** Best first. */
  rows: R[]
  axis: StripAxis
  /** `short`: the label where there is little room, instead of "Avg" and the number. */
  average: { value: number; label: string; text: string; short?: string }
  format(value: number): string
  /** The value written under a name. */
  mark(d: R): string
  tipSub(d: R): string
  tipRows(d: R): TipRow[]
  /** For a poster, which has no card to open: the highlighted team's players get a name each, in the highlight's color, and nobody else but the best and worst does;
   * they are larger than the rest and stand on a band of the highlight's color, their line heavier, and hollow for a benched player. */
  nameMarked?: boolean
  /** His whole night, a cell per stat under the tooltip's rows. */
  tipCells(d: R): TipCell[]
  /** Whether his fantasy team started him: a light (its classes) and a word. */
  tipLineup(d: R): { label: string; dot: string } | null
  pin(d: R): string
  selected: ReadonlySet<string>
}

export interface StripHandle<R extends StripDot> {
  update(input: StripInput<R>, resetView: boolean): void
  focus(key: string): void
  zoomBy(factor: number): void
  reset(): void
  destroy(): void
}

interface Box { x: number; y: number; w: number; h: number }
interface Dims { w: number; h: number; l: number; t: number; W: number; H: number; cx: number; narrow: boolean }
/** A player's place in the layout: x on screen, y from the top of the zoomed axis, so panning only shifts it. */
interface Item<R> { d: R; x: number; y: number; photo: boolean; big?: boolean }
interface Label { d: StripDot; box: Box; anchor: 'start' | 'end' | 'middle'; size: number }
/** Many players on one value: a band behind them with their number. */
interface Crowd { text: string; y: number; top: number; bottom: number }
interface Layout<R> { items: Item<R>[]; labels: Label[]; crowds: Crowd[]; pw: number; ph: number; r: number; dim?: boolean }

const NS = 'http://www.w3.org/2000/svg'
const MAX_ZOOM = 40
const FOCUS_ZOOM = 3
/** How near a pointer has to come to a player. */
const REACH = { touch: 24, mouse: 12 }
const FONT = 'ui-sans-serif, system-ui, sans-serif'
/** ESPN's cut-outs are 350 x 254; the shoulders fade out, so neighbors may stand a little closer. */
const PHOTO_RATIO = 254 / 350, BODY_WIDTH = 0.84
/** On a poster the highlighted team's players are this much larger than the rest, and the rest this much smaller. */
const LEAD = 1.55, CROWD = 0.86
/** Smaller steps for a team too crowded to stand at its own heights. */
const LEADS = [LEAD, 1.3, 1.08, 0.92]
/** How many from each end are named. Zoomed out nobody else is, so a name always means one of the night's best or worst. */
const NAMED = 5
/** So many equal values get their count written beside them. */
const COUNTED = 6
const VARS = ['--ink', '--muted', '--grid', '--label-halo', '--hot', '--cold', '--neutral', '--box', '--hot-ink', '--cold-ink', '--nm-mark', '--nm-started', '--nm-bench']

const measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
function textW(text: string, size: number, weight: number): number {
  if (!measureCtx) return text.length * size * 0.55
  measureCtx.font = `${weight} ${size}px ${FONT}`
  return measureCtx.measureText(text).width
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const shortName = (name: string) => name.replace(/^(\S)\S* (?=\S)/, '$1. ')
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
function niceTicks(a: number, b: number, n: number, minStep: number) {
  const raw = (b - a) / n, mag = 10 ** Math.floor(Math.log10(raw)), err = raw / mag
  const step = Math.max(minStep, (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag)
  const ticks: number[] = []
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) ticks.push(Number(v.toFixed(10)))
  return { ticks, step }
}

export function createNightStrip<R extends StripDot>(svg: SVGSVGElement, tip: HTMLDivElement, callbacks: {
  onToggle(key: string): void
  onZoom(k: number): void
}, options: {
  /** Lay the chart out for this size instead of the element's own: a poster draws the phone's chart, scaled up by its viewBox. */
  size?: { w: number; h: number }
} = {}): StripHandle<R> {
  /** How large a poster's highlighted players are drawn: full size, or a step smaller where the team is crowded. */
  const sizing = { scale: LEAD, font: () => 2.5 * (sizing.scale - 1) / (LEAD - 1) }
  const clipId = `nm-plot-${Math.random().toString(36).slice(2, 9)}`
  let input: StripInput<R> | null = null
  let rows: R[] = []
  let frame = { lo: 0, hi: 1 }
  const view = { k: 1, ty: 0 }
  let hover: string | null = null
  let layout: Layout<R> = { items: [], labels: [], crowds: [], pw: 0, ph: 0, r: 0 }
  let layoutKey = ''
  // Everyone's sideways place when zoomed out; zoomed in, players stay as near to it as they can.
  let home = new Map<string, number>()
  let homeKey = ''
  // Photos are kept between redraws, so they never reload or flicker.
  const photos = new Map<string, SVGImageElement>()
  const badPhotos = new Set<string>()

  const el = (tag: string, attrs: Record<string, string | number | undefined>, parent?: Element, text?: string) => {
    const e = document.createElementNS(NS, tag)
    for (const k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, String(attrs[k]))
    if (text !== undefined) e.textContent = text
    parent?.appendChild(e)
    return e
  }
  const photoOf = (url: string) => {
    let img = photos.get(url)
    if (!img) {
      img = el('image', { href: url, preserveAspectRatio: 'xMidYMax meet' }) as SVGImageElement
      img.addEventListener('error', () => { badPhotos.add(url); schedule() })
      photos.set(url, img)
    }
    return img
  }
  const dims = (): Dims => {
    const box = svg.getBoundingClientRect(), { w, h } = options.size ?? { w: box.width, h: box.height }, narrow = w < 620
    const l = narrow ? 42 : 60, r = narrow ? 8 : 20, t = narrow ? 30 : 36, b = narrow ? 10 : 16
    return { w, h, l, t, W: w - l - r, H: h - t - b, cx: l + (w - l - r) / 2, narrow }
  }
  const baseY = (v: number, dm: Dims) => (input?.axis.flip ? v - frame.lo : frame.hi - v) / (frame.hi - frame.lo) * dm.H
  const sy = (v: number, dm: Dims) => dm.t + baseY(v, dm) * view.k + view.ty
  const valueAt = (y: number, dm: Dims) => {
    const part = (y - dm.t - view.ty) / view.k / dm.H * (frame.hi - frame.lo)
    return input?.axis.flip ? frame.lo + part : frame.hi - part
  }

  const sizes = (k: number, dm: Dims) => {
    const pw = Math.min(dm.narrow ? 52 : 66, (dm.narrow ? 34 : 44) + Math.log2(k) * 5) * (input?.nameMarked && rows.some(d => d.marked) ? CROWD : 1)
    return { pw, ph: pw * PHOTO_RATIO, r: Math.min(6, (dm.narrow ? 3.4 : 4.4) + Math.log2(k) * 0.5) }
  }
  /** Equal values stand next to each other in the list. */
  const ties = () => {
    const out: R[][] = []
    for (const d of rows) {
      const last = out[out.length - 1]
      if (last && last[0].value === d.value) last.push(d)
      else out.push([d])
    }
    return out
  }
  /** The axis, widened until whoever stands at its ends fits inside, a stack of equal values included. */
  const fitFrame = (dm: Dims) => {
    const { axis } = input as StripInput<R>, groups = ties(), { ph, pw, r } = sizes(1, dm)
    let { lo, hi } = axis
    const perRow = Math.floor(dm.W / (2 * r + 1)), photosPerRow = Math.floor(dm.W / (pw * BODY_WIDTH))
    for (let round = 0; round < 4; round++) {
      for (const [group, next] of [[groups[0], groups[1]], [groups[groups.length - 1], groups[groups.length - 2]]]) {
        const v = group[0].value, n = group.length
        const least = Math.max(ph, Math.ceil(n / perRow) * (2 * r + 1)) / 2 + 3, most = Math.max(least, Math.ceil(n / photosPerRow) * ph / 2 + 3)
        const between = next ? Math.abs(next[0].value - v) / (hi - lo) * dm.H / 2 : least
        const room = Math.min(0.4, clamp(between, least, most) / dm.H)
        if (v - lo < room * (hi - lo)) lo = (v - room * hi) / (1 - room)
        if (hi - v < room * (hi - lo)) hi = (v - room * lo) / (1 - room)
      }
    }
    if (axis.zero && axis.centered !== false) { hi = Math.max(hi, -lo); lo = -hi }
    frame = { lo, hi }
  }
  const averageLabel = (dm: Dims) => {
    const { average } = input as StripInput<R>
    // A phone gets the short form, so it hides none of the crowd.
    const text = dm.narrow ? average.short ?? `Avg ${average.text}` : `${average.label}  ${average.text}`
    return { text, w: textW(text, 11.5, 600) + 14, h: 19 }
  }

  /** Everyone's place at this zoom: the same players, zoom and size always give the same places. Photos give way until every dot has a place of its own. */
  const arrange = (dm: Dims): Layout<R> => {
    const key = `${dm.w}|${dm.h}`
    if (key === homeKey && view.k > 1) return arrangeAt(dm, view.k)
    home = new Map()
    const out = arrangeAt(dm, 1)
    home = new Map(out.items.map(({ d, x }) => [d.key, x - dm.cx]))
    homeKey = key
    return view.k > 1 ? arrangeAt(dm, view.k) : out
  }
  const arrangeAt = (dm: Dims, k: number): Layout<R> => {
    for (const share of dm.narrow ? [0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1] : [1, 0.8, 0.6]) {
      const tried = tryArrange(dm, k, share)
      if (tried.stacked === 0) return tried
    }
    return tryArrange(dm, k, 0)
  }
  /** `share`: how much of the width photos may take; the edges beyond it are for dots. */
  const tryArrange = (dm: Dims, k: number, share: number): Layout<R> & { stacked: number } => {
    const { axis, average, mark, nameMarked } = input as StripInput<R>, { pw, ph, r } = sizes(k, dm)
    const lead = (d: R) => nameMarked === true && d.marked
    // With a team to read, other names would only be in its way.
    const teamOnly = nameMarked === true && rows.some(d => d.marked)
    const w = pw * BODY_WIDTH, h = ph + 1, gap = 2 * r + 1.5
    const reach = dm.W / 2 - 2, photoReach = reach * share
    let stacked = 0
    const items: Item<R>[] = [], taken: Box[] = []
    const label = averageLabel(dm)
    taken.push({ x: dm.W / 2 - label.w - 4, y: baseY(average.value, dm) * k - label.h / 2, w: label.w + 4, h: label.h })
    const boxAt = (x: number, y: number, bw: number, bh: number): Box => ({ x: x - bw / 2, y: y - bh / 2, w: bw, h: bh })
    const isFree = (b: Box) => !taken.some(o => overlaps(b, o))
    const homeOf = (d: R) => home.get(d.key) ?? 0
    /** The free place at this height closest to where he stands zoomed out (then: to the center line), or null. */
    const findX = (d: R, y: number, bw: number, bh: number, limit: number): number | null => {
      const want = clamp(homeOf(d), bw / 2 - limit, limit - bw / 2)
      const level = taken.filter(o => o.y < y + bh / 2 && o.y + o.h > y - bh / 2)
      const side = items.length % 2 ? 1 : -1
      const options = [want, ...level.flatMap(o => [o.x - bw / 2 - 0.01, o.x + o.w + bw / 2 + 0.01])]
        .filter(x => Math.abs(x) + bw / 2 <= limit).sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || (a - b) * side)
      const x = options.find(at => !level.some(o => o.x < at + bw / 2 && o.x + o.w > at - bw / 2)) ?? null
      // Zoomed in, a player stays a dot near his place rather than show his face on the other side.
      return x !== null && bw > gap && home.has(d.key) && Math.abs(x - want) > 2.5 * w ? null : x
    }
    const put = (d: R, x: number, y: number, photo: boolean, big = false) => {
      items.push({ d, x: dm.cx + x, y, photo, big })
      taken.push(photo ? boxAt(x, y, big ? w * sizing.scale : w, big ? h * sizing.scale : h) : boxAt(x, y, gap, gap))
    }

    // Up to five from each end, and only whole values: naming some of a tie would be naming them at random.
    const named = new Set<string>()
    for (const list of [ties(), ties().reverse()]) {
      let count = 0
      for (const group of list) {
        if ((count += group.length) > NAMED) break
        group.forEach(d => named.add(d.key))
      }
    }
    const middle = axis.zero ? 0 : (frame.lo + frame.hi) / 2
    const far = (d: R) => Math.abs(d.value - middle)
    const labels: Label[] = []
    const nameIt = ({ d, x: X, y, big }: Item<R>) => {
      const size = (dm.narrow ? 11 : 12) + (big ? sizing.font() : 0), w = (big ? sizing.scale : 1) * pw * BODY_WIDTH, h = (big ? sizing.scale : 1) * ph + 1
      const x = X - dm.cx, bw = Math.max(textW(shortName(d.name), size, 700), textW(mark(d), size, 700)) + 8, bh = 2 * size + 6
      const right = { x: x + w / 2 + 1, y: y - bh / 2, w: bw, h: bh }, left = { ...right, x: x - w / 2 - 1 - bw }, under = { x: x - bw / 2, y: y + h / 2, w: bw, h: bh }, over = { ...under, y: y - h / 2 - bh }
      const spots: [Box, Label['anchor']][] = x < 0 ? [[left, 'end'], [right, 'start'], [under, 'middle'], [over, 'middle']] : [[right, 'start'], [left, 'end'], [under, 'middle'], [over, 'middle']]
      // A large player near the edge keeps his name: it slides inward under or over him.
      if (big) for (const b of [under, over]) spots.push([{ ...b, x: clamp(b.x, -reach, reach - bw) }, 'middle'])
      const spot = spots.find(([b]) => b.x >= -reach && b.x + b.w <= reach && b.y >= 0 && b.y + b.h <= dm.H * k && isFree(b))
      if (!spot) return
      taken.push(spot[0])
      labels.push({ d, box: { ...spot[0], x: spot[0].x + dm.cx }, anchor: spot[1], size })
    }

    const groups = ties(), tops = groups.map(group => baseY(group[0].value, dm) * k)
    const dots: { d: R; y: number }[] = []
    const perRow = Math.max(1, Math.floor(2 * photoReach / w)), dotsPerRow = Math.max(1, Math.floor(2 * reach / gap))
    // The very best and worst first, then the rest of both ends, each with his name; then the highlighted team; then from the outside in, toward the crowd.
    const isEnd = (group: R[]) => group.length <= NAMED && group.some(d => named.has(d.key))
    const turn = (group: R[], i: number) => (!isEnd(group) ? Number(group.some(d => d.marked)) / 2 : i === 0 || i === groups.length - 1 ? 2 : 1)
    const order = groups.map((group, i) => ({ group, i })).sort((a, b) => turn(b.group, b.i) - turn(a.group, a.i) || far(b.group[0]) - far(a.group[0]))
    // Only where the values stand apart; closer together, the bands would run into each other.
    const apart = (i: number) => (i === 0 || tops[i] - tops[i - 1] > h) && (i === groups.length - 1 || tops[i + 1] - tops[i] > h)
    const counted = groups.flatMap((group, i) => (group.length >= COUNTED && apart(i) ? [{ group, i, text: `${group.length} tied` }] : []))
    for (const { i, text } of counted) taken.push({ x: -dm.W / 2, y: tops[i] - 9, w: textW(text, 11, 700) + 12, h: 18 })
    // The highlighted team of a poster goes first, while the whole board is free.
    const placeLead = (d: R, y: number): boolean => {
      // A large player and his name take one place together, so the name is never left out and no two bands meet.
      const size = (dm.narrow ? 11 : 12) + sizing.font(), bw = Math.max(textW(shortName(d.name), size, 700), textW(mark(d), size, 700)) + 8, bh = 2 * size + 6
      // Where his own height is full, a little higher or lower: a crowded value has no free row of its own.
      const pw2 = w * sizing.scale, wide2 = pw2 + bw + 10, tall2 = h * sizing.scale + 18
      let both: number | null = null, level = y
      for (let step = 0; both === null && step < 33; step++) {
        level = clamp(y + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (tall2 / 4 + 0.5), tall2 / 2, dm.H * k - tall2 / 2)
        both = findX(d, level + 1, wide2, tall2, reach)
      }
      if (both !== null) {
        const x = both - wide2 / 2 + 4 + pw2 / 2, box = { x: x + pw2 / 2 + 1, y: level - bh / 2, w: bw, h: bh }
        items.push({ d, x: dm.cx + x, y: level, photo: true, big: true })
        taken.push(boxAt(both, level + 1, wide2, tall2))
        labels.push({ d, box: { ...box, x: box.x + dm.cx }, anchor: 'start', size })
        return true
      }
      // No room beside him: the name goes under him.
      const tall = h * sizing.scale + bh + 16, wide = Math.max(pw2, bw) + 8, at = y + (bh + 8) / 2
      const below = at + tall / 2 <= dm.H * k ? findX(d, at, wide, tall, reach) : null
      if (below !== null) {
        items.push({ d, x: dm.cx + below, y, photo: true, big: true })
        taken.push(boxAt(below, at, wide, tall))
        labels.push({ d, box: { x: below - bw / 2 + dm.cx, y: y + h * sizing.scale / 2 + 8, w: bw, h: bh }, anchor: 'middle', size })
        return true
      }
      return false
    }
    const placed = new Set<string>()
    // The largest size at which nobody stands further than half his own height from his value; failing that, the size that moves them least.
    const start = [items.length, taken.length, labels.length]
    const tryAt = (scale: number) => {
      items.length = start[0]
      taken.length = start[1]
      labels.length = start[2]
      sizing.scale = scale
      placed.clear()
      for (const { group, i } of order) for (const d of group) if (lead(d) && placeLead(d, tops[i])) placed.add(d.key)
      return Math.max(0, ...items.slice(start[0]).map(item => Math.abs(item.y - baseY(item.d.value, dm) * k)))
    }
    const tried = [] as { scale: number; moved: number }[]
    for (const scale of LEADS) {
      const moved = tryAt(scale)
      tried.push({ scale, moved })
      if (moved <= (h * scale + 18) * 0.55) break
    }
    const least = tried.reduce((a, b) => (b.moved < a.moved - 1 ? b : a))
    if (least.scale !== sizing.scale) tryAt(least.scale)
    for (const { group, i } of order) {
      const y = tops[i], end = isEnd(group)
      // Whoever gets a name stands alone, with room for it; the others of his value line up around him.
      const solo = (end ? group : group.filter(lead)).filter(d => !placed.has(d.key)), rest = end ? [] : group.filter(d => !lead(d))
      for (const d of [...solo, ...(rest.length === 1 ? rest : [])]) {
        const named = solo.includes(d)
        const big = lead(d), x = findX(d, y, big ? w * sizing.scale : w, big ? h * sizing.scale : h, named ? reach : photoReach)
        if (x === null) { dots.push({ d, y }); continue }
        put(d, x, y, true, big)
        if (named) nameIt(items[items.length - 1])
      }
      if (rest.length < 2) continue
      // Equal values: tidy rows around the value, never past halfway to the next one. As many photo rows as leave room for the rest as dots.
      const n = rest.length, half = Math.min(i > 0 ? y - tops[i - 1] : y * 2, i < groups.length - 1 ? tops[i + 1] - y : (dm.H * k - y) * 2) / 2
      const space = Math.max(2 * half, h)
      let photoRows = Math.min(Math.ceil(n / perRow), Math.floor(space / h))
      const dotRows = () => Math.ceil(Math.max(0, n - photoRows * perRow) / dotsPerRow)
      while (photoRows > 0 && photoRows * h + dotRows() * gap > space) photoRows--
      // Too tight for rows of both: one row of photos, the others as dots beside it.
      const beside = photoRows === 0 && share > 0
      if (beside) photoRows = 1
      const members = [...rest].sort((a, b) => Number(named.has(b.key)) - Number(named.has(a.key)) || Number(b.marked) - Number(a.marked))
      if (beside) members.splice(perRow).forEach(d => dots.push({ d, y }))
      let top = y - (photoRows * h + (beside ? 0 : dotRows() * gap)) / 2
      for (let from = 0, row = 0; from < members.length; row++) {
        const photo = row < photoRows, line = members.slice(from, from + (photo ? perRow : dotsPerRow)), cell = photo ? w : gap, tall = photo ? h : gap
        line.sort((a, b) => homeOf(a) - homeOf(b))
        const at = top + tall / 2, xs = line.map((_, j) => (j - (line.length - 1) / 2) * cell)
        from += line.length
        top += tall
        const whole = isFree({ x: xs[0] - cell / 2 + 0.1, y: at - tall / 2 + 0.1, w: line.length * cell - 0.2, h: tall - 0.2 })
        line.forEach((d, j) => {
          const x = whole ? xs[j] : photo ? findX(d, at, w, h, photoReach) : null
          if (x === null) dots.push({ d, y: at })
          else put(d, x, at, photo)
        })
      }
    }
    // The rest are dots: in the gaps and beside the photos, a little higher or lower only where a height is full.
    for (const { d, y } of dots) {
      let x: number | null = null, at = y
      for (let step = 0; x === null && step < 16; step++) {
        at = clamp(y + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * gap / 2, gap / 2, dm.H * k - gap / 2)
        x = findX(d, at, gap, gap, reach)
      }
      if (x === null) stacked++
      put(d, x ?? 0, x === null ? y : at, false)
    }
    // Wherever room is left after all, the dot becomes a photo.
    for (const item of [...items].sort((a, b) => far(b.d) - far(a.d))) {
      if (item.photo) continue
      const own = taken.findIndex(o => o.w === gap && Math.abs(o.x + gap / 2 - item.x + dm.cx) < 0.01 && Math.abs(o.y + gap / 2 - item.y) < 0.01)
      const [box] = taken.splice(own, 1), y = baseY(item.d.value, dm) * k
      const x = y - h / 2 < 0 || y + h / 2 > dm.H * k ? null : findX(item.d, y, w, h, reach)
      if (x === null) { taken.push(box); continue }
      Object.assign(item, { x: dm.cx + x, y, photo: true })
      taken.push(boxAt(x, y, w, h))
    }
    const has = new Set(labels.map(l => l.d.key))
    for (const item of [...items].sort((a, b) => Number(named.has(b.d.key)) - Number(named.has(a.d.key)) || Number(lead(b.d)) - Number(lead(a.d)) || far(b.d) - far(a.d))) {
      // Zoomed in there is room to read more, so everyone with room for a name gets one.
      if (item.photo && !has.has(item.d.key) && ((k > 1 && !teamOnly) || lead(item.d) || named.has(item.d.key))) nameIt(item)
    }
    // Lower rows in front, so a head covers the shoulders above it.
    items.sort((a, b) => a.y - b.y)
    const crowds = counted.map(({ group, i, text }): Crowd => {
      const keys = new Set(group.map(d => d.key)), own = items.filter(({ d }) => keys.has(d.key)), edge = (o: Item<R>) => (o.photo ? h : gap) / 2 + 1
      const top = Math.min(...own.map(o => o.y - edge(o))), bottom = Math.max(...own.map(o => o.y + edge(o)))
      return { text, y: tops[i], top: i > 0 ? Math.max(top, (tops[i] + tops[i - 1]) / 2 + 1) : top, bottom: i < groups.length - 1 ? Math.min(bottom, (tops[i] + tops[i + 1]) / 2 - 1) : bottom }
    })
    return { items, labels, crowds, pw, ph, r, stacked, dim: teamOnly }
  }

  const back = el('g', {}, svg), plot = el('g', {}, svg), players = el('g', {}, plot), front = el('g', { 'pointer-events': 'none' }, plot)
  const clip = el('rect', {}, el('clipPath', { id: clipId }, el('defs', {}, svg)))
  plot.setAttribute('clip-path', `url(#${clipId})`)

  function render() {
    if (!input) return
    const dm = dims()
    if (dm.W <= 0 || dm.H <= 0) return
    fitFrame(dm)
    view.ty = clamp(view.ty, dm.H - dm.H * view.k, 0)
    const style = getComputedStyle(svg)
    const [ink, muted, grid, halo, hot, cold, neutral, blue, hotInk, coldInk, markInk, startedInk, benchInk] = VARS.map(name => style.getPropertyValue(name).trim())
    const { axis, average, selected, mark, pin } = input
    const right = dm.l + dm.W, bottom = dm.t + dm.H
    svg.setAttribute('viewBox', `0 0 ${dm.w} ${dm.h}`)
    svg.classList.toggle('nm-zoomed', view.k > 1)
    for (const [name, v] of [['x', dm.l], ['y', dm.t], ['width', dm.W], ['height', dm.H]] as const) clip.setAttribute(name, String(v))

    // The axis and the lines, behind everyone.
    back.replaceChildren()
    if (axis.zero) {
      const y = clamp(sy(0, dm), dm.t, bottom)
      el('rect', { x: dm.l, y: dm.t, width: dm.W, height: y - dm.t, fill: hot, opacity: 0.06 }, back)
      el('rect', { x: dm.l, y, width: dm.W, height: bottom - y, fill: cold, opacity: 0.06 }, back)
    }
    el('text', { x: 12, y: dm.narrow ? 19 : 23, 'font-size': 13, 'font-weight': 700, fill: ink }, back, axis.title)
    const ends = [valueAt(dm.t, dm), valueAt(bottom, dm)], { ticks, step } = niceTicks(Math.min(...ends), Math.max(...ends), 7, axis.minStep)
    for (const v of ticks) {
      // The room left under zero gets no number, unless the stat itself goes negative.
      if (v < -1e-9 && !axis.zero) continue
      const y = sy(v, dm), strong = axis.zero && v === 0
      el('line', { x1: dm.l, x2: right, y1: y, y2: y, stroke: strong ? ink : grid, 'stroke-width': strong ? 1.6 : 1 }, back)
      if (y > dm.t + 3 && y < bottom + 3) el('text', { x: dm.l - 8, y: y + 4, 'text-anchor': 'end', 'font-size': 12, 'font-weight': strong ? 700 : 400, fill: strong ? ink : muted }, back, axis.tick(v, step))
    }
    const avgY = sy(average.value, dm)
    if (avgY >= dm.t && avgY <= bottom) {
      const { text, w, h } = averageLabel(dm)
      el('line', { x1: dm.l, x2: right, y1: avgY, y2: avgY, stroke: blue, 'stroke-width': 1.4, 'stroke-dasharray': '6 5' }, back)
      el('rect', { x: right - w, y: avgY - h / 2, width: w, height: h, rx: 7, fill: halo, stroke: blue, 'stroke-width': 1 }, back)
      el('text', { x: right - w / 2, y: avgY + 4, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 600, fill: ink }, back, text)
    }

    const inkOf = (d: StripDot) => (d.z === 0 ? ink : d.z > 0 ? hotInk : coldInk)
    const words = (parent: Element, x: number, y: number, anchor: string, size: number, name: string, value: string, d: StripDot) => {
      const look = { x, 'text-anchor': anchor, 'font-size': size, stroke: halo, 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke', 'pointer-events': 'none' }
      el('text', { ...look, y, 'font-weight': d.marked && input?.nameMarked ? 700 : 600, fill: ink }, parent, name)
      el('text', { ...look, y: y + size + 1.5, 'font-weight': 700, fill: inkOf(d) }, parent, value)
    }
    const marker = (parent: Element, d: StripDot, x: number, y: number, photoW: number | null, photoH: number, r: number) => {
      const look = { 'pointer-events': 'none', 'data-marked': '' }
      if (photoW === null) {
        el('circle', { cx: x, cy: y, r: r + 2.6, fill: 'none', stroke: markInk, 'stroke-width': 2.2, ...look }, parent)
        if (d.lineup) el('rect', { x: x - 2.8, y: y + r + 1.4, width: 5.6, height: 2.6, rx: 1.3, fill: d.lineup === 'started' ? startedInk : benchInk, stroke: markInk, 'stroke-width': 1.2, 'pointer-events': 'none', 'data-lineup': d.lineup }, parent)
        return
      }
      const heavy = input?.nameMarked === true, w = photoW * BODY_WIDTH, h = heavy ? 8 : clamp(photoW * 0.13, 5.5, 8)
      if (heavy) {
        // Under the photo, never over the face: the highlight's line with a green middle for a starter, a plain gray one for the bench.
        const bench = d.lineup === 'bench', top = y + photoH / 2 - 2
        el('rect', { x: x - w / 2, y: top, width: w, height: h, rx: h / 2, fill: bench ? benchInk : markInk, stroke: halo, 'stroke-width': 1.2, ...look, 'data-lineup': d.lineup ?? undefined }, parent)
        if (d.lineup === 'started') el('rect', { x: x - w * 0.24, y: top + 1.5, width: w * 0.48, height: h - 3, rx: h / 2 - 1.5, fill: startedInk, 'pointer-events': 'none' }, parent)
        return
      }
      el('rect', { x: x - w / 2, y: y + photoH / 2 - h / 2, width: w, height: h, rx: h / 2, fill: markInk, stroke: halo, 'stroke-width': 1.2, ...look }, parent)
      if (d.lineup) el('rect', { x: x - w * 0.14, y: y + photoH / 2 - h / 2 + 1, width: w * 0.28, height: h - 2, rx: h / 2 - 1, fill: d.lineup === 'started' ? startedInk : benchInk, 'pointer-events': 'none', 'data-lineup': d.lineup }, parent)
    }
    // Panning only slides the players; they are laid out again when the zoom, the size, the data or the theme changes.
    const key = [view.k, dm.w, dm.h, badPhotos.size, ink].join('|')
    if (key !== layoutKey) {
      layoutKey = key
      layout = arrange(dm)
      players.replaceChildren()
      const { pw, ph, r } = layout
      for (const { text, y, top, bottom: end } of layout.crowds) {
        el('rect', { x: dm.l, y: top, width: dm.W, height: Math.max(0, end - top), rx: 6, fill: neutral, opacity: 0.13 }, players)
        el('text', { x: dm.l + 6, y: y + 4, 'font-size': 11, 'font-weight': 700, fill: muted }, players, text)
      }
      // A poster's highlighted players stand on a band of the highlight's color, wide enough for the name: full for a starter, an outline for the bench.
      for (const { d, x, y, big } of layout.items) {
        if (!big) continue
        const name = layout.labels.find(l => l.d.key === d.key)?.box, w = pw * sizing.scale * BODY_WIDTH, h = ph * sizing.scale
        const left = Math.min(x - w / 2, name?.x ?? Infinity) - 4, top = Math.min(y - h / 2, (name?.y ?? Infinity)) - 3
        const end = Math.max(x + w / 2, name ? name.x + name.w : -Infinity) + 4, low = Math.max(y + h / 2 + 7, name ? name.y + name.h : -Infinity) + 2
        const bench = d.lineup === 'bench'
        el('rect', { x: left, y: top, width: end - left, height: low - top, rx: 9, fill: markInk, 'fill-opacity': bench ? 0.1 : 0.36, stroke: bench ? markInk : halo, 'stroke-width': 1.6, 'stroke-dasharray': bench ? '5 4' : undefined, 'data-band': d.lineup ?? '', 'data-moved': Math.round(Math.abs(y - baseY(d.value, dm) * view.k)) }, players)
      }
      for (const { d, x, y, photo, big } of layout.items) {
        const face = photo && d.image !== null && !badPhotos.has(d.image) ? d.image : null
        if (face) {
          const img = photoOf(face), s = big ? sizing.scale : 1
          for (const [name, v] of [['x', x - pw * s / 2], ['y', y - ph * s / 2], ['width', pw * s], ['height', ph * s]] as const) img.setAttribute(name, v.toFixed(1))
          // The rest of the night steps back, so the team reads first.
          img.setAttribute('opacity', layout.dim && !d.marked ? '0.62' : '1')
          players.appendChild(img)
        }
        // Every player has a point here; under a photo it only catches the pointer.
        el('circle', face ? { cx: x.toFixed(1), cy: y.toFixed(1), r: ph / 2, fill: 'transparent', 'data-key': d.key } : {
          cx: x.toFixed(1), cy: y.toFixed(1), r, fill: neutral,
          stroke: halo, 'stroke-width': 0.8, 'data-key': d.key,
        }, players)
      }
      // On top, so the head in the row below does not hide it.
      for (const { d, x, y, photo, big } of layout.items) if (d.marked) marker(players, d, x, y, photo && d.image !== null && !badPhotos.has(d.image) ? pw * (big ? sizing.scale : 1) : null, ph * (big ? sizing.scale : 1), r)
      for (const { d, box, anchor, size } of layout.labels) {
        const x = anchor === 'middle' ? box.x + box.w / 2 : anchor === 'start' ? box.x + 3 : box.x + box.w - 3
        words(el('g', { 'data-name': d.key }, players), x, box.y + size + 1, anchor, size, shortName(d.name), mark(d as R), d)
      }
    }
    // A pinned player's card carries his name already.
    players.querySelectorAll<SVGGElement>('[data-name]').forEach(g => { g.style.display = selected.has(g.dataset.name as string) ? 'none' : '' })
    players.setAttribute('transform', `translate(0 ${(dm.t + view.ty).toFixed(1)})`)

    // Pinned and hovered players come forward: a bigger photo, and for pins the name on a small card.
    front.replaceChildren()
    const cards: Box[] = [], pinned: { d: R; face: Box }[] = []
    for (const item of [...layout.items.filter(({ d }) => selected.has(d.key) && d.key !== hover), ...layout.items.filter(({ d }) => d.key === hover)]) {
      const { d, x } = item, y = item.y + dm.t + view.ty
      if (y < dm.t - layout.ph || y > bottom + layout.ph) continue
      const pw = Math.max(layout.pw * 1.4, 56), ph = pw * PHOTO_RATIO, face = d.image !== null && !badPhotos.has(d.image)
      const h = face ? ph : 2 * layout.r + 6, up = clamp(y - h / 2, dm.t + 1, bottom - h - 1)
      if (selected.has(d.key)) pinned.push({ d, face: { x: x - (face ? pw * BODY_WIDTH : h) / 2, y: up, w: face ? pw * BODY_WIDTH : h, h: h + (d.marked ? 6 : 0) } })
      if (face) el('image', { href: d.image as string, x: x - pw / 2, y: up, width: pw, height: ph, preserveAspectRatio: 'xMidYMax meet' }, front)
      else el('circle', { cx: x, cy: y, r: layout.r + 2.5, fill: neutral, stroke: ink, 'stroke-width': 2 }, front)
      if (d.marked) marker(front, d, x, face ? up + ph / 2 : y, face ? pw : null, ph, layout.r + 2.5)
    }
    // The names go on top, each beside its player where it hides no other pinned one.
    for (const { d, face } of pinned) {
      const text = pin(d), w = Math.max(textW(d.name, 12, 600), textW(text, 12, 700)) + 14, h = 33
      const mid = face.x + face.w / 2, inside = (x: number) => clamp(x, dm.l + 1, right - w - 1)
      const spots = [face.y + face.h, face.y - h].flatMap(y => [mid - w / 2, mid - w, mid].map(x => ({ x: inside(x), y, w, h })))
      spots.splice(1, 0, { x: face.x + face.w, y: face.y + (face.h - h) / 2, w, h }, { x: face.x - w, y: face.y + (face.h - h) / 2, w, h })
      const fits = spots.filter(b => b.x >= dm.l && b.x + b.w <= right && b.y >= dm.t && b.y + b.h <= bottom)
      const card = fits.find(b => ![...cards, ...pinned.map(o => o.face)].some(o => overlaps(b, o))) ?? fits.find(b => !cards.some(o => overlaps(b, o))) ?? fits[0]
      if (!card) continue
      cards.push(card)
      el('rect', { x: card.x, y: card.y, width: w, height: h, rx: 8, fill: halo, stroke: ink, 'stroke-width': 1.2 }, front)
      words(front, card.x + w / 2, card.y + 14, 'middle', 12, d.name, text, d)
    }
    callbacks.onZoom(view.k)
  }

  let raf = 0
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render() }) }

  function showTip(key: string) {
    const item = layout.items.find(o => o.d.key === key), dm = dims()
    if (!item || !input) return
    const { d, x: X } = item, Y = item.y + dm.t + view.ty
    if (Y < dm.t || Y > dm.t + dm.H) { hideTip(); return }
    const lines = input.tipRows(d).map(r => `<div class="sm-tip-r"><span>${esc(r.k)}</span><span${r.good === undefined ? '' : ` class="${r.good ? 'sm-tip-pos' : 'sm-tip-neg'}"`}>${esc(r.v)}</span></div>`)
    const photo = d.image && !badPhotos.has(d.image) ? `<img src="${esc(d.image)}" alt="">` : ''
    const lineup = input.tipLineup(d), light = lineup ? `<div class="nm-tip-lineup"><i class="${lineup.dot}"></i>${esc(lineup.label)}</div>` : ''
    // The table's scale: plain within half a z-score of average, strongest at 3.
    const heat = (z: number | null) => (z === null || Math.abs(z) < 0.5 ? '' : ` style="background:color-mix(in srgb, var(--nm-${z > 0 ? 'good' : 'bad'}) ${Math.round(8 + 22 * Math.min(1, (Math.abs(z) - 0.5) / 2.5))}%, var(--nm-soft))"`)
    const cells = input.tipCells(d).map(({ k, v, z, on }) => `<div${on ? ' class="nm-tip-on"' : ''}${heat(z)}><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')
    tip.innerHTML = `<div class="nm-tip-head">${photo}<div><div class="sm-tip-n">${esc(d.name)}</div><div class="sm-tip-sub">${esc(input.tipSub(d))}</div>${light}</div></div>${lines.join('')}<div class="nm-tip-cells">${cells}</div>`
    tip.classList.toggle('nm-tip-docked', dm.narrow)
    tip.hidden = false
    // Beside him; on a phone in a corner away from him.
    const top0 = svg.getBoundingClientRect().top - (svg.parentElement as HTMLElement).getBoundingClientRect().top, w = tip.offsetWidth, h = tip.offsetHeight
    const aside = layout.pw * 0.7 + 14, x = dm.narrow ? (X > dm.cx ? 8 : dm.w - 8 - w) : X + aside + w > dm.w - 8 ? X - aside - w : X + aside
    const y = dm.narrow ? (Y < dm.t + dm.H / 2 ? dm.h - 8 - h : 8) : Y - h / 2
    tip.style.left = `${clamp(x, 8, Math.max(8, dm.w - 8 - w))}px`
    tip.style.top = `${top0 + clamp(y, 8, Math.max(8, dm.h - 8 - h))}px`
  }
  function hideTip() { tip.hidden = true }

  function zoomAt(y: number, factor: number) {
    const k = clamp(view.k * factor, 1, MAX_ZOOM), at = y - dims().t
    view.ty = at - (at - view.ty) * (k / view.k)
    view.k = k
    hideTip()
    schedule()
  }
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = svg.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  /** The closest player within reach. */
  const pick = (e: PointerEvent): string | null => {
    const [x, y] = local(e), dm = dims()
    if (y < dm.t || y > dm.t + dm.H) return null
    let best: string | null = null, reach = Math.max(e.pointerType === 'mouse' ? REACH.mouse : REACH.touch, layout.pw * 0.45)
    for (const item of layout.items) {
      const dist = Math.hypot(item.x - x, item.y + dm.t + view.ty - y)
      if (dist < reach) { best = item.d.key; reach = dist }
    }
    return best
  }

  // The wheel scrolls the page; with Ctrl or Cmd it zooms. A trackpad pinch arrives as a wheel with Ctrl.
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    zoomAt(local(e)[1], Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.008 : 0.0016)))
  }

  const pointers = new Map<number, [number, number]>()
  let drag: { y: number; ty: number; key: string | null } | null = null
  let pinch: { d: number; k: number } | null = null
  let moved = false
  let lastTap = { at: -Infinity, x: 0, y: 0 }
  const spread = () => {
    const [a, b] = [...pointers.values()]
    return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), y: (a[1] + b[1]) / 2 }
  }
  const endDrag = () => { drag = null; svg.classList.remove('nm-dragging') }
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try {
      svg.setPointerCapture(e.pointerId)
    } catch {
      // The pointer is already gone; capture is optional.
    }
    pointers.set(e.pointerId, local(e))
    if (pointers.size === 1) {
      moved = false
      drag = { y: e.clientY, ty: view.ty, key: pick(e) }
    } else if (pointers.size === 2) {
      moved = true
      pinch = { d: spread().d, k: view.k }
      endDrag()
    }
  }
  const onMove = (e: PointerEvent) => {
    // A mouse moving with no button down was released where we did not hear about it.
    if (e.pointerType === 'mouse' && e.buttons === 0 && drag) { pointers.clear(); endDrag() }
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, local(e))
    if (pinch && pointers.size === 2) {
      const { d, y } = spread()
      zoomAt(y, pinch.k * d / pinch.d / view.k)
    } else if (drag) {
      const dy = e.clientY - drag.y
      if (Math.abs(dy) > 4 && !moved) { moved = true; hideTip(); if (view.k > 1) svg.classList.add('nm-dragging') }
      if (moved && view.k > 1) { view.ty = drag.ty + dy; schedule() }
    } else if (e.pointerType === 'mouse') {
      const key = pick(e)
      if (key !== hover) { hover = key; schedule() }
      if (key !== null) showTip(key)
      else hideTip()
    }
  }
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinch = null
    if (pointers.size > 0) return
    const tap = drag
    endDrag()
    // A cancelled pointer is the browser taking the finger to scroll the page, not a tap.
    if (!tap || moved || e.type === 'pointercancel') return
    const touch = e.pointerType !== 'mouse', [x, y] = local(e)
    if (tap.key !== null) {
      const { key } = tap, unpins = input?.selected.has(key) === true
      callbacks.onToggle(key)
      if (unpins) hideTip()
      else if (touch) requestAnimationFrame(() => showTip(key))
      return
    }
    hideTip()
    if (touch && e.timeStamp - lastTap.at < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
      lastTap.at = -Infinity
      zoomAt(y, 2)
    } else if (touch) lastTap = { at: e.timeStamp, x, y }
  }
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && !drag) { hover = null; hideTip(); schedule() }
  }
  // Touch has its own double tap above, and browsers may also report it as a double click.
  const onDouble = (e: MouseEvent) => {
    if ((e as PointerEvent).pointerType !== 'touch' && !window.matchMedia?.('(pointer: coarse)').matches) zoomAt(local(e)[1], 2)
  }
  // Two fingers always belong to the chart; one scrolls the page until the chart is zoomed in.
  const onTouch = (e: TouchEvent) => { if ((e.touches.length > 1 || view.k > 1) && e.cancelable) e.preventDefault() }
  // A tooltip opened by a tap, tile or search has no mouse leaving it.
  const onOutside = (e: Event) => { if (!tip.hidden && !svg.contains(e.target as Node)) hideTip() }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip() }

  const listeners = new AbortController(), { signal } = listeners
  svg.addEventListener('wheel', onWheel, { passive: false, signal })
  svg.addEventListener('pointerdown', onDown, { signal })
  svg.addEventListener('pointermove', onMove, { signal })
  svg.addEventListener('pointerup', onUp, { signal })
  svg.addEventListener('pointercancel', onUp, { signal })
  svg.addEventListener('pointerleave', onLeave, { signal })
  svg.addEventListener('dblclick', onDouble, { signal })
  svg.addEventListener('touchmove', onTouch, { passive: false, signal })
  document.addEventListener('pointerdown', onOutside, { signal })
  document.addEventListener('keydown', onKey, { signal })
  const resizes = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { hideTip(); schedule() }) : null
  resizes?.observe(svg)
  // The site's dark mode is a class on <html>.
  const themes = new MutationObserver(schedule)
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

  const resetView = () => { view.k = 1; view.ty = 0; hover = null; hideTip() }
  return {
    update(next, reset) {
      input = next
      if (rows !== next.rows) layoutKey = homeKey = ''
      rows = next.rows
      if (reset) resetView()
      render()
    },
    focus(key) {
      const d = rows.find(o => o.key === key)
      if (!d) return
      const dm = dims()
      view.k = Math.max(view.k, FOCUS_ZOOM)
      view.ty = dm.H / 2 - baseY(d.value, dm) * view.k
      render()
      showTip(key)
    },
    zoomBy(factor) {
      const dm = dims()
      zoomAt(dm.t + dm.H / 2, factor)
    },
    reset() { resetView(); render() },
    destroy() {
      cancelAnimationFrame(raf)
      listeners.abort()
      resizes?.disconnect()
      themes.disconnect()
      svg.replaceChildren()
    },
  }
}
