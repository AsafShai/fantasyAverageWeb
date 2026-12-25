import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import { flushSync } from 'react-dom'

/** Shorter tables are drawn whole. */
const MIN_ROWS = 100
/** Drawn before anything has been measured. */
const FIRST = 40

/** Measured heights by row, the height assumed for a row not drawn yet, and the width they were measured at. */
class Heights {
  private rows = new Map<string, number>()
  private guess = 0
  private width = 0
  private kept = false
  of(key: string) {
    return this.rows.get(key) ?? this.guess
  }
  get usual() {
    return this.guess
  }
  /** True when this is news. */
  set(key: string, height: number) {
    if (Math.abs((this.rows.get(key) ?? -1) - height) <= 0.5) return false
    this.rows.set(key, height)
    return true
  }
  /**
   * The average of the drawn rows. Follows what they show (data that arrives late, a new view) while nothing
   * above them is left out; `final` once scrolled down, as a guess that moved would move the rows on screen.
   */
  assume(seen: number[], final: boolean) {
    if (!final) this.kept = false
    if (this.kept || !seen.length) return
    this.guess = seen.reduce((a, b) => a + b, 0) / seen.length
    this.kept = final
  }
  /** Another width wraps the text differently: what was measured no longer holds. */
  at(width: number) {
    if (this.width && this.width !== width) {
      this.rows.clear()
      this.guess = 0
      this.kept = false
    }
    this.width = width
  }
}

interface Options<R> {
  rowKey: (row: R, index: number) => string
  /** What each column shows for a row, as text; a cell that can be drawn two ways (with a badge or without) has one for
   *  each. Without it every row is drawn. Keep it memoised. */
  texts?: readonly ((row: R) => string)[]
  /** The row has an opened panel under it. It stays drawn, so what was set in the panel is kept. */
  isOpen?: (row: R) => boolean
}

export type RowPart = { index: number } | { space: number; row: number; id: string }

const order = <R,>(rows: readonly R[], rowKey: (row: R, index: number) => string) => rows.map(rowKey).join('\n')

/** The row of each column that needs the most width: by its whole text, and by its longest word (what is left when cells wrap). */
function widestRows<R>(rows: readonly R[], texts: readonly ((row: R) => string)[], table: Element): number[] {
  const ctx = document.createElement('canvas').getContext('2d')
  const { fontFamily, fontVariantNumeric } = getComputedStyle(table)
  if (ctx) ctx.font = `600 14px ${fontFamily || 'sans-serif'}`
  // Figures of one width all measure as 0 does.
  const tabular = fontVariantNumeric?.includes('tabular')
  const known = new Map<string, number>()
  const width = (text: string) => {
    const s = tabular ? text.replace(/\d/g, '0') : text
    let w = known.get(s)
    if (w === undefined) known.set(s, (w = ctx?.measureText(s).width ?? s.length))
    return w
  }
  const found = new Set<number>()
  for (const text of texts) {
    let whole = 0, word = 0, wholeAt = 0, wordAt = 0
    rows.forEach((row, i) => {
      const s = text(row)
      const w = width(s)
      if (w > whole) { whole = w; wholeAt = i }
      for (const part of s.split(' ')) {
        const p = width(part)
        if (p > word) { word = p; wordAt = i }
      }
    })
    found.add(wholeAt).add(wordAt)
  }
  return [...found]
}

type Held = { rows: readonly unknown[]; at: Map<Element, number> }

/**
 * For a browser without scroll anchoring (Safari): when rows above the screen turn out taller or shorter than
 * the room left for them, scrolls by the difference, so the rows on screen stay put. `held` is where the rows
 * of the same list were at the last draw. Returns how far it scrolled.
 */
function holdStill(body: HTMLElement, rows: readonly unknown[], held: { current: Held | null }) {
  const box = body.parentElement?.parentElement
  if (!box || typeof CSS === 'undefined' || !CSS.supports || CSS.supports('overflow-anchor', 'none')) return 0
  const origin = body.getBoundingClientRect().top
  const start = box.getBoundingClientRect().top - origin
  const before = held.current?.rows === rows ? held.current.at : null
  const at = new Map<Element, number>()
  let moved: number | undefined
  for (const tr of body.querySelectorAll(':scope > tr:not([data-gap])')) {
    const top = tr.getBoundingClientRect().top - origin
    at.set(tr, top)
    // By the first row that was on screen.
    const was = before?.get(tr)
    if (moved === undefined && was !== undefined && was >= start && was < start + box.clientHeight) moved = top - was
  }
  held.current = { rows, at }
  if (!moved || Math.abs(moved) < 1) return 0
  box.scrollTop += moved
  return moved
}

/**
 * Draws only the rows near the screen of a long table that scrolls inside its own box (the table's parent),
 * with empty space for the rest. Rows may differ in height: each is measured once drawn. The `samples` rows
 * go at the end of the body, collapsed, so the columns are as wide as with every row. Where nothing can be
 * measured (tests without a layout) and while printing, every row is drawn; also from the browser's find
 * shortcut until the list changes, as find sees only what is drawn.
 */
