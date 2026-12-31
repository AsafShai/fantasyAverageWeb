import { Link, useLocation, useNavigate } from 'react-router'
import { GearIcon } from './GearIcon'
import { prefetchRoute } from './navConfig'
import { useSettingsOverlay } from './useSettingsOverlay'

/** The gear of both headers. It opens Settings, and on Settings goes back to the page it was opened from. */
export function SettingsLink({ size, className }: { size: number; className: (active: boolean) => string }) {
  const { pathname, state } = useLocation()
  const navigate = useNavigate()
  const overlay = useSettingsOverlay()
  const active = overlay ? overlay.open : pathname === '/settings'
  // The phone's ☰ menu and search are history entries of their own (useSheetHistory).
  const sheetOpen = !!(state as { mrSheet?: string } | null)?.mrSheet

  return (
    <Link
      to={active ? '/' : '/settings'}
      replace={sheetOpen}
      aria-label={active ? 'Close Settings' : 'Settings'}
      title={active ? 'Back to your page' : 'Settings'}
      className={className(active)}
      onMouseEnter={() => prefetchRoute('/settings')}
      onClick={e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        if (overlay) {
          e.preventDefault()
          if (active) overlay.hide()
          else overlay.show()
          return
        }
        if (!active) return
        // Back, not a new visit: the page returns with its scroll and filters. Home when Settings was opened directly.
        const steps = sheetOpen ? 2 : 1
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
        if (idx < steps) return
        e.preventDefault()
        navigate(-steps)
      }}
    >
      <GearIcon size={size} />
    </Link>
  )
}
