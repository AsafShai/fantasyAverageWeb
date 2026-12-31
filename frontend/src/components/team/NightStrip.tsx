import { memo, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { cx } from '../../ui'
import { addDays } from '../../utils/slateWindow'
import { nightLabel, type StripMonth, type StripNight } from '../../utils/teamNights'

interface NightStripProps {
  months: StripMonth[]
  night: string
  tonight: string
  first: string
  last: string
  /** Games are on right now. */
  live: boolean
  onPick: (date: string) => void
  /** Arrow buttons beside the dates; a phone swipes. */
  arrows?: boolean
}

/** The night before or after with the arrow keys, a week with Page Up and Down. */
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }

const clamp = (date: string, first: string, last: string) => (date < first ? first : date > last ? last : date)

function Arrow({ way, disabled, onClick }: { way: 'before' | 'after'; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="mr-tm-arrow" aria-label={way === 'before' ? 'Night before' : 'Night after'} disabled={disabled} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={way === 'before' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  )
}

/** The dates above the players: every night of the season, how many of the roster play, and how many of those on a back-to-back. */
export function NightStrip({ months, night, tonight, first, last, live, onPick, arrows = false }: NightStripProps) {
  const strip = useRef<HTMLDivElement>(null)
  const shown = useRef<string | null>(null)
  const firstDrawn = months[0]?.nights[0]?.date
  const drawn = months.some(month => month.nights.some(item => item.date === night))

  // The picked night is always in view: at once when the page opens or more months arrive, gliding after a step.
  useLayoutEffect(() => {
    const box = strip.current
    const picked = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !picked || box.clientWidth === 0) return
    const left = Math.max(0, picked.offsetLeft - (box.clientWidth - picked.offsetWidth) / 2)
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (shown.current === null || shown.current === night || calm) box.scrollLeft = left
    else box.scrollTo?.({ left, behavior: 'smooth' })
    shown.current = night
  }, [night, firstDrawn, drawn])

  const byKey = useRef(false)
  useEffect(() => {
    if (!byKey.current) return
    byKey.current = false
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [night])
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key]
    if (!step || event.target instanceof HTMLInputElement) return
    event.preventDefault()
    byKey.current = true
    onPick(clamp(addDays(night, step), first, last))
  }

  return (
    <div className="mr-tm-nights">
      {arrows && <Arrow way="before" disabled={night <= first} onClick={() => onPick(addDays(night, -1))} />}
      <div className="mr-tm-strip-box">
        <div ref={strip} className={cx('mr-tm-strip mr-noscroll', night !== tonight && 'mr-has-today')} role="group" aria-label="Pick a night" onKeyDown={onKeyDown} data-testid="night-strip">
          {months.map(month => (
            <div key={month.key} className="mr-tm-month" role="group" aria-label={month.name}>
              <label className="mr-tm-month-label" title={`${month.name}: jump to a date`}>
                <b>{month.label}</b>
                <i aria-hidden="true">▾</i>
                <input
                  type="date"
                  aria-label={`Jump to a date, ${month.name}`}
                  tabIndex={night.startsWith(month.key) ? 0 : -1}
                  value={night}
                  min={first}
                  max={last}
                  onClick={event => { try { event.currentTarget.showPicker() } catch { /* the browser opens it itself */ } }}
                  onChange={event => { if (event.target.value) onPick(clamp(event.target.value, first, last)) }}
                />
              </label>
              {month.nights.map(item => (
                <Night key={item.date} night={item} picked={item.date === night} live={live && item.today} onPick={onPick} />
              ))}
            </div>
          ))}
        </div>
        {night !== tonight && (
          <button type="button" className="mr-tm-totoday" onClick={() => onPick(tonight)}>Today</button>
        )}
      </div>
      {arrows && <Arrow way="after" disabled={night >= last} onClick={() => onPick(addDays(night, 1))} />}
    </div>
  )
}

const Night = memo(function Night({ night, picked, live, onPick }: {
  night: StripNight
  picked: boolean
  live: boolean
  onPick: (date: string) => void
}) {
  const { count } = night
  return (
    <button
      type="button"
      className={cx('mr-tm-night', night.today && 'mr-tonight', live && 'mr-live-now', count?.play === 0 && 'mr-none')}
      aria-pressed={picked}
      aria-label={nightLabel(night)}
      tabIndex={picked ? 0 : -1}
      onClick={() => onPick(night.date)}
    >
      <span>{night.today ? 'Today' : night.weekday}</span>
      <b>{night.day}</b>
      <span className="mr-tm-night-n">{count ? (count.play ? `${count.play} play` : 'none') : ''}</span>
      <span className="mr-tm-night-b2b">{count?.b2b ? `${count.b2b} b2b` : ''}</span>
    </button>
  )
})