export function useRowWindow<R>(rows: readonly R[], { rowKey, texts, isOpen }: Options<R>) {
  const [body, setBody] = useState<HTMLTableSectionElement | null>(null)
  const [store] = useState(() => new Heights())
  const [range, setRange] = useState<{ from: number; to: number } | null>(null)
  const [, setMeasured] = useState(0)
  const [cannot, setCannot] = useState(() => typeof ResizeObserver === 'undefined')
  const [printing, setPrinting] = useState(false)
  const [focused, setFocused] = useState<string | null>(null)
  /** The list that find was opened on. */
  const [found, setFound] = useState<string | null>(null)
  const scrolled = useRef<{ at: number; way: number } | null>(null)
  const held = useRef<Held | null>(null)

  const long = !!texts && rows.length > MIN_ROWS
  if (found !== null && found !== order(rows, rowKey)) setFound(null)
  const on = long && !cannot && !printing && found === null
  // Not before the first measurement: where there is none to have, there is no canvas either.
  const measured = range !== null
  const samples = useMemo(() => (on && measured && texts && body ? widestRows(rows, texts, body) : []), [on, measured, rows, texts, body])

  /** Moves the drawn range when the screen gets close to its edge. */
  const follow = useCallback(() => {
    const box = body?.parentElement?.parentElement
    if (!body || !box) return
    const size = box.clientHeight
    if (!size) return setCannot(true)
    const start = box.getBoundingClientRect().top - body.getBoundingClientRect().top
    // By scrollTop, which a change of layout alone leaves be. Steps of a few px are added up.
    const top = box.scrollTop
    const last = scrolled.current
    const moved = !last || Math.abs(top - last.at) > 4
    const way = !top || !last ? 0 : moved ? Math.sign(top - last.at) : last.way
    scrolled.current = { at: moved ? top : last.at, way }
    // Five screens besides the one seen, most of them where the scroll is heading, moved while there is still
    // one less than that to spare: a hard flick stays on drawn rows.
    const above = 2.5 - way * 1.5, below = 2.5 + way * 1.5
    setRange(r => (r && start - size * (above - 1) >= r.from && start + size * below <= r.to ? r : { from: start - size * above, to: start + size * (below + 1) }))
  }, [body])

  const measure = () => {
    if (!body) return
    let changed = false
    const seen: number[] = []
    for (const tr of body.querySelectorAll<HTMLTableRowElement>(':scope > tr[data-row]')) {
      const i = Number(tr.dataset.row)
      if (i >= rows.length) continue
      let height = tr.getBoundingClientRect().height
      if (!height) return setCannot(true)
      const next = tr.nextElementSibling as HTMLElement | null
      if (next && !next.dataset.row && !next.dataset.gap) height += next.getBoundingClientRect().height
      seen.push(height)
      changed = store.set(rowKey(rows[i], i), height) || changed
    }
    store.assume(seen, !!range && range.from > 0)
    if (changed) setMeasured(n => n + 1)
  }

  const latest = useRef(measure)
  useLayoutEffect(() => {
    latest.current = measure
    if (long && body) {
      const moved = holdStill(body, rows, held)
      // Not a scroll of the user's: it says nothing about which way they are going.
      if (scrolled.current) scrolled.current.at += moved
    }
    if (!on) return
    // Measuring what was just drawn, before it is painted, is what a layout effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    measure()
    follow()
  })

  useEffect(() => {
    const box = body?.parentElement?.parentElement
    if (!on || !body || !box) return
    const sizes = new ResizeObserver(() => {
      store.at(box.clientWidth)
      latest.current()
    })
    sizes.observe(box)
    sizes.observe(body)
    box.addEventListener('scroll', follow, { passive: true })
    return () => {
      sizes.disconnect()
      box.removeEventListener('scroll', follow)
    }
  }, [on, body, follow, store])

  useEffect(() => {
    if (!long) return
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [long])

  useEffect(() => {
    if (!long) return
    const find = (e: KeyboardEvent) => {
      // The key's place too: a Hebrew layout does not type "f" there.
      const shortcut = e.key === 'F3' || ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyF' || e.key === 'f'))
      // Drawn before the browser starts looking.
      if (shortcut) flushSync(() => setFound(order(rows, rowKey)))
    }
    window.addEventListener('keydown', find, true)
    return () => window.removeEventListener('keydown', find, true)
  }, [long, rows, rowKey])

  const parts: RowPart[] = []
  // Screen readers are told each row's place; an opened panel is a row of its own.
  const place: number[] = []
  let opened = 0
  if (!on) rows.forEach((_, index) => parts.push({ index }))
  else {
    const keys = rows.map(rowKey)
    const at = focused === null ? -1 : keys.indexOf(focused)
    let y = 0
    let space = 0
    rows.forEach((row, i) => {
      place[i] = i + 2 + opened
      const open = isOpen?.(row) ?? false
      if (open) opened++
      const height = store.of(keys[i])
      // The first and last rows, and the ones next to the focus, stay for Tab and Shift+Tab to land on.
      const drawn = open || i === 0 || i === rows.length - 1 || (at >= 0 && Math.abs(i - at) <= 1)
        || (range ? y + height > range.from && y < range.to : i < FIRST)
      y += height
      if (!drawn) {
        space += height
        return
      }
      if (space) parts.push({ space, row: store.usual, id: `gap-${keys[i]}` })
      space = 0
      parts.push({ index: i })
    })
  }

  return {
    parts,
    samples,
    tableProps: on ? { 'aria-rowcount': rows.length + 1 + opened } : undefined,
    bodyProps: {
      ref: setBody,
      onFocus: on
        ? (e: FocusEvent) => {
            let tr: Element | null = e.target.closest('tr')
            while (tr && !(tr as HTMLElement).dataset.row) tr = tr.previousElementSibling
            const i = Number((tr as HTMLElement | null)?.dataset.row)
            if (rows[i] !== undefined) setFocused(rowKey(rows[i], i))
          }
        : undefined,
    },
    rowProps: (index: number) => (on ? { 'data-row': index, 'aria-rowindex': place[index] } : undefined),
  }
}
