import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import Settings from '../Settings'

const saved = () => JSON.parse(localStorage.getItem('fw:playerRankings.weights') ?? 'null')

describe('Settings on desktop', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ players: [], total_count: 0, page: 1, limit: 1200, has_more: false, categories: ['FG%', 'FT%', 'AST', 'PTS'] })))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is the category weights: open, foldable, and saved as they change', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Settings />)
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    const head = screen.getByRole('button', { name: /Category weights/ })
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(head).toHaveTextContent('Even')

    // The league's own categories, once the list says which ones it scores.
    await waitFor(() => expect(screen.getAllByRole('slider')).toHaveLength(4))
    await user.click(screen.getAllByRole('button', { name: 'punt' })[1])
    await waitFor(() => expect(saved()['FT%']).toBe(0))
    expect(head).toHaveTextContent('Adjusted')

    await user.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(head).toHaveTextContent('FT% punt')
    expect(screen.queryByRole('slider')).toBeNull()

    await user.click(head)
    await user.click(screen.getByRole('button', { name: 'Reset to even' }))
    expect(saved()['FT%']).toBe(1)
  })

  it('in the sidebar, a click outside asks to close', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { SettingsSidebar } = await import('../../components/SettingsSidebar')
    renderWithProviders(<SettingsSidebar onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    await user.click(screen.getByRole('dialog', { name: 'Settings' }).parentElement!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
