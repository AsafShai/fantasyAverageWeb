// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_START_PAGE,
  START_PAGE_KEY,
  openingRedirect,
  resetOpeningRedirect,
  resetStartPageCache,
  resolveStartPath,
  sanitizeStartPage,
  startPageChoices,
} from '../startPage'

describe('start page', () => {
  beforeEach(() => {
    localStorage.clear()
    resetStartPageCache()
    resetOpeningRedirect()
  })
  afterEach(() => {
    resetStartPageCache()
    resetOpeningRedirect()
  })

  it('lists Settings pages, including ones that need not be tabs, and skips Search and Recent', () => {
    const ids = startPageChoices().map(choice => choice.id)
    expect(ids).toContain('home')
    expect(ids).toContain('injuries')
    expect(ids).toContain('my-team')
    expect(ids).not.toContain('search')
    expect(ids).not.toContain('recent')
  })

  it('falls back to Home when storage is missing or unknown', () => {
    expect(sanitizeStartPage(null)).toBe(DEFAULT_START_PAGE)
    expect(sanitizeStartPage('search')).toBe(DEFAULT_START_PAGE)
    expect(sanitizeStartPage('injuries')).toBe('injuries')
  })

  it('opens My Team on the saved team, or Home when none is chosen', () => {
    expect(resolveStartPath('my-team')).toBe('/')
    localStorage.setItem('fw:myTeam.id', '8')
    expect(resolveStartPath('my-team')).toBe('/team/8')
    expect(resolveStartPath('injuries')).toBe('/injuries')
  })

  it('sends the first visit to / to the saved page, then leaves Home alone', () => {
    localStorage.setItem(START_PAGE_KEY, JSON.stringify('injuries'))
    resetStartPageCache()
    expect(openingRedirect('/', '?ff=mobile')).toBe('/injuries?ff=mobile')
    expect(openingRedirect('/', '')).toBe('/injuries?ff=mobile')
    expect(openingRedirect('/injuries', '')).toBeNull()
    expect(openingRedirect('/', '')).toBeNull()
    resetOpeningRedirect()
    sessionStorage.setItem('fw:startPage.opened', '1')
    expect(openingRedirect('/', '')).toBeNull()
  })

  it('does not override a deep link', () => {
    localStorage.setItem(START_PAGE_KEY, JSON.stringify('injuries'))
    resetStartPageCache()
    expect(openingRedirect('/rankings', '')).toBeNull()
  })
})
