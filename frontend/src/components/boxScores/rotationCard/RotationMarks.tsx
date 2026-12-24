import { MARK_EDGE, type Tone } from '../rotation.tones'
import { markWidth, type MarkGroup } from '../fouls'
import type { MarkLayout } from './markLayout'

/** Foul, technical and ejection marks on the Rotation timeline. */

/** A small foul disc for lists, the legend and the detail line. */
export function Disc({ tone, text, size = 14 }: { tone: Tone; text: string; size?: 14 | 16 | 18 }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap font-bold leading-none tabular-nums"
      style={{
        minWidth: size,
        height: size,
        padding: text.length > 1 ? '0 3px' : 0,
        border: `1px solid ${tone.bd}`,
        borderRadius: tone.square ? (size >= 16 ? 4 : 3) : 999,
        background: tone.bg,
        color: tone.fg,
        fontSize: size >= 18 ? 11 : size >= 16 ? 10 : 9,
      }}
    >
      {text}
    </span>
  )
}

/** A marker in the lane above a row's bar, with a short stem down to it. */
export function Mark({ group, tone, layout, left, on, dim, dark, label, onPick, hover }: {
  group: MarkGroup
  tone: Tone
  layout: MarkLayout
  left: string
  on: boolean
  dim: boolean
  dark: boolean
  label: string
  onPick: () => void
  /** Desktop: hovering or focusing shows the call too. */
  hover: boolean
}) {
  const half = markWidth(group.text, layout.charPx, layout.size) / 2
  const { halo, ring } = MARK_EDGE[dark ? 'dark' : 'light']
  return (
    <button
      type="button"
      data-testid="rotation-call"
      aria-label={label}
      aria-pressed={on}
      onClick={event => {
        event.stopPropagation()
        onPick()
      }}
      onMouseEnter={hover ? onPick : undefined}
      onFocus={hover ? onPick : undefined}
      className="absolute top-0 z-[4] -translate-x-1/2 cursor-pointer whitespace-nowrap p-0 text-center font-bold tabular-nums before:absolute before:-inset-x-1.5 before:-bottom-1 before:-top-1.5 before:content-[''] hover:brightness-110 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      style={{
        left: `clamp(${half}px, ${left}, calc(100% - ${half}px))`,
        minWidth: layout.size,
        height: layout.size,
        padding: group.text.length > 1 ? '0 4px' : 0,
        border: `1px solid ${tone.bd}`,
        borderRadius: tone.square ? 4 : 999,
        background: tone.bg,
        color: tone.fg,
        fontSize: layout.font,
        lineHeight: `${layout.size - 2}px`,
        boxShadow: on ? `0 0 0 2px ${halo}, 0 0 0 4px ${ring}` : `0 0 0 1.5px ${halo}`,
        opacity: dim ? 0.45 : 1,
      }}
    >
      {group.text}
      <span aria-hidden="true" className="absolute left-1/2 top-full -ml-px h-1 w-0.5" style={{ background: tone.bd }} />
    </button>
  )
}

export function Discs({ discs }: { discs: { tone: Tone; text: string }[] }) {
  return (
    <>
      {discs.map((disc, i) => <Disc key={i} tone={disc.tone} text={disc.text} />)}
    </>
  )
}
