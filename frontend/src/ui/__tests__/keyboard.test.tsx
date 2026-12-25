import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BottomSheet, Chip, DataTable, Dialog, FilterSearchInput, RowLink, SearchMenu, Segmented, SelectSheet, SortHeader, Table, Toggle, Tray,
  tabKeys, tabPanelProps, tabProps, useAnnounce, useClickAway, useOpenFocus, type SortState,
} from '..'

const live = () => document.querySelector('[aria-live="polite"].sr-only')

/** A button that opens a window with two controls and, inside it, a small menu. */
function Page({ sheet = false }: { sheet?: boolean }) {
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useClickAway(box, () => setMenu(false), { open: menu })
  const content = (
    <>
      <button type="button">First</button>
      <div ref={box}>
        <button type="button" aria-expanded={menu} onClick={() => setMenu(true)}>Menu</button>
        {menu && <button type="button" onClick={() => setMenu(false)}>In the menu</button>}
      </div>
    </>
  )
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      <button type="button">Behind</button>
      {sheet
        ? <BottomSheet open={open} onClose={() => setOpen(false)} title="Window">{content}</BottomSheet>
        : open && <Dialog label="Window" onClose={() => setOpen(false)}>{content}</Dialog>}
    </>
  )
}

describe.each([['Dialog', false], ['BottomSheet', true]])('%s', (_, sheet) => {
  it('takes the focus, keeps Tab inside, and gives the focus back on Escape', async () => {
    render(<Page sheet={sheet} />)
    screen.getByRole('button', { name: 'Open' }).focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('dialog', { name: 'Window' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
    await userEvent.tab()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
  })

  it('Escape closes a menu inside it first', async () => {
    render(<Page sheet={sheet} />)
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    await userEvent.click(screen.getByRole('button', { name: 'Menu' }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'In the menu' })).toBeNull()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('useClickAway and useOpenFocus', () => {
  function Menu() {
    const [open, setOpen] = useState(false)
    const root = useRef<HTMLDivElement>(null)
    const list = useRef<HTMLDivElement>(null)
    useClickAway(root, () => setOpen(false), { open })
    useOpenFocus(list, open)
    return (
      <>
        <div ref={root}>
          <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>Teams</button>
          {open && (
            <div ref={list} role="listbox" aria-label="Teams">
              <button type="button" role="option" aria-selected={false}>Boston</button>
              <button type="button" role="option" aria-selected onClick={() => setOpen(false)}>Denver</button>
            </div>
          )}
        </div>
        <button type="button">Next</button>
      </>
    )
  }

  it('opened with a key: lands on the chosen row, and picking gives the focus back', async () => {
    render(<Menu />)
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('option', { name: 'Denver' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Teams' })).toHaveFocus()
  })

  it('opened with the mouse: the focus stays, so nothing looks different', async () => {
    render(<Menu />)
    await userEvent.click(screen.getByRole('button', { name: 'Teams' }))
    expect(screen.getByRole('button', { name: 'Teams' })).toHaveFocus()
  })

  it('closes when Tab leaves it', async () => {
    render(<Menu />)
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus()
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('arrow keys', () => {
  it('tabs: the arrows open the next tab, Home and End the ends', async () => {
    function Tabs() {
      const [tab, setTab] = useState('a')
      return (
        <>
          <div role="tablist" aria-label="Views" onKeyDown={tabKeys}>
            {['a', 'b', 'c'].map(t => <Toggle key={t} on={t === tab} {...tabProps('t', t, t === tab)} onClick={() => setTab(t)}>{t}</Toggle>)}
          </div>
          <div {...tabPanelProps('t', tab)}>Content of {tab}</div>
        </>
      )
    }
    render(<Tabs />)
    await userEvent.tab()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'b' })).toHaveFocus()
    expect(screen.getByRole('tabpanel', { name: 'b' })).toHaveTextContent('Content of b')
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'c', selected: true })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'a', selected: true })).toHaveFocus()
    expect(screen.getAllByRole('tab').filter(t => t.tabIndex === 0)).toHaveLength(1)
  })

  it('Segmented can be reached while nothing is chosen', () => {
    render(<Segmented label="Side" value={'' as 'l' | 'r'} onChange={() => {}} options={[{ value: 'l', label: 'Left' }, { value: 'r', label: 'Right' }]} />)
    expect(screen.getByRole('radio', { name: 'Left' })).toHaveAttribute('tabindex', '0')
  })
})

describe('lists', () => {
  const OPTIONS = [{ key: 'BOS', label: 'Boston' }, { key: 'DEN', label: 'Denver' }]

  it('SearchMenu: the search box, the rows, and a ✕ that is its own button', async () => {
    const onPick = vi.fn()
    const onClear = vi.fn()
    render(
      <SearchMenu
        name="NBA teams" summary="Denver" placeholder="Lakers…" onClear={onClear} onPick={onPick}
        options={q => OPTIONS.filter(o => o.label.toLowerCase().includes(q)).map(o => ({ ...o, selected: o.key === 'DEN' }))}
      />,
    )
    const trigger = screen.getByRole('button', { name: 'Denver' })
    expect(within(trigger).queryByRole('button')).toBeNull()
    trigger.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('searchbox', { name: 'Search NBA teams' })).toHaveFocus()
    await userEvent.keyboard('bos{Escape}')
    expect(screen.getByRole('searchbox')).toHaveValue('')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ key: 'BOS' }))
    expect(trigger).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Clear NBA teams' }))
    expect(onClear).toHaveBeenCalledOnce()
  })

  it('SelectSheet starts at the chosen option', async () => {
    render(
      <MemoryRouter>
        <SelectSheet label="Team" value="b" onChange={() => {}} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]} />
      </MemoryRouter>,
    )
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('option', { name: 'B' })).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: 'C' })).toHaveFocus()
  })

  it('Escape in a search field empties it before it closes the sheet', async () => {
    const onClose = vi.fn()
    function Sheet() {
      const [text, setText] = useState('jo')
      return <BottomSheet open title="Filters" onClose={onClose}><FilterSearchInput search={text} onSearchChange={setText} /></BottomSheet>
    }
    render(<Sheet />)
    await userEvent.click(screen.getByRole('searchbox'))
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('names and roles', () => {
  it('a chip that removes something is not an on/off button', () => {
    render(<><Chip selected>PG</Chip><Chip selected removable>Boston</Chip></>)
    expect(screen.getByRole('button', { name: 'PG' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Boston' })).not.toHaveAttribute('aria-pressed')
  })

  it('a named Tray is a group', () => {
    render(<Tray aria-label="Stats"><Toggle on>Totals</Toggle></Tray>)
    expect(screen.getByRole('group', { name: 'Stats' })).toBeInTheDocument()
  })

  it('RowLink opens the page without firing the row too', async () => {
    const onRow = vi.fn()
    render(<MemoryRouter><table><tbody><tr onClick={onRow}><td><RowLink to="/team/1">One</RowLink></td></tr></tbody></table></MemoryRouter>)
    await userEvent.click(screen.getByRole('link', { name: 'One' }))
    expect(onRow).not.toHaveBeenCalled()
  })

  it('DataTable spells out a short heading', () => {
    render(<DataTable caption="Players" rowKey={() => 'x'} rows={[{ a: 1 }]} columns={[{ key: 'pos', header: 'POS', headerLabel: 'Position', cell: () => 'C' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Position' })).toBeInTheDocument()
  })
})

describe('announcements', () => {
  afterEach(() => vi.useRealTimers())

  it('says the new order after sorting, not on opening', async () => {
    function Sorted() {
      const [sort, setSort] = useState<SortState>({ key: 'pts', dir: 'desc' })
      const flip = (key: string) => setSort(s => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))
      return (
        <Table aria-label="Stats">
          <thead>
            <tr>
              <SortHeader active={sort.key === 'pts'} dir={sort.dir} onSort={() => flip('pts')}>Points</SortHeader>
              <SortHeader active={sort.key === 'rank'} dir={sort.dir} onSort={() => flip('rank')} label="Rank">#</SortHeader>
            </tr>
          </thead>
        </Table>
      )
    }
    render(<Sorted />)
    await act(() => new Promise(resolve => setTimeout(resolve, 200)))
    expect(live()?.textContent ?? '').toBe('')
    await userEvent.click(screen.getByRole('button', { name: 'Rank' }))
    await waitFor(() => expect(live()).toHaveTextContent('Sorted by Rank, descending'))
    await userEvent.click(screen.getByRole('button', { name: 'Points' }))
    await waitFor(() => expect(live()).toHaveTextContent('Sorted by Points, descending'))
  })

  it('useAnnounce waits for the typing to stop and skips the first message', () => {
    vi.useFakeTimers()
    const Count = ({ n }: { n: number }) => { useAnnounce(`${n} players`); return null }
    const { rerender } = render(<Count n={250} />)
    act(() => vi.advanceTimersByTime(2000))
    expect(live()?.textContent).not.toContain('250')
    rerender(<Count n={40} />)
    act(() => vi.advanceTimersByTime(100))
    rerender(<Count n={7} />)
    act(() => vi.advanceTimersByTime(1000))
    expect(live()).toHaveTextContent('7 players')
    expect(live()).not.toHaveTextContent('40')
  })
})
