import { useSyncExternalStore } from 'react'

/** The exact opposite of Tailwind's `sm:` (40rem), so it always agrees with the classes. */
const BELOW_SM = 'not all and (min-width: 40rem)'

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(BELOW_SM)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

/** True where Tailwind's `sm:` styles do not apply. */
export function useIsBelowSm(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(BELOW_SM).matches)
}
