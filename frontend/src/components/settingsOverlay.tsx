import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { usePhoneViewport } from '../mobile/flag'
import { SettingsOverlayContext } from './useSettingsOverlay'

/** Desktop settings sit over the current page. Phones keep the Settings route. */
export function SettingsOverlayProvider({ children }: { children: ReactNode }) {
  const phone = usePhoneViewport()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  // Leaving the page that opened the panel closes it, including a later return.
  if (openedOn !== null && openedOn !== pathname) setOpenedOn(null)
  const onSettingsPath = pathname === '/settings'
  const open = !phone && (openedOn === pathname || onSettingsPath)

  const hide = useCallback(() => {
    setOpenedOn(null)
    if (pathname !== '/settings') return
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx < 1) navigate('/', { replace: true })
    else navigate(-1)
  }, [navigate, pathname])

  const show = useCallback(() => {
    if (!phone) setOpenedOn(pathname)
  }, [pathname, phone])

  const value = useMemo(() => ({ open, show, hide }), [open, show, hide])
  return <SettingsOverlayContext.Provider value={value}>{children}</SettingsOverlayContext.Provider>
}
