import { useEffect, useState } from 'react'

const SECONDS = 3

/** "Auto next": once a round is won, counts down and starts the next one. */
export function useAutoNext(won: boolean, goNext: () => void) {
  const [on, setOn] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)

  useEffect(() => {
    if (!won || !on) return
    // Starts the visible countdown alongside the interval that drives it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCountdown(SECONDS)
    const t = setInterval(() => {
      setCountdown((c) => {
        if (c == null) return null
        if (c <= 1) {
          clearInterval(t)
          goNext()
          return null
        }
        return c - 1
      })
    }, 1000)
    return () => {
      clearInterval(t)
      setCountdown(null)
    }
  }, [won, on, goNext])

  return { autoNext: on, setAutoNext: setOn, countdown }
}
