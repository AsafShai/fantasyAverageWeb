import { Link, useLocation } from 'react-router'
import { Suspense, useState, useEffect, useRef } from 'react'
import Footer from './Footer'
import { HintsBell } from './hints/HintsBell'
import { SettingsLink } from './SettingsLink'
import { SettingsSidebar } from './SettingsSidebar'
import { SettingsOverlayProvider } from './settingsOverlay'
import { useSettingsOverlay } from './useSettingsOverlay'
import { WeightsStripe } from './WeightsStripe'
import { MyTeamSelect } from './MyTeamSelect'
import PageFrame from './PageFrame'
import { CommandPalette, loadPalette, useOpenedOnce } from './lazyOverlays'
import { getNavGroups, prefetchRoute, type NavGroupDef } from './navConfig'
import { useMobileRedesign } from '../mobile/flag'
import { KeptStateProvider, useKeptValues } from '../hooks/useKeptState'
import MobileShell from '../mobile/shell/MobileShell'
import { NavIcon } from './NavIcon'
import { SkipLink, MAIN_ID } from './SkipLink'
import { arrowKeys, Button, buttonClass, useClickAway, useEscape } from '../ui'

const MENU_KEYS = arrowKeys({ items: '[role="menuitem"]' })

function useGlobalSearchShortcut(setSearchOpen: (open: boolean) => void) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const isTyping =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !isTyping) {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [setSearchOpen])
}

const SearchIcon = () => (
  <svg width="14" height="14" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0" aria-hidden="true">
    <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.6" />
    <path d="M14 14L18 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

const SearchButton = ({ onClick }: { onClick: () => void }) => {
  return (
    <Button variant="plain" size="bare"
      onClick={onClick}
      title="Search (Ctrl K)"
      aria-label="Search"
      aria-keyshortcuts="Control+K"
      className="hidden md:flex shrink-0 items-center gap-2 min-w-0 max-w-[10rem] min-[1180px]:max-w-[14rem] rounded-full border border-line bg-sunken-2 px-3.5 py-1.5 text-faint hover:border-focus hover:bg-surface hover:text-muted"
    >
      <SearchIcon />
      <span className="hidden min-[1180px]:inline flex-1 min-w-0 text-left text-sm truncate">Search…</span>
      <kbd className="hidden xl:inline rounded border border-line-strong bg-surface px-1.5 py-0.5 text-3xs font-medium text-faint">
        Ctrl K
      </kbd>
    </Button>
  )
}

const MobileSearchIconButton = ({ onClick }: { onClick: () => void }) => {
  return (
    <Button variant="ghost" size="icon" onClick={onClick} aria-label="Search">
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M14 14L18 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </Button>
  )
}

const gearClass = (active: boolean) => buttonClass({ variant: 'ghost', size: 'icon' }, `shrink-0 ${active ? 'bg-chip-blue text-link-strong' : ''}`)

const Layout = () => {
  const [searchOpen, setSearchOpen] = useState(false)
  const searchUsed = useOpenedOnce(searchOpen, loadPalette)
  const mobileRedesign = useMobileRedesign()
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('theme') === 'dark'
  })

  useGlobalSearchShortcut(setSearchOpen)
  const kept = useKeptValues(useLocation().pathname)

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
  }, [darkMode])

  // Phones with the redesign on get the new shell; everyone else today's nav.
  if (mobileRedesign) {
    return (
      <KeptStateProvider value={kept}>
        <MobileShell darkMode={darkMode} setDarkMode={setDarkMode} />
      </KeptStateProvider>
    )
  }

  return (
    <KeptStateProvider value={kept}>
      <SettingsOverlayProvider>
        {searchUsed && (
          <Suspense fallback={null}>
            <CommandPalette isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
          </Suspense>
        )}
        <NavShell darkMode={darkMode} setDarkMode={setDarkMode} setSearchOpen={setSearchOpen} />
      </SettingsOverlayProvider>
    </KeptStateProvider>
  )
}

interface NavShellProps {
  darkMode: boolean
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>
  setSearchOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const desktopItemClass = (active: boolean) =>
  `inline-flex items-center gap-0.5 min-[1180px]:gap-1 px-1.5 min-[1180px]:px-2 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all duration-200 ${
    active
      ? 'bg-chip-blue text-link-strong shadow-sm'
      : 'text-ink-4 hover:text-link hover:bg-row-blue'
  }`

const mobileItemClass = (active: boolean) =>
  `inline-flex items-center px-4 py-3 rounded-md text-base font-medium transition-all duration-200 ${
    active
      ? 'bg-chip-blue text-link-strong shadow-sm'
      : 'text-ink-4 hover:text-link hover:bg-row-blue'
  }`

interface DesktopNavGroupProps {
  group: NavGroupDef
  openKey: string | null
  setOpenKey: React.Dispatch<React.SetStateAction<string | null>>
  isActive: boolean
}

const DesktopNavGroup = ({ group, openKey, setOpenKey, isActive }: DesktopNavGroupProps) => {
  const location = useLocation()
  const groupRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // True while the menu is open only because the pointer hovered the group, so the
  // click that usually follows the hover keeps it open instead of toggling it shut.
  const openedByHoverRef = useRef(false)
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null)
  const isOpen = openKey === group.key

