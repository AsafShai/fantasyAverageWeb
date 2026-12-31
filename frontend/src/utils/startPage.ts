import { useCallback, useSyncExternalStore } from 'react'
import { CATALOG, GROUP_ORDER, type TabDef, type TabGroup } from '../mobile/shell/tabs'

/*
 * Which page the site opens on. Saved in this browser only. The choices are
 * the destinations Settings already lists for the phone tab bar, including
 * pages that are not currently in the bar.
 */

export const START_PAGE_KEY = 'fw:startPage'
export const DEFAULT_START_PAGE = 'home'
const OPENED_KEY = 'fw:startPage.opened'

export interface StartPageChoice {
  id: string
  label: string
  group: TabGroup
  path: string | null
}

function catalogTab(id: string): TabDef | undefined {
  return CATALOG.find(tab => tab.id === id)
}

/** Pages Settings offers, plus My Team. Search and Recent are actions, not pages. */
export function startPageChoices(homeLabel = 'Home'): StartPageChoice[] {
  return CATALOG.flatMap((tab): StartPageChoice[] => {
    if (tab.id === 'search' || tab.id === 'recent') return []
    if (tab.id === 'my-team') {
      return [{ id: tab.id, label: tab.label, group: tab.group, path: null }]
    }
    if (tab.action) return []
    const path = tab.to({ myTeamId: null, recentPath: null })
    if (!path) return []
    return [{
      id: tab.id,
      label: tab.id === 'home' ? homeLabel : tab.label,
      group: tab.group,
      path,
    }]
  })
}

export function startPageGroups(homeLabel = 'Home'): { group: TabGroup; items: StartPageChoice[] }[] {
  const choices = startPageChoices(homeLabel)
  return GROUP_ORDER
    .map(group => ({ group, items: choices.filter(choice => choice.group === group) }))
    .filter(entry => entry.items.length > 0)
}

const KNOWN = new Set(startPageChoices().map(choice => choice.id))

export function sanitizeStartPage(raw: unknown): string {
  return typeof raw === 'string' && KNOWN.has(raw) ? raw : DEFAULT_START_PAGE
}

function readStored(): string {
  try {
    const raw = localStorage.getItem(START_PAGE_KEY)
    return raw === null ? DEFAULT_START_PAGE : sanitizeStartPage(JSON.parse(raw))
  } catch {
    return DEFAULT_START_PAGE
  }
}

let current: string | null = null
const listeners = new Set<() => void>()

function getSnapshot(): string {
  if (current === null) current = readStored()
  return current
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  const onStorage = (e: StorageEvent) => {
    if (e.key === START_PAGE_KEY) {
      current = null
      cb()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(cb)
    window.removeEventListener('storage', onStorage)
  }
}

function setStartPage(next: string) {
  current = sanitizeStartPage(next)
  try {
    localStorage.setItem(START_PAGE_KEY, JSON.stringify(current))
  } catch {
    // private mode / quota: the choice lasts until the page is closed
  }
  listeners.forEach(l => l())
}

/** Forget the in-memory copy, so the next read comes from storage (tests). */
export function resetStartPageCache() {
  current = null
}

export function useStartPage() {
  const id = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_START_PAGE)
  const setId = useCallback((next: string) => setStartPage(next), [])
  return { id, setId }
}

function storedMyTeamId(): number | null {
  try {
    const raw = localStorage.getItem('fw:myTeam.id')
    if (raw === null) return null
    const id = JSON.parse(raw) as unknown
    return typeof id === 'number' ? id : null
  } catch {
    return null
  }
}

/** Address of the saved start page, or `/` when that page cannot open yet. */
export function resolveStartPath(id = getSnapshot()): string {
  if (id === 'my-team') {
    const teamId = storedMyTeamId()
    return teamId == null ? '/' : `/team/${teamId}`
  }
  const tab = catalogTab(id)
  return tab?.to({ myTeamId: storedMyTeamId(), recentPath: null }) ?? '/'
}

let openingTo: string | null | undefined
let openingDone = false

/** Tests start each case with a fresh visit. */
export function resetOpeningRedirect() {
  openingTo = undefined
  openingDone = false
  try {
    sessionStorage.removeItem(OPENED_KEY)
  } catch {
    // ignore
  }
}

/**
 * On the first load of this tab, `/` goes to the saved start page. Later visits
 * to `/` (the Home tab, a reload of Home) stay on Home.
 */
export function openingRedirect(pathname: string, search: string): string | null {
  if (openingTo === undefined) {
    try {
      if (sessionStorage.getItem(OPENED_KEY)) {
        openingTo = null
      } else {
        sessionStorage.setItem(OPENED_KEY, '1')
        if (pathname !== '/') {
          openingTo = null
        } else {
          const dest = resolveStartPath()
          openingTo = dest !== '/' ? `${dest}${search}` : null
        }
      }
    } catch {
      if (pathname !== '/') {
        openingTo = null
      } else {
        const dest = resolveStartPath()
        openingTo = dest !== '/' ? `${dest}${search}` : null
      }
    }
  }
  if (openingDone) return null
  if (pathname !== '/') {
    openingDone = true
    return null
  }
  return openingTo
}
