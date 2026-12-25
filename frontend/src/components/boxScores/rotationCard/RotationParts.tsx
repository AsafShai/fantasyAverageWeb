import type { ReactNode } from 'react'
import { makeScale, axis, stretchCalls, signed, type View } from './rotationView'
import { FOUL_TONES, type Palette } from '../rotation.tones'
import { spanPlusMinus, rangeLabel, mmss, clockLabel, type Rotation, type Side } from '../rotation'
import { summary, pmClass, type Shared } from './rotationText'
import type { FoulEvent } from '../fouls'
import { Disc, Discs } from './RotationMarks'
import { ON_COURT_DOT_CLASS } from '../fantasyLineupMark'
import { Button, Toggle } from '../../../ui'

// ── pieces ──

export function Check({ on, color, size }: { on: boolean; color: string; size: 'sm' | 'md' }) {
  const box = size === 'md' ? 'h-[18px] w-[18px] rounded' : 'h-3.5 w-3.5 rounded-[3px]'
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center border-[1.5px] ${box} ${on ? '' : 'border-mark'}`}
      style={on ? { background: color, borderColor: color } : undefined}
    >
      <svg aria-hidden="true" width={size === 'md' ? 12 : 10} height={size === 'md' ? 12 : 10} viewBox="0 0 12 12" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: on ? 1 : 0 }}>
        <path d="M2.5 6.2l2.3 2.3 4.7-5" />
      </svg>
    </span>
  )
}

/** Track background: minute lines, period breaks, hatched future, now line. `bare` drops the fill and minute lines. */
export function Track({ view, height, colors, rotation, compact, bare = false, children }: {
  view: View
  height: number
  colors: Palette
  rotation: Rotation
  compact: boolean
  bare?: boolean
  children: ReactNode
}) {
  const scale = makeScale(view)
  const { grid, breaks } = axis(view, compact)
  const now = rotation.live ? rotation.now : null
  const futureFrom = now != null && now < view.w1 ? Math.max(now, view.w0) : null
  return (
    <div className="relative w-full rounded-[3px]" style={{ height, background: bare ? 'transparent' : colors.track }}>
      {!bare && grid.map(line => (
        <span key={`g${line.at}`} aria-hidden="true" className="absolute inset-y-0 w-px bg-surface" style={{ left: scale.left(line.at), opacity: line.faint ? 0.5 : 1 }} />
      ))}
      {futureFrom != null && (
        <span
          aria-hidden="true"
          data-testid="rotation-future"
          className="absolute inset-y-0 right-0 rounded-r-[3px]"
          style={{ left: scale.left(futureFrom), background: `repeating-linear-gradient(135deg, ${colors.hatch} 0 2px, transparent 2px 6px)` }}
        />
      )}
      {breaks.map(line => (
        <span
          key={`b${line.at}`}
          aria-hidden="true"
          className={`absolute w-px ${compact ? '-top-1 -bottom-1' : '-top-[7px] -bottom-[7px]'} ${line.half ? 'bg-mark' : 'bg-track-3'}`}
          style={{ left: scale.left(line.at) }}
        />
      ))}
      {children}
      {now != null && now > view.w0 && now < view.w1 && (
        <span aria-hidden="true" data-testid="rotation-now" className="absolute -top-1 -bottom-1 z-[3] -ml-px w-0.5 bg-bad" style={{ left: scale.left(now) }} />
      )}
    </div>
  )
}

export function Legend({ shared, compact, merged }: { shared: Shared; compact: boolean; merged: boolean }) {
  const { colors, cmp, rotation, fouls, showFouls, dark } = shared
  const multi = cmp.picked.length >= 2
  const swatch = (background: string) => <span aria-hidden="true" className="inline-block h-2 w-3.5 rounded-sm" style={{ background }} />
  const calls = fouls && showFouls ? [...fouls.players.values()].flat().concat(fouls.team) : []
  const has = (test: (event: FoulEvent) => boolean) => calls.some(test)
  const tones = FOUL_TONES[dark ? 'dark' : 'light']
  const item = 'inline-flex items-center gap-1.5'
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-2xs leading-relaxed text-muted">
      <span className={item}>{swatch(colors.bar)}On the floor</span>
      {multi && (
        <>
          <span className={item}>{swatch(colors.solo)}{compact ? 'Without the others' : 'On without the others'}</span>
          <span className={item}>{swatch(colors.together)}{compact ? 'Together' : 'All picked players on together'}</span>
        </>
      )}
      {calls.length > 0 && (
        <>
          <span className={item}><Disc tone={tones.foul} text="2" />Foul number</span>
          <span className="inline-flex items-center gap-1"><Disc tone={tones.four} text="4" /><Disc tone={tones.five} text="5" /><span className="ml-0.5">{compact ? 'Trouble' : 'Foul trouble'}</span></span>
          {has(event => event.num >= 6) && <span className={item}><Disc tone={tones.six} text="6" />Fouled out</span>}
          {has(event => event.flagrant > 0) && <span className={item}><Disc tone={tones.five} text="5F" />Flagrant, counts as a foul</span>}
          {has(event => event.type === 'technical') && (
            <span className="inline-flex items-center gap-1">
              <Disc tone={tones.tech} text="T" />
              {has(event => event.tech > 1) && <Disc tone={tones.tech} text="T2" />}
              <span className="ml-0.5">{has(event => event.tech > 1) ? 'Technical, 2nd technical' : 'Technical'}{compact ? '' : ' (not one of the six)'}</span>
            </span>
          )}
          {has(event => event.type === 'ejection') && <span className={item}><Disc tone={tones.eject} text="EJ" />Ejected</span>}
          {merged && <span className={item}><Disc tone={tones.foul} text="1·2" />{compact ? 'Close together: zoom in to split' : 'Too close to show apart'}</span>}
        </>
      )}
      {rotation.live && (
        <>
          <span className={item}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />On the court now</span>
          <span className={item}><span aria-hidden="true" className="h-3 w-0.5 bg-bad" />Game clock</span>
          <span className={item}>
            <span aria-hidden="true" className="inline-block h-2 w-3.5 rounded-sm" style={{ background: `repeating-linear-gradient(135deg, ${colors.hatch} 0 2px, transparent 2px 6px)` }} />
            Still to play
          </span>
        </>
      )}
      {!compact && (
        <span className={item}><span aria-hidden="true" className="h-3 w-px bg-mark" />Quarter break</span>
      )}
      <span>
        From the play-by-play.{compact ? '' : fouls ? ' MIN and PF are the official box score;' : ' MIN is the official box score;'} +/- is the score change while on the floor.
      </span>
    </div>
  )
}

export function StretchList({ shared, label, compact }: { shared: Shared; label: string; compact: boolean }) {
  const s = summary(shared)
  const multi = shared.cmp.picked.length >= 2
  const withFouls = Boolean(shared.fouls && shared.showFouls)
  if (s.list.length === 0) return null
  if (compact) {
    return (
      <div role="table" aria-label={label}>
        {s.list.map((x, i) => {
          const pm = spanPlusMinus(shared.side, x)
          const discs = withFouls ? stretchCalls(shared, x).flatMap(chip => chip.discs) : []
          return (
            <div role="row" key={x.start} className="flex items-center gap-2 py-1 text-compact tabular-nums">
              <span role="cell" className="w-3.5 shrink-0 text-muted">{i + 1}</span>
              <span role="cell" className="min-w-0 flex-1 truncate text-ink-3">{rangeLabel(x)}</span>
              {withFouls && <span role="cell" className="flex shrink-0 justify-end gap-[3px]"><Discs discs={discs} /></span>}
              <span role="cell" className="w-11 shrink-0 text-right font-semibold text-ink">{mmss(x.end - x.start)}</span>
              <span role="cell" className={`w-8 shrink-0 text-right font-semibold ${pmClass(pm)}`}>{signed(pm)}</span>
            </div>
          )
        })}
      </div>
    )
  }
  const cols = withFouls
    ? 'grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_56px_44px_minmax(0,1.5fr)] gap-2'
    : 'grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1fr)_56px_44px] gap-2'
  return (
    <div role="table" aria-label={label} className={`mt-2.5 ${withFouls ? 'max-w-[780px]' : 'max-w-[520px]'} border-t border-line`}>
      <div role="row" className={`${cols} pb-1 pt-1.5 text-3xs font-semibold uppercase tracking-wider text-muted`}>
        <span role="columnheader">#</span>
        <span role="columnheader">{multi ? 'Together from' : 'In'}</span>
        <span role="columnheader">{multi ? 'Until' : 'Out'}</span>
        <span role="columnheader" className="text-right">Time</span>
        <span role="columnheader" className="text-right">+/-</span>
        {withFouls && <span role="columnheader" className="pl-3.5">Fouls</span>}
      </div>
      {s.list.map((x, i) => {
        const pm = spanPlusMinus(shared.side, x)
        const chips = withFouls ? stretchCalls(shared, x) : []
        return (
          <div role="row" key={x.start} className={`${cols} items-center py-0.5 tabular-nums`}>
            <span role="cell" className="text-muted">{i + 1}</span>
            <span role="cell">{clockLabel(x.start)}</span>
            <span role="cell">{x.open ? 'Now' : clockLabel(x.end, true)}</span>
            <span role="cell" className="text-right font-semibold text-ink">{mmss(x.end - x.start)}</span>
            <span role="cell" className={`text-right font-semibold ${pmClass(pm)}`}>{signed(pm)}</span>
            {withFouls && (
              <span role="cell" className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-3.5">
                {chips.length === 0 && <span className="text-faint">—</span>}
                {chips.map(chip => (
                  <span key={chip.key} className="inline-flex items-center gap-[3px] text-2xs text-ink-4">
                    <Discs discs={chip.discs} />
                    <span className="ml-0.5">{chip.when}</span>
                  </span>
                ))}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** "+/- −12 · box score −10 (i)": the stint total, and ESPN's official number when it differs. */
export function PlusMinusNote({ boxPm, open, setOpen }: { boxPm: number; open: boolean; setOpen: (open: boolean) => void }) {
  return (
    <>
      <span className="text-muted">box score </span>
      <b className={pmClass(boxPm)}>{signed(boxPm)}</b>
      <Button size="bare"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Why two +/- numbers?"
        className="ml-1 inline-grid h-4 w-4 place-items-center rounded-full border border-line-strong align-[-2px] text-3xs font-bold leading-none text-muted hover:border-muted hover:text-ink-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        i
      </Button>
    </>
  )
}

export function FoulsToggle({ on, set, compact }: { on: boolean; set: (on: boolean) => void; compact: boolean }) {
  return (
    <Toggle look="outline" on={on}
      onClick={() => set(!on)} className={
        compact
          ? 'inline-flex min-h-10 shrink-0 items-center gap-[7px] border-0 bg-transparent px-1 text-ink'
          : 'inline-flex h-[30px] items-center gap-[7px] rounded-full border-line-strong bg-surface pl-[9px] pr-3 text-ink hover:border-mark'
      }
    >
      <Check on={on} color="var(--ui-alt)" size={compact ? 'md' : 'sm'} />
      {compact ? 'Fouls' : 'Fouls on the timeline'}
    </Toggle>
  )
}

// ── desktop ──

export type Detail =
  | { side: Side; kind: 'stint'; id: string; index: number }
  | { side: Side; kind: 'call'; id: string; orders: number[] }
