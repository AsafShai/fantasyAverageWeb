import { useCallback, useState } from 'react'

/** Called by a poster that loads its own data: its content key and message, or LOADING_KEY. */
export type OnShareReady = (key: string, text: string | undefined) => void

export const LOADING_KEY = 'loading'

/** What ShareCardButton needs to know about a poster that loads its own data. */
export function useShareContent(): { onReady: OnShareReady; share: { contentKey: string; pending: boolean; shareText: string | undefined } } {
  const [contentKey, setContentKey] = useState(LOADING_KEY)
  const [shareText, setShareText] = useState<string | undefined>()
  const onReady = useCallback<OnShareReady>((key, text) => {
    setContentKey(key)
    setShareText(text)
  }, [])
  return { onReady, share: { contentKey, pending: contentKey === LOADING_KEY, shareText } }
}

interface QueryState {
  data?: unknown
  isError: boolean
  isLoading: boolean
  isFetching: boolean
  isUninitialized: boolean
}

/** True until a query has data or failed. */
export function isWaiting(query: QueryState): boolean {
  return query.data == null && !query.isError && (query.isLoading || query.isFetching || query.isUninitialized)
}
