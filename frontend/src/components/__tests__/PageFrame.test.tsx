import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { renderWithProviders } from '../../test/helpers'
import PageFrame from '../PageFrame'
import { MAIN_ID, SkipLink } from '../SkipLink'

function Site() {
  return (
    <>
      <SkipLink />
      <nav><Link to="/trends">Trends</Link></nav>
      <main id={MAIN_ID} tabIndex={-1}>
        <Routes>
          <Route path="/" element={<PageFrame />}>
            <Route index element={<button type="button">On Today</button>} />
            <Route path="trends" element={<button type="button">On Trends</button>} />
          </Route>
        </Routes>
      </main>
    </>
  )
}

describe('PageFrame', () => {
  it('a new page is announced, and the next Tab starts at its top', async () => {
    renderWithProviders(<Site />)
    await userEvent.click(screen.getByRole('link', { name: 'Trends' }))
    expect(screen.getByRole('main')).toHaveFocus()
    await waitFor(() => expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('Player Trends'))
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'On Trends' })).toHaveFocus()
  })

  it('the first Tab stop jumps over the menus', async () => {
    renderWithProviders(<Site />)
    await userEvent.tab()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('has a name for the page before the page brings its own title', () => {
    renderWithProviders(<Site />)
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument()
  })
})
