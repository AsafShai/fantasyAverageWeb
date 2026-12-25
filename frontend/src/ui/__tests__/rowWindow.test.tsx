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
    fireEvent.scroll(root.querySelector('.mr-tw')!)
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
