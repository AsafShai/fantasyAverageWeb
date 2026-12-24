import { useState, useEffect } from 'react'
import { Heading } from '../ui'
import { BANNER } from '../ui/tones'

const VISIBLE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

interface DeadlineCountdownProps {
  deadline: string | null
}

const DeadlineCountdown = ({ deadline }: DeadlineCountdownProps) => {
  const deadlineMs = deadline ? new Date(deadline).getTime() : null
  const [timeLeft, setTimeLeft] = useState(() => (deadlineMs ? deadlineMs - Date.now() : 0))

  useEffect(() => {
    if (!deadlineMs) return
    // Syncing with the wall clock: a new deadline starts from the time left now.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTimeLeft(deadlineMs - Date.now())
    const id = setInterval(() => {
      setTimeLeft(deadlineMs - Date.now())
    }, 1000)
    return () => clearInterval(id)
  }, [deadlineMs])

  if (!deadlineMs || timeLeft <= 0 || timeLeft > VISIBLE_WINDOW_MS) return null

  const totalSeconds = Math.floor(timeLeft / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const pad = (n: number) => String(n).padStart(2, '0')

  const label = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(deadlineMs)

  return (
    <div className={`${BANNER.deadline} rounded-lg shadow-lg p-6`}>
      <div className="text-center mb-4">
        <Heading size="page" className="text-inherit tracking-wide">Trade Deadline</Heading>
        <p className="text-white/85 mt-1">{label}</p>
      </div>
      <div className="flex justify-center gap-4">
        {[
          { value: days, label: 'Days' },
          { value: hours, label: 'Hours' },
          { value: minutes, label: 'Minutes' },
          { value: seconds, label: 'Seconds' },
        ].map(({ value, label }) => (
          <div key={label} className="flex flex-col items-center bg-white/20 rounded-xl px-5 py-4 min-w-[72px]">
            <span className="text-5xl font-bold tabular-nums leading-none">{pad(value)}</span>
            <span className="text-sm font-medium text-white/85 mt-2">{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default DeadlineCountdown
