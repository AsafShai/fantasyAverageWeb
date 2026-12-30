import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button, Dialog, SortHeader, Table, Toggle, Popover, SwitchTrack } from '..'
import { buildTemplate } from '../../../scripts/artifact-template.mjs'
import template from '../artifact-template.html?raw'

describe('desktop kit', () => {
  it('Button does not submit forms unless asked to', () => {
    render(<Button>Save</Button>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')
  })

  it('Toggle reports its state, but not twice when it is a tab', () => {
    render(
      <>
        <Toggle on>Season</Toggle>
        <Toggle on role="tab" aria-selected>Week</Toggle>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Season' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('tab', { name: 'Week' })).not.toHaveAttribute('aria-pressed')
  })

  it('Dialog closes on Escape and outside clicks only, and gives scrolling back', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { unmount } = render(<Dialog label="Settings" onClose={onClose}>Inside</Dialog>)
    expect(document.body.style.overflow).toBe('hidden')
    await user.click(screen.getByText('Inside'))
    expect(onClose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('dialog', { name: 'Settings' }).parentElement!)
    expect(onClose).toHaveBeenCalledTimes(2)
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('a sidebar Dialog leaves the page free to scroll, so the header can stick', () => {
    const { unmount } = render(<Dialog look="sidebar" label="Settings" onClose={() => {}}>Inside</Dialog>)
    expect(document.body.style.overflow).toBe('')
    unmount()
  })

  it('Popover is a named dialog and SwitchTrack is decoration only', () => {
    render(<><Popover aria-label="Pick a day" className="w-72">Days</Popover><button role="switch" aria-checked aria-label="Live"><SwitchTrack on /></button></>)
    expect(screen.getByRole('dialog', { name: 'Pick a day' })).toHaveClass('ui-popover', 'w-72')
    expect(screen.getByRole('switch', { name: 'Live' }).firstElementChild).toHaveClass('ui-switch', 'ui-on')
    expect(screen.getByRole('switch', { name: 'Live' }).firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('SortHeader sorts once per click, from the cell or the keyboard', async () => {
    const user = userEvent.setup()
    const onSort = vi.fn()
    render(<table><thead><tr><SortHeader active dir="asc" onSort={onSort}>Points</SortHeader></tr></thead></table>)
    const header = screen.getByRole('columnheader', { name: 'Points' })
    expect(header).toHaveAttribute('aria-sort', 'ascending')
    await user.click(header)
    await user.click(screen.getByRole('button', { name: 'Points' }))
    await user.keyboard('{Enter}')
    expect(onSort).toHaveBeenCalledTimes(3)
  })

  it('Table styles plain cells and keeps its header in view when tall', () => {
    render(<Table size="lg" tall pinned aria-label="Standings"><tbody><tr><td>Team Ash</td></tr></tbody></Table>)
    const table = screen.getByRole('table', { name: 'Standings' })
    expect(table).toHaveClass('ui-table-lg', 'ui-table-pinned')
    expect(table.parentElement).toHaveClass('ui-table-tall')
  })

  it('the artifact template matches the theme (run `npm run artifact:template`)', () => {
    expect(template).toBe(buildTemplate())
  })
})
