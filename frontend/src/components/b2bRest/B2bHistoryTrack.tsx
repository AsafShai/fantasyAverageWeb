import { useId, useState, useRef, useCallback, useEffect, type CSSProperties, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import type { B2bLegSummary, B2bSetSummary } from '../../types/api'
import { MOBILE_B2B_VISIBLE_MAX, DESKTOP_B2B_VISIBLE_MAX } from './useB2bPlayers'
import { useEscape } from '../../ui'

export function B2bSetHighlightBar({
  count,
  value,
  onChange,
}: {
  count: number
  value: number | null
  onChange: (next: number | null) => void
}) {
  const labelId = useId()
  return (
    <div className="b2b-rest-pick" role="toolbar" aria-label="Highlight a team B2B set across players">
      <span className="b2b-rest-pick-label" id={labelId}>
        Highlight set
      </span>
      <div className="b2b-rest-pick-chips" role="group" aria-labelledby={labelId}>
        {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className={`b2b-rest-pick-chip${value === n ? ' b2b-rest-pick-chip--on' : ''}`}
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
          >
            B2B #{n}
          </button>
        ))}
      </div>
      {value != null ? (
        <button type="button" className="b2b-rest-pick-reset" onClick={() => onChange(null)}>
          Reset
        </button>
      ) : null}
    </div>
  )
}

function formatB2bLegLine(leg: B2bLegSummary): string {
  const d = new Date(`${leg.date}T12:00:00`)
  const when = Number.isNaN(d.getTime())
    ? leg.date
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const played = leg.player_played
    ? `Played · ${
        leg.player_minutes != null && leg.player_minutes >= 1
          ? `${Math.round(leg.player_minutes)} min`
          : '<1 min'
      }`
    : 'Did not play'
  return `${when} vs ${leg.opponent_abbreviation} · ${played}`
}

function B2bSetTip({ legs, style }: { legs: B2bLegSummary[]; style: { top: number; left: number } }) {
  return (
    <div className="b2b-seg-tip" style={style} role="tooltip">
      <ul className="b2b-seg-tip-list">
        {legs.map((leg) => (
          <li
            key={`${leg.date}-${leg.opponent_abbreviation}`}
            className={leg.player_played ? 'b2b-seg-tip-leg b2b-seg-tip-leg--played' : 'b2b-seg-tip-leg b2b-seg-tip-leg--sat'}
          >
            {formatB2bLegLine(leg)}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function B2bFrac({ satOnce, participated }: { satOnce: number; participated: number }) {
  return (
    <span className="b2b-rest-frac" title="Split nights / B2Bs played" role="img" aria-label={`${satOnce} split nights of ${participated} back-to-backs`}>
      {satOnce}
      <span className="b2b-rest-frac-dim">/</span>
      {participated}
    </span>
  )
}

export function B2bHistoryTrack({
  sets,
  satOnce,
  participated,
  detail,
  mobile,
  highlightedB2b,
}: {
  sets: B2bSetSummary[]
  satOnce: number
  participated: number
  detail?: string
  mobile?: boolean
  highlightedB2b: number | null
}) {
  const aria = `${satOnce} of ${participated} back-to-backs with a split night. ${detail ?? ''}`.trim()
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null)
  const [tipPos, setTipPos] = useState({ top: 0, left: 0 })
  const segRefs = useRef<Array<HTMLButtonElement | null>>([])
  const activeIndex = pinnedIndex ?? hoverIndex
  const trackStyle = { '--b2b-seg-count': String(sets.length) } as CSSProperties

  const placeTip = useCallback((index: number) => {
    const el = segRefs.current[index]
    if (!el) return
    const rect = el.getBoundingClientRect()
    const width = 300
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8)
    setTipPos({ top: rect.bottom + 8, left })
  }, [])

  useEffect(() => {
    if (activeIndex == null) return
    placeTip(activeIndex)
    const onScroll = () => placeTip(activeIndex)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [activeIndex, placeTip])

  useEffect(() => {
    if (pinnedIndex == null) return
    const close = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (segRefs.current.some((el) => el?.contains(target))) return
      setPinnedIndex(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('touchstart', close)
    }
  }, [pinnedIndex])

  useEscape(pinnedIndex !== null, () => setPinnedIndex(null))

  const stopRowNav = (e: SyntheticEvent) => {
    e.stopPropagation()
  }

  return (
    <div className="b2b-rest-history" role="group" aria-label={aria} onClick={mobile ? stopRowNav : undefined}>
      <div className="b2b-rest-track-wrap" onClick={mobile ? stopRowNav : undefined}>
        <div
          className="b2b-rest-track"
          style={trackStyle}
          role="group"
          aria-label="Back-to-back set history"
          data-scroll={
            sets.length > (mobile ? MOBILE_B2B_VISIBLE_MAX : DESKTOP_B2B_VISIBLE_MAX) ? true : undefined
          }
        >
          {sets.map((set, index) => {
            const b2bNum = set.b2b_index
            const role =
              set.split
                ? `B2B #${b2bNum}: rested one game in this back-to-back`
                : `B2B #${b2bNum}: played both games in this back-to-back`
            const spotlight = highlightedB2b != null && b2bNum === highlightedB2b
            const dim = highlightedB2b != null && !spotlight
            return (
              <div
                key={b2bNum}
                className={`b2b-seg-cell${spotlight ? ' b2b-seg-cell--spotlight' : ''}${dim ? ' b2b-seg-cell--dim' : ''}`}
              >
                <button
                  type="button"
                  ref={(el) => {
                    segRefs.current[index] = el
                  }}
                  className={`b2b-seg${set.split ? ' b2b-seg--split' : ' b2b-seg--played'}${activeIndex === index ? ' b2b-seg--active' : ''}${spotlight ? ' b2b-seg--spotlight' : ''}${dim ? ' b2b-seg--dim' : ''}`}
                  // The games are in the note under the bar, which only shows them.
                  aria-label={[role, ...set.legs.map(formatB2bLegLine)].join('. ')}
                  onMouseEnter={() => {
                    setHoverIndex(index)
                    if (set.legs.length > 0) placeTip(index)
                  }}
                  onMouseLeave={() => setHoverIndex(null)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setPinnedIndex((prev) => (prev === index ? null : index))
                    if (set.legs.length > 0) placeTip(index)
                  }}
                />
                <span className="b2b-seg-num" aria-hidden>
                  B2B #{b2bNum}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {activeIndex != null && sets[activeIndex]?.legs.length
        ? createPortal(
            <B2bSetTip legs={sets[activeIndex].legs} style={{ top: tipPos.top, left: tipPos.left }} />,
            document.body,
          )
        : null}
    </div>
  )
}
