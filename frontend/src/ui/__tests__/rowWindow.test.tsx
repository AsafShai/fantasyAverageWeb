import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataTable, type Column } from '../DataTable'

interface Row { id: number; name: string }
const ROWS: Row[] = Array.from({ length: 500 }, (_, i) => ({ id: i, name: i === 321 ? 'The longest name of them all' : `P${i}` }))
const COLUMNS: Column<Row>[] = [{ key: 'name', header: 'Name', pinned: true, cell: r => r.name }]
const TEXTS = [(r: Row) => r.name]
/** Every third row is taller. */
const heightOf = (i: number) => (i % 3 === 0 ? 60 : 40)
const BOX = 600

function table(rows = ROWS, open = -1) {
  return (
    <DataTable
      caption="Players"
      columns={COLUMNS}
      rows={rows}
      rowKey={r => String(r.id)}
      maxHeight={BOX}
      windowTexts={TEXTS}
      isOpen={r => r.id === open}
      renderAfterRow={r => (r.id === open ? <tr><td>Panel of {r.name}</td></tr> : null)}
    />
  )
}

const drawn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('tbody tr[data-row]')].map(tr => Number(tr.dataset.row))
const gaps = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('tbody tr[data-gap] > td[style*="height"]')].reduce((a, td) => a + parseFloat(td.style.height), 0)

describe('a long table without a layout', () => {
  it('draws every row', () => {
    const { container } = render(table())
    expect(screen.getAllByRole('rowheader')).toHaveLength(500)
    expect(container.querySelector('[data-gap]')).toBeNull()
  })
})