  const clearCloseTimeout = () => {
    if (closeTimeoutRef.current !== null) {
      clearTimeout(closeTimeoutRef.current)
      closeTimeoutRef.current = null
    }
  }

  const openMenu = () => {
    clearCloseTimeout()
    setOpenKey(group.key)
  }

  // Delay close so the pointer can cross the gap between the nav and the fixed menu.
  // Only close if this group is still open — otherwise a pending close from group A
  // would flash-close group B right after switching.
  const scheduleCloseMenu = () => {
    clearCloseTimeout()
    closeTimeoutRef.current = setTimeout(() => {
      setOpenKey((current) => (current === group.key ? null : current))
      closeTimeoutRef.current = null
    }, 150)
  }

  const handleGroupMouseEnter = () => {
    if (!isOpen) openedByHoverRef.current = true
    openMenu()
  }

  useEffect(() => () => clearCloseTimeout(), [])

  useEffect(() => {
    if (!isOpen) openedByHoverRef.current = false
  }, [isOpen])

  useClickAway([groupRef, menuRef], () => {
    clearCloseTimeout()
    setOpenKey(null)
  }, { open: isOpen })

  useEffect(() => {
    if (!isOpen) return
    const updatePos = () => {
      // Anchor to the full group hit area (nav-height), not the shorter button.
      const rect = groupRef.current?.getBoundingClientRect()
      if (rect) {
        setMenuPos({ top: rect.bottom, right: window.innerWidth - rect.right })
      }
    }
    updatePos()
    window.addEventListener('resize', updatePos)
    window.addEventListener('scroll', updatePos, true)
    return () => {
      window.removeEventListener('resize', updatePos)
      window.removeEventListener('scroll', updatePos, true)
    }
  }, [isOpen])

