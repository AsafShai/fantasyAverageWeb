import { useEffect, useRef, useState } from 'react'
import type { NightPlayerStatView } from './fantasyNight'
import { mapMetricLabel } from './nightScatter'

const scrollStyle = (): ScrollBehavior => (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** The map's main control: one row of stats, with a fade and an arrow while more are off the edge. */
export function NightMapStatPicker({ metrics, values, value, onChange }: { metrics: string[]; values: NightPlayerStatView; value: string; onChange: (metric: string) => void }) {
  const strip = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const labels = metrics.map(m => mapMetricLabel(m, values)), row = labels.join()

  useEffect(() => {
    const el = strip.current
    if (!el) return
    const measure = () => {
      const left = el.scrollLeft > 4, right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
      setMore(prev => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    resize?.observe(el)
    return () => {
      el.removeEventListener('scroll', measure)
      resize?.disconnect()
    }
  }, [row])

  // The picked stat stays in view with its neighbors showing. After the render, since the row may have just made room for the Z-scores switch.
  useEffect(() => {
    const el = strip.current, button = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (el && button) el.scrollTo?.({ left: button.offsetLeft - (el.clientWidth - button.offsetWidth) / 2, behavior: scrollStyle() })
  }, [value])

  return (
    <div className="relative min-w-0 flex-1">
      <div ref={strip} role="group" aria-label="Stat" className={`nm-stats ${more.left ? 'nm-more-left' : ''} ${more.right ? 'nm-more-right' : ''}`}>
        {metrics.map((m, i) => (
          <button key={m} type="button" aria-pressed={m === value} onClick={() => onChange(m)} className="nm-stat">{labels[i]}</button>
        ))}
      </div>
      {more.right && (
        // For fingers and mice only: the keyboard reaches every stat already.
        <button type="button" aria-hidden="true" tabIndex={-1} className="nm-stats-next"
          onClick={() => strip.current?.scrollBy?.({ left: strip.current.clientWidth * 0.7, behavior: scrollStyle() })}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3l5 5-5 5" /></svg>
        </button>
      )}
    </div>
  )
}
