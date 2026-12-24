import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router'
import { usePageTitle } from '../hooks/usePageTitle'
import ErrorBoundary from './ErrorBoundary'
import PageSkeleton from './PageSkeleton'
import { titleForPath } from './pageTitles'

/** Before the page, so a page that names itself (its effect runs later) wins. */
function RouteTitle() {
  usePageTitle(titleForPath(useLocation().pathname))
  return null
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
