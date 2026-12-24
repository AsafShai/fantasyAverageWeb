import type { ReactElement } from 'react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../ErrorBoundary'
import { reportCrash } from '../../utils/crashReport'

vi.mock('../../utils/crashReport', async (original) => ({ ...(await original<object>()), reportCrash: vi.fn() }))

function ChunkBomb(): ReactElement {
  throw new Error('Failed to fetch dynamically imported module: /foo.js')
}

function NonChunkBomb(): ReactElement {
  throw new Error('boom')
}

describe('ErrorBoundary', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    sessionStorage.clear()
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
    vi.restoreAllMocks()
  })

  it('reloads once on a chunk-load error and sets the session guard flag', () => {
    const reloadSpy = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: reloadSpy },
      writable: true,
    })

    render(
      <ErrorBoundary>
        <ChunkBomb />
      </ErrorBoundary>,
    )

    expect(reloadSpy).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('eb-chunk-reload')).toBe('1')
  })

  it('shows the reload screen instead of reloading again once the guard flag is set', () => {
    const reloadSpy = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: reloadSpy },
      writable: true,
    })
    sessionStorage.setItem('eb-chunk-reload', '1')

    render(
      <ErrorBoundary>
        <ChunkBomb />
      </ErrorBoundary>,
    )

    expect(reloadSpy).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('shows the reload screen for a crash, reports it, and recovers on another page', () => {
    const { rerender } = render(<ErrorBoundary resetKey="/a"><NonChunkBomb /></ErrorBoundary>)
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(reportCrash).toHaveBeenCalledWith('Error: boom', expect.any(String))

    rerender(<ErrorBoundary resetKey="/b"><p>Another page</p></ErrorBoundary>)
    expect(screen.getByText('Another page')).toBeInTheDocument()
  })
})