describe('a long table', () => {
  let scrolled = 0
  beforeEach(() => {
    scrolled = 0
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(BOX)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const row = (this as HTMLElement).dataset.row
      return { top: this.tagName === 'TBODY' ? -scrolled : 0, height: row === undefined ? 50 : heightOf(Number(row)) } as DOMRect
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const scrollTo = (root: HTMLElement, y: number) => {
    scrolled = y
    const box = root.querySelector('.mr-tw')!
    box.scrollTop = y
    fireEvent.scroll(box)
  }

  it('draws the rows near the screen and leaves the room of the rest', () => {
    const { container } = render(table())
    const rows = drawn(container)
    expect(rows.length).toBeLessThan(100)
    // The first screen is all there, and the last row for Shift+Tab.
    expect(rows.slice(0, 12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(rows.at(-1)).toBe(499)
    const all = ROWS.reduce((a, _, i) => a + heightOf(i), 0)
    const room = gaps(container) + rows.reduce((a, i) => a + heightOf(i), 0)
    expect(Math.abs(room - all)).toBeLessThan(all * 0.2)
  })

  it('draws the rows scrolled to', () => {
    const { container } = render(table())
    scrollTo(container, 12000)
    const rows = drawn(container)
    expect(rows.length).toBeLessThan(100)
    expect(rows).toContain(280)
    expect(rows).not.toContain(5)
    // As far as the box scrolls: the room left and the rows drawn, less one screen.
    scrollTo(container, gaps(container) + drawn(container).reduce((a, i) => a + heightOf(i), 0) - BOX)
    expect(drawn(container)).toContain(498)
    scrollTo(container, 0)
    expect(drawn(container)).toContain(5)
  })

  it('draws furthest ahead of the way it is scrolled', () => {
    const { container } = render(table())
    // Rows drawn below and above the row at the top of the screen, the lone first and last ones aside.
    const around = (y: number) => {
      scrollTo(container, y)
      let at = 0
      for (let top = heightOf(0); top <= y; top += heightOf(at)) at++
      const rows = drawn(container).filter(i => i > 0 && i < 499)
      return { below: rows.filter(i => i > at).length, above: rows.filter(i => i < at).length }
    }
    around(6000)
    const down = around(9000)
    expect(down.below).toBeGreaterThan(down.above * 2)
    const up = around(7000)
    expect(up.above).toBeGreaterThan(up.below * 1.5)
  })

  it('rules the space left like rows', () => {
    const { container } = render(table())
    const space = container.querySelector<HTMLElement>('tr[data-gap] > td[style*="height"]')!
    expect(space.getAttribute('style')).toMatch(/repeating-linear-gradient\(.*var\(--mr-divider\)/)
  })

  it.each([
    ['Ctrl+F', { key: 'f', code: 'KeyF', ctrlKey: true }],
    ['Cmd+F', { key: 'f', code: 'KeyF', metaKey: true }],
    ['Ctrl+F on a Hebrew layout', { key: 'כ', code: 'KeyF', ctrlKey: true }],
    ['F3', { key: 'F3', code: 'F3' }],
  ])('draws every row at once for the browser find: %s', (_, keys) => {
    const { container } = render(table())
    // Not stopped: the browser still opens its find.
    expect(fireEvent.keyDown(document.body, keys)).toBe(true)
    expect(screen.getAllByRole('rowheader')).toHaveLength(500)
    expect(container.querySelector('[data-gap]')).toBeNull()
  })

  it('leaves the rows out for other keys', () => {
    const { container } = render(table())
    fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF' })
    fireEvent.keyDown(document.body, { key: 'g', code: 'KeyG', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF', ctrlKey: true, altKey: true })
    expect(drawn(container).length).toBeLessThan(100)
  })

  it('keeps every row after find until the list changes', () => {
    const { container, rerender } = render(table())
    fireEvent.keyDown(document.body, { key: 'f', code: 'KeyF', ctrlKey: true })
    scrollTo(container, 12000)
    // New data for the same list.
    rerender(table(ROWS.map(r => ({ ...r }))))
    expect(screen.getAllByRole('rowheader')).toHaveLength(500)
    // Sorted, then back.
    rerender(table([...ROWS].reverse()))
    expect(drawn(container).length).toBeLessThan(100)
    rerender(table())
    expect(drawn(container).length).toBeLessThan(100)
  })

  describe('in a browser without scroll anchoring', () => {
    /** Where the rows really are, under the rows and gaps before them. */
    const lay = () => {
      vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
        const height = (tr: Element) => {
          const row = (tr as HTMLElement).dataset.row
          if (row !== undefined) return heightOf(Number(row))
          const th = tr.querySelector('th')
          return th ? heightOf(Number(th.textContent!.slice(1))) : parseFloat(tr.querySelector('td')!.style.height)
        }
        const at = document.querySelector('.mr-tw')!.scrollTop
        let top = this.tagName === 'TBODY' ? -at : 0
        if (this.tagName === 'TR') {
          top = -at
          for (let tr = this.previousElementSibling; tr; tr = tr.previousElementSibling) top += height(tr)
        }
        return { top, height: this.tagName === 'TR' ? height(this) : 50 } as DOMRect
      })
    }
    /** Jumps, scrolls up a screen and more, and returns how far a row on screen moved besides the scroll. */
    const drift = (anchoring: boolean) => {
      vi.stubGlobal('CSS', { supports: () => anchoring })
      lay()
      const { container } = render(table())
      const box = container.querySelector<HTMLElement>('.mr-tw')!
      let worst = 0
      scrollTo(container, 12000)
      for (let i = 0; i < 20; i++) {
        const tr = [...box.querySelectorAll<HTMLElement>('tbody tr[data-row]')].find(tr => tr.getBoundingClientRect().top >= 0)!
        const was = tr.getBoundingClientRect().top
        scrollTo(container, box.scrollTop - 200)
        worst = Math.max(worst, Math.abs(tr.getBoundingClientRect().top - was - 200))
      }
      return worst
    }

    it('scrolls by what the rows above grew, so the ones on screen stay put', () => {
      expect(drift(false)).toBeLessThan(1)
    })

    it('leaves it to a browser that does this itself', () => {
      expect(drift(true)).toBeGreaterThan(1)
    })
  })

  it('keeps the widest row in the table, unseen and unread', () => {
    const { container } = render(table())
    const sample = [...container.querySelectorAll<HTMLElement>('tr[aria-hidden]')].find(tr => tr.textContent === ROWS[321].name)!
    expect(sample.style.visibility).toBe('collapse')
    expect(screen.queryByRole('rowheader', { name: ROWS[321].name })).toBeNull()
  })

  it('tells screen readers the size and each place, counting an opened panel', () => {
    const { container } = render(table(ROWS, 2))
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '502')
    expect(container.querySelector('tr[data-row="2"]')).toHaveAttribute('aria-rowindex', '4')
    expect(container.querySelector('tr[data-row="3"]')).toHaveAttribute('aria-rowindex', '6')
  })

  it('keeps an opened row and the focused one while they are scrolled away', () => {
    const { container } = render(table(ROWS, 2))
    fireEvent.focus(container.querySelector('tr[data-row="7"] th')!)
    scrollTo(container, 12000)
    expect(screen.getByText('Panel of P2')).toBeInTheDocument()
    expect(drawn(container)).toEqual(expect.arrayContaining([2, 6, 7, 8]))
  })

  it('draws everything while printing', () => {
    const { container } = render(table())
    act(() => { window.dispatchEvent(new Event('beforeprint')) })
    expect(drawn(container)).toHaveLength(0)
    expect(screen.getAllByRole('rowheader')).toHaveLength(500)
    act(() => { window.dispatchEvent(new Event('afterprint')) })
    expect(drawn(container).length).toBeLessThan(100)
  })

  it('draws a short table whole', () => {
    render(table(ROWS.slice(0, 100)))
    expect(screen.getAllByRole('rowheader')).toHaveLength(100)
  })
})
