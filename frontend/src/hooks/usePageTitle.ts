import { useEffect } from 'react'

export const SITE_NAME = 'Fantasy League'

/** Names the browser tab after the page: "Players · Fantasy League". Nothing named: the site alone. */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE_NAME}` : SITE_NAME
  }, [title])
}
