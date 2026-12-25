import { Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import { usePageTitle } from '../hooks/usePageTitle'
import ErrorBoundary from './ErrorBoundary'
import PageSkeleton from './PageSkeleton'
import { titleForPath } from './pageTitles'
import { MAIN_ID } from './SkipLink'
import { announce } from '../ui'

/** Before the page, so a page that names itself (its effect runs later) wins. */
function RouteTitle() {
  const { pathname } = useLocation()
  const title = titleForPath(pathname)
  usePageTitle(title)
  const name = title ?? (pathname === '/' ? 'Today' : null)
  useNewPageSpoken(pathname, name)
  useNewPageAtTop(pathname)
  // Pages bring their own h1. This one stands in while a page loads or fails; ui.css drops it after that.
  return name && <h1 className="ui-page-name sr-only">{name}</h1>
}

/**
 * A new page without a new document is silent and leaves the focus on the menu, or
 * nowhere when the link is gone. Say its name and start the next Tab at its top.
 */
function useNewPageSpoken(pathname: string, title: string | null) {
  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    announce(title ?? 'Page not found')
    const main = document.getElementById(MAIN_ID)
    const active = document.activeElement
    // A control that is still on the page, or an open window, keeps the focus.
    if (active !== main && (main?.contains(active) || active?.closest('[role="dialog"]'))) return
    main?.focus({ preventScroll: true })
  }, [pathname, title])
}

/**
 * A page opened from a link starts at its top, not where the last page was scrolled to.
 * Back and Forward keep the position the browser restores. Runs before the page's own
 * effects, so a page that scrolls to a section still can.
 */
function useNewPageAtTop(pathname: string) {
  const navigation = useNavigationType()
  const shown = useRef(pathname)
  useLayoutEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (navigation !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navigation])
}

/** The page inside the header and footer, which stay while it loads or if it crashes. */
export default function PageFrame() {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname}>
      <RouteTitle />
      <Suspense fallback={<PageSkeleton />}>
        <Outlet />
      </Suspense>
    </ErrorBoundary>
  )
}