  const handleButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (isOpen && e.key !== 'ArrowDown') {
      clearCloseTimeout()
      setOpenKey(null)
      return
    }
    openMenu()
    requestAnimationFrame(() => menuRef.current?.querySelector('a')?.focus())
  }

  return (
    <div
      ref={groupRef}
      className="relative h-14 flex items-center"
      onMouseEnter={handleGroupMouseEnter}
      onMouseLeave={scheduleCloseMenu}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => {
          clearCloseTimeout()
          const keepOpen = isOpen && openedByHoverRef.current
          openedByHoverRef.current = false
          setOpenKey(isOpen && !keepOpen ? null : group.key)
        }}
        onKeyDown={handleButtonKeyDown}
        className={desktopItemClass(isActive)}
        title={group.label}
      >
        <span className="hidden text-sm xl:inline" aria-hidden="true"><NavIcon icon={group.icon} /></span>
        <span>{group.label}</span>
        <span className="hidden min-[1180px]:inline text-3xs" aria-hidden="true">▾</span>
      </button>
      {isOpen && menuPos && (
        // Outer shell includes a top padding bridge so hover stays active while
        // moving from the group into the visually offset menu panel.
        <div
          ref={menuRef}
          onMouseEnter={openMenu}
          onMouseLeave={scheduleCloseMenu}
          style={{ position: 'fixed', top: menuPos.top, right: menuPos.right }}
          className="pt-1 z-50"
        >
          <div
            role="menu"
            aria-label={group.label}
            onKeyDown={MENU_KEYS}
            className="min-w-[11rem] bg-surface border border-line rounded-md shadow-lg py-1"
          >
            {group.items.map((item) => (
              <Link
                key={item.path}
                role="menuitem"
                to={item.path}
                aria-current={location.pathname === item.path ? 'page' : undefined}
                onMouseEnter={() => prefetchRoute(item.path)}
                onTouchStart={() => prefetchRoute(item.path)}
                onClick={() => {
                  clearCloseTimeout()
                  setOpenKey(null)
                }}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-200 ${
                  location.pathname === item.path
                    ? 'bg-chip-blue text-link-strong'
                    : 'text-ink-4 hover:text-link hover:bg-row-blue'
                }`}
              >
                <span className="text-sm" aria-hidden="true"><NavIcon icon={item.icon} /></span>
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

interface MobileNavGroupProps {
  group: NavGroupDef
  openKey: string | null
  setOpenKey: (key: string | null) => void
  isActive: boolean
  onNavigate: () => void
}

const MobileNavGroup = ({ group, openKey, setOpenKey, isActive, onNavigate }: MobileNavGroupProps) => {
  const location = useLocation()
  const isOpen = openKey === group.key

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenKey(isOpen ? null : group.key)}
        aria-expanded={isOpen}
        className={mobileItemClass(isActive) + ' justify-between w-full'}
      >
        <span className="flex items-center">
          <span className="mr-3 text-xl" aria-hidden="true"><NavIcon icon={group.icon} /></span>
          {group.label}
        </span>
        <span aria-hidden="true" className={`text-sm transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {isOpen && (
        <div className="flex flex-col space-y-1 pl-6">
          {group.items.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              aria-current={location.pathname === item.path ? 'page' : undefined}
              onClick={onNavigate}
              onTouchStart={() => prefetchRoute(item.path)}
              className={mobileItemClass(location.pathname === item.path)}
            >
              <span className="mr-3 text-xl" aria-hidden="true"><NavIcon icon={item.icon} /></span>
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

const NavShell = ({ darkMode, setDarkMode, setSearchOpen }: NavShellProps) => {
  const location = useLocation()
  const settings = useSettingsOverlay()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [mobileOpenGroup, setMobileOpenGroup] = useState<string | null>(null)

  const navGroups = getNavGroups()

  const closeMobileMenu = () => {
    setMobileMenuOpen(false)
    setMobileOpenGroup(null)
  }

  const hamburger = useRef<HTMLButtonElement>(null)
  useEscape(mobileMenuOpen, () => {
    closeMobileMenu()
    hamburger.current?.focus()
  })

  const isGroupActive = (group: NavGroupDef) => group.items.some((item) => item.path === location.pathname)

  return (
    <div className="min-h-screen bg-gradient-to-br from-tint-gray to-tint-blue flex flex-col">
      <SkipLink />
      <nav aria-label="Main" className="sticky top-0 z-40 bg-surface shadow-lg border-b border-line">
        <div className="w-full px-3">
          <div className="flex items-center justify-between h-14 gap-2">
            <Link
              to="/"
              aria-label="Fantasy League"
              className="text-sm font-bold bg-gradient-to-r from-brand-from to-brand-to bg-clip-text text-transparent whitespace-nowrap shrink-0"
            >
              🏀 Fantasy League
            </Link>

            {/* Desktop Navigation */}
            <div className="hidden md:flex ml-auto min-w-0 items-center overflow-x-auto">
              <div className="flex items-center gap-0.5 2xl:gap-1">
                {navGroups.map((group) => (
                  <DesktopNavGroup
                    key={group.key}
                    group={group}
                    openKey={openGroup}
                    setOpenKey={setOpenGroup}
                    isActive={isGroupActive(group)}
                  />
                ))}
              </div>

              <div aria-hidden="true" className="mx-1.5 h-6 w-0.5 shrink-0 rounded-full bg-track-3 2xl:mx-4 min-[940px]:mx-3 dark:bg-mark" />
              <div className="flex shrink-0 items-center gap-2 2xl:gap-3">
                <MyTeamSelect />
                <SearchButton onClick={() => setSearchOpen(true)} />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDarkMode(d => !d)}
                  className="h-8 w-8 shrink-0 text-base"
                  aria-label="Toggle dark mode"
                  aria-pressed={darkMode}
                  title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  <span className="text-sm" aria-hidden="true">{darkMode ? '☀️' : '🌙'}</span>
                </Button>
              </div>
            </div>
            {/* Outside the row above, which scrolls when the window is narrow. */}
            <div className="hidden md:flex items-center gap-1 ml-2 shrink-0 2xl:ml-3">
              <HintsBell className={`${gearClass(false)} h-8 w-8`} />
              <SettingsLink size={18} className={active => `${gearClass(active)} h-8 w-8`} />
            </div>

            {/* Mobile: search + dark toggle + hamburger */}
            <div className="md:hidden flex items-center gap-1">
              <MobileSearchIconButton onClick={() => setSearchOpen(true)} />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setDarkMode(d => !d)}
                aria-label="Toggle dark mode"
                aria-pressed={darkMode}
              >
                <span className="text-base" aria-hidden="true">{darkMode ? '☀️' : '🌙'}</span>
              </Button>
              <SettingsLink size={18} className={gearClass} />
              <button
                ref={hamburger}
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="inline-flex items-center justify-center p-2 rounded-md text-ink-4 hover:text-accent hover:bg-row-blue focus:outline-none focus:ring-2 focus:ring-inset focus:ring-focus transition-all"
                aria-expanded={mobileMenuOpen}
                aria-label="Toggle navigation menu"
              >
                <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Mobile Navigation Menu */}
          {mobileMenuOpen && (
            <div className="md:hidden pb-4">
              <MyTeamSelect fullWidth onNavigate={closeMobileMenu} />
              <div className="flex flex-col space-y-1">
                {navGroups.map((group) => (
                  <MobileNavGroup
                    key={group.key}
                    group={group}
                    openKey={mobileOpenGroup}
                    setOpenKey={setMobileOpenGroup}
                    isActive={isGroupActive(group)}
                    onNavigate={closeMobileMenu}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </nav>
      <WeightsStripe />

      <main id={MAIN_ID} tabIndex={-1} className="relative z-10 py-8 flex-1 outline-none">
        <PageFrame />
        {settings?.open && <SettingsSidebar onClose={settings.hide} />}
      </main>

      <Footer />
    </div>
  )
}

export default Layout
