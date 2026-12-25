import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useRef, useState } from 'react'
import { expect, it, vi } from 'vitest'
import { Dialog, isPopupOpen, useClickAway } from '..'

/** A page with keys of its own, a menu and a window. */
function Page({ onOwnKey }: { onOwnKey: (key: string) => void }) {
  const [menu, setMenu] = useState(false)
  const [win, setWin] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useClickAway(box, () => setMenu(false), { open: menu })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!e.defaultPrevented && !isPopupOpen()) onOwnKey(e.key) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onOwnKey])
  return (
    <>
      <div ref={box}><button type="button" onClick={() => setMenu(true)}>Menu</button>{menu && <p>open</p>}</div>
      <button type="button" onClick={() => setWin(true)}>Window</button>
      {win && <Dialog label="Window" onClose={() => setWin(false)}>text</Dialog>}
    </>
  )
}

it("keeps a page's own keys quiet while a menu is open, and gives them back after Escape", async () => {
  const onOwnKey = vi.fn()
  render(<Page onOwnKey={onOwnKey} />)
  await userEvent.click(screen.getByRole('button', { name: 'Menu' }))
  await userEvent.keyboard('{ArrowDown}{Escape}')
  expect(screen.queryByText('open')).toBeNull()
  expect(onOwnKey).not.toHaveBeenCalled()
  await userEvent.keyboard('{ArrowDown}{Escape}')
  expect(onOwnKey.mock.calls.flat()).toEqual(['ArrowDown', 'Escape'])
})

it('leaves the arrow keys to the page in a window, which has none of its own', async () => {
  const onOwnKey = vi.fn()
  render(<Page onOwnKey={onOwnKey} />)
  await userEvent.click(screen.getByRole('button', { name: 'Window' }))
  await userEvent.keyboard('{ArrowDown}')
  expect(onOwnKey.mock.calls.flat()).toEqual(['ArrowDown'])
})
