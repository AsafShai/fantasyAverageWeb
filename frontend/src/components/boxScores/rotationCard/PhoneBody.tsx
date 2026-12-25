import { useState } from 'react'
import {
  gameView,
  periodView,
  makeScale,
  axis,
  callsOf,
  teamCalls,
  pickFouls,
  boxPlusMinus,
  signed,
  PM_NOTE,
  stintStyle,
  groupsOf,
  isMine,
  boxPf,
  togglePick,
  sharedSegments,
  toneFor,
  describeCall,
  TEAM_ROW,
  teamName,
  type CallView,
} from './rotationView'
import { Disc, Mark } from './RotationMarks'
import { PHONE_GAME_MARK, PHONE_PERIOD_MARK, rowMarks } from './markLayout'
import { PlusMinusNote, StretchList, FoulsToggle, Track, Check, Legend } from './RotationParts'
import { summary, pmClass, pfClass, type Shared } from './rotationText'
import { clockLabel, periodStart, periodEnd, periodName, mmss, type Side } from '../rotation'
import { useTrackWidth } from './rotationSettings'
import { ejection, callTitle, callWhat, type MarkGroup } from '../fouls'
import { OUT_CHIP, type Tone } from '../rotation.tones'
import { Toggle, Button } from '../../../ui'
import { ON_COURT_MARK_TEXT_CLASS, ON_COURT_DOT_CLASS } from '../fantasyLineupMark'

// ── phone ──

/** A tapped marker's call, under its row. */
function Callout({ call, onClose }: { call: CallView; onClose: () => void }) {
  return (
    <div
      aria-live="polite"
      data-testid="rotation-callout"
      className={`mx-1 mb-2.5 flex items-start gap-2 rounded-lg border py-2 pl-2.5 pr-0.5 text-xs text-ink-3 ${call.ejected ? 'border-line-red bg-tint-red' : 'border-line bg-surface'}`}
    >
      <Disc tone={call.tone} text={call.group.text} size={18} />
      <div className="min-w-0 flex-1">
        <p className="text-compact font-bold leading-snug" style={{ color: call.tone.text }}>{call.title}</p>
        <p className="mt-0.5 leading-snug tabular-nums">{call.what}</p>
        <p className={`mt-0.5 ${call.ejected ? 'font-bold text-on-chip-red' : 'text-muted'}`}>{call.after}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close call details"
        className="-my-2 grid h-10 w-10 shrink-0 place-items-center text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3l6 6M9 3l-6 6" /></svg>
      </button>
    </div>
  )
}

export function PhoneBody({ shared, zoom, setZoom }: { shared: Shared; zoom: number; setZoom: (period: number) => void }) {
  const { rotation, rot, colors, cmp, picks, setPicks, mineIds, fouls, showFouls, setShowFouls, dark, side, team } = shared
  const [details, setDetails] = useState(false)
  const [call, setCall] = useState<{ side: Side; id: string; orders: number[] } | null>(null)
  const [pmOpen, setPmOpen] = useState(false)
  const [axisRef, trackWidth] = useTrackWidth(330)
  const now = rotation.live ? rotation.now : null
  const views = [gameView(rotation), ...Array.from({ length: rotation.periods }, (_, i) => periodView(i + 1))]
  const view = zoom === 0 ? views[0] : views[zoom] ?? views[0]
  const scale = makeScale(view)
  const { ticks } = axis(view, true)
  const n = cmp.picked.length
  const s = summary(shared)
  const sharedInView = cmp.shared.filter(x => scale.inView(x) > 0.5)
  const nowShown = now != null && now > view.w0 && now < view.w1
  const nowNote = now != null && nowShown && zoom !== 0 ? ` · now ${clockLabel(now).split(' ')[1]}` : ''
  const columns = `1.4fr repeat(${views.length - 1}, minmax(0, 1fr))`
  const lane = Boolean(fouls && showFouls)
  const layout = zoom === 0 ? PHONE_GAME_MARK : PHONE_PERIOD_MARK
  const laneH = lane ? layout.size + 4 + 18 : 18
  const activeCall = call && call.side === side ? call : null

  const rows = new Map(rot.players.map(player => {
    const { events, numbered } = callsOf(shared, player)
    return [player.id, { events, numbered, marks: lane ? rowMarks(events, numbered, view, trackWidth, layout) : [] }]
  }))
  const teamEvents = lane ? teamCalls(shared) : []
  const teamMarks = rowMarks(teamEvents, true, view, trackWidth, layout)
  const merged = [...rows.values()].some(row => row.marks.some(mark => mark.events.length > 1)) || teamMarks.some(mark => mark.events.length > 1)
  const isOn = (id: string, group: MarkGroup) => Boolean(activeCall && activeCall.id === id && group.events.some(event => activeCall.orders.includes(event.order)))
  const tap = (id: string, group: MarkGroup) => () => setCall(isOn(id, group) ? null : { side, id, orders: group.events.map(event => event.order) })

  const single = n === 1 ? cmp.picked[0] : null
  const foulFacts = single ? pickFouls(shared, single) : { text: '', alert: '' }
  const boxPm = single && !rotation.live ? boxPlusMinus(single.player.plus_minus) : null
  const pmDiffers = boxPm != null && boxPm !== s.pm

  const marks = (id: string, list: MarkGroup[], tone: (group: MarkGroup) => Tone, label: (group: MarkGroup) => string, dim: boolean) =>
    list.map(mark => (
      <Mark
        key={mark.events[0].order}
        group={mark}
        tone={tone(mark)}
        layout={layout}
        left={scale.left(mark.at)}
        on={isOn(id, mark)}
        dim={dim}
        dark={dark}
        label={label(mark)}
        onPick={tap(id, mark)}
        hover={false}
      />
    ))

  return (
    <>
      <div role="group" aria-label="Zoom the timeline" className="grid gap-[3px] rounded-[10px] bg-sunken-2 p-[3px]" style={{ gridTemplateColumns: columns }}>
        {views.map((v, i) => {
          const pressed = i === zoom
          const disabled = now != null && i > 0 && v.w0 >= now
          return (
            <Toggle
              on={pressed}
              look="tray"
              key={v.label}
              onClick={() => setZoom(i)}
              disabled={disabled}
              className="rounded-lg min-h-10 text-compact font-semibold"
            >
              {v.label}
            </Toggle>
          )
        })}
      </div>

      <div
        aria-live="polite"
        data-testid="rotation-summary"
        className="sticky top-[calc(var(--mr-hdr-h,0px)+8px)] z-[5] mt-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-xs text-ink-3 shadow-md"
      >
        {n === 0 ? (
          <p className="flex min-h-6 items-center gap-2 text-muted">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5" /><path d="M5.5 8.2l1.8 1.8 3.4-3.6" /></svg>
            Tap players to see how long they {rotation.live ? 'have shared' : 'shared'} the floor.{lane ? ' Tap a marker for the call.' : ''}
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className={`min-w-0 truncate text-2xs font-bold uppercase tracking-wide ${s.together ? 'text-good-strong' : 'text-muted'}`}>
                {s.together ? `Together · ${s.name}` : s.name}
              </span>
              <button
                type="button"
                onClick={() => setPicks([])}
                className="min-h-10 shrink-0 px-1 text-compact font-semibold text-alt-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mr-num text-[26px] font-bold leading-none tabular-nums text-ink">{s.total}</span>
              <b className={`text-[15px] tabular-nums ${pmClass(s.pm)}`}>{signed(s.pm)}</b>
              <Button variant="raised" size="bare"
                onClick={() => setDetails(!details)}
                aria-expanded={details}
                className="ml-auto inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-xs font-semibold text-ink shadow-none"
              >
                Details
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={details ? { transform: 'rotate(180deg)' } : undefined}><path d="M4 6l4 4 4-4" /></svg>
              </Button>
            </div>
            <p className="mt-1 text-muted">
              {s.together
                ? [`${s.count}${rotation.live ? ' so far' : ''}`, rotation.live ? s.nowNote : s.pct].filter(Boolean).join(' · ')
                : [`${rotation.live ? 'So far' : 'On the floor'} · ${s.count}`, foulFacts.text, s.nowNote].filter(Boolean).join(' · ')}
              {foulFacts.alert && <> · <b className="text-on-chip-red">{foulFacts.alert}</b></>}
            </p>
            {pmDiffers && (
              <p className="mt-0.5 tabular-nums">
                <span className="text-muted">+/- {signed(s.pm)} on the floor · </span>
                <PlusMinusNote boxPm={boxPm} open={pmOpen} setOpen={setPmOpen} />
              </p>
            )}
            {pmDiffers && pmOpen && <p data-testid="rotation-pm-note" className="mt-1 text-muted">{PM_NOTE}</p>}
            {details && (
              <div className="mt-2 border-t border-line pt-2">
                {n >= 2 && (
                  <div className="mb-2 flex flex-col gap-0.5 tabular-nums text-muted">
                    {s.shares.map(x => (
                      <span key={x.name}><b className="font-semibold text-ink-3">{x.name}</b> {x.own} {rotation.live ? 'so far' : 'on the floor'} · {x.pct} of it together</span>
                    ))}
                  </div>
                )}
                <StretchList shared={shared} label={n >= 2 ? 'Stretches on the floor together' : 'Stints'} compact />
                {n >= 2 && cmp.shared.length === 0 && <p className="text-muted">They were never on the floor at the same time.</p>}
              </div>
            )}
          </>
        )}
      </div>

      <div className="mt-3 px-1">
        <div ref={axisRef} className="relative" aria-hidden="true" style={{ height: zoom === 0 ? 30 : 14 }}>
          {zoom === 0 && view.periods.map(period => (
            <span
              key={period}
              className="absolute top-0 -translate-x-1/2 text-2xs font-bold text-ink-3"
              style={{ left: scale.left((periodStart(period) + periodEnd(period)) / 2) }}
            >
              {periodName(period)}
            </span>
          ))}
          {ticks.map((tick, i) => (
            <span
              key={`${tick.at}-${i}`}
              className={`absolute text-3xs tabular-nums ${tick.strong && zoom !== 0 ? 'font-semibold text-ink-3' : 'text-muted'} ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
              style={{ left: scale.left(tick.at), top: zoom === 0 ? 17 : 0 }}
            >
              {tick.label}
            </span>
          ))}
          {nowShown && (
            <span className="absolute -bottom-[7px] -ml-1 h-0 w-0 border-x-4 border-t-[5px] border-x-transparent border-t-bad" style={{ left: scale.left(now!) }} />
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-3xs text-muted">
            {zoom === 0 ? 'Minutes left in each quarter' : `${view.label} · minutes left${nowNote}`}
          </p>
          {fouls && <FoulsToggle on={showFouls} set={setShowFouls} compact />}
        </div>
      </div>

      {n >= 2 && (
        <div className="mt-2 rounded-lg bg-tint-emerald px-1 py-2" data-testid="rotation-together">
          <div className="mb-1.5 flex min-w-0 items-baseline gap-1.5">
            <span className="text-compact font-bold text-good-strong">Together</span>
            <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{s.name}</span>
            <span className="text-compact font-bold tabular-nums text-good-strong">
              {zoom === 0 ? mmss(cmp.sharedSeconds) : `${mmss(sharedInView.reduce((sum, x) => sum + scale.inView(x), 0))} in ${view.label}`}
            </span>
          </div>
          <Track view={view} height={18} colors={colors} rotation={rotation} compact>
            {sharedInView.map(x => {
              const a = Math.max(x.start, view.w0)
              const b = Math.min(x.end, view.w1)
              return (
                <span
                  key={x.start}
                  className="absolute inset-y-0 flex min-w-[2px] items-center justify-center overflow-hidden whitespace-nowrap text-3xs font-bold tabular-nums"
                  style={{ ...stintStyle(scale, a, b, colors.together, x.open && b === x.end), color: colors.togetherInk }}
                >
                  {(b - a) / scale.span >= 0.085 ? mmss(b - a) : ''}
                </span>
              )
            })}
          </Track>
        </div>
      )}

      {groupsOf(rot).map(group => (
        <div key={group.label}>
          <p className="px-1 pb-1 pt-3 text-3xs font-semibold uppercase tracking-wider text-muted">{group.label}</p>
          {group.players.map(player => {
            const picked = picks.includes(player.id)
            const mode = n === 0 ? 'all' : picked ? 'picked' : 'dim'
            const split = mode === 'picked' && n >= 2
            const base = mode === 'dim' ? colors.dim : split ? colors.solo : colors.bar
            const shown = player.stints.reduce((sum, x) => sum + scale.inView(x), 0)
            const mine = isMine(mineIds, player.id)
            const onCourt = rotation.live && player.player.on_court
            const row = rows.get(player.id)!
            const ejected = ejection(row.events)
            const pf = boxPf(player.player.pf)
            const tag = ejected ? 'Ejected' : pf != null && pf >= 6 ? 'Fouled out' : ''
            const activeGroup = row.marks.find(mark => isOn(player.id, mark))
            const toggle = () => togglePick(shared, player.id)
            return (
              <div
                key={player.id}
                data-testid="rotation-row"
                className={`rounded-md border-t border-line-soft ${mine ? 'bg-tint-blue shadow-mine' : picked ? 'bg-sunken' : ''}`}
              >
                <button
                  type="button"
                  onClick={toggle}
                  aria-pressed={picked}
                  aria-label={`${picked ? 'Remove' : 'Compare'} ${player.player.name}${onCourt ? ', on the court' : ''}, ${player.player.min || 0} minutes${rotation.live ? ' so far' : ''}${fouls && pf != null ? `, ${pf} personal ${pf === 1 ? 'foul' : 'fouls'}` : ''}${tag ? `, ${tag.toLowerCase()}` : ''}`}
                  className="flex w-full min-w-0 items-center gap-2 px-1 pt-[9px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Check on={picked} color={colors.bar} size="md" />
                  <span className="w-[18px] shrink-0 text-right text-2xs font-medium tabular-nums text-muted">{player.player.jersey}</span>
                  <span className={`min-w-0 truncate text-compact ${mode === 'dim' ? 'font-medium text-muted' : picked ? 'font-bold text-ink' : 'font-medium text-ink'}`}>
                    {player.player.name}
                  </span>
                  {onCourt && (
                    <span className={`inline-flex shrink-0 items-center gap-1 text-3xs font-bold uppercase tracking-wide ${ON_COURT_MARK_TEXT_CLASS}`}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />On
                    </span>
                  )}
                  {/* Fouled out shows as a red "6 PF"; an ejection gets the EJ tag, short enough to keep the name. */}
                  {fouls && ejected && <span aria-hidden="true" className={`shrink-0 rounded-[3px] px-1 text-3xs font-bold leading-4 ${OUT_CHIP}`}>EJ</span>}
                  <span className="flex-1" />
                  <span className={`shrink-0 text-compact font-semibold tabular-nums ${mode === 'dim' || shown === 0 ? 'text-muted' : 'text-ink'}`}>
                    {zoom === 0 ? (player.player.min || '—') : shown > 0 ? mmss(shown) : '—'}
                    {zoom === 0 && <span className="ml-[3px] text-2xs font-medium text-muted">min</span>}
                  </span>
                  {fouls && pf != null && (
                    <span className={`min-w-[38px] shrink-0 text-center text-2xs leading-[18px] tabular-nums ${pf >= 4 ? pfClass(pf) : 'font-medium text-muted'}`}>
                      {pf} PF
                    </span>
                  )}
                </button>
                {/* Tapping the bar picks the player too, as the name does. */}
                <div className="px-1 pb-2.5 pt-1.5" onClick={toggle}>
                  <div className="relative" style={{ height: laneH }}>
                    <div className="absolute inset-x-0 bottom-0">
                      <Track view={view} height={18} colors={colors} rotation={rotation} compact>
                        {player.stints.filter(x => scale.inView(x) > 0.5).map(stint => {
                          const a = Math.max(stint.start, view.w0)
                          const b = Math.min(stint.end, view.w1)
                          const segments = split ? sharedSegments(cmp.shared, a, b) : []
                          const label = !split && mode !== 'dim' && (b - a) / scale.span >= 0.085 ? mmss(b - a) : ''
                          return (
                            <span key={stint.start} className="absolute inset-y-0 min-w-[2px] overflow-hidden" style={stintStyle(scale, a, b, base, stint.open && b === stint.end)}>
                              {segments.map(seg => (
                                <span key={seg.left} className="absolute inset-y-0" style={{ left: seg.left, width: seg.width, background: colors.bar }} />
                              ))}
                              <span className="absolute inset-0 flex items-center justify-center overflow-hidden whitespace-nowrap text-3xs font-semibold tabular-nums" style={{ color: colors.ink }}>
                                {label}
                              </span>
                            </span>
                          )
                        })}
                      </Track>
                    </div>
                    {marks(
                      player.id,
                      row.marks,
                      mark => toneFor(mark.events, row.numbered, dark),
                      mark => `${player.player.name}, ${callTitle(mark.events, row.events, row.numbered)}: ${callWhat(mark.events)}`,
                      mode === 'dim',
                    )}
                  </div>
                </div>
                {activeGroup && <Callout call={describeCall(activeGroup, row.events, row.numbered, player.stints, shared)} onClose={() => setCall(null)} />}
              </div>
            )
          })}
        </div>
      ))}

      {teamEvents.length > 0 && (() => {
        const activeGroup = teamMarks.find(mark => isOn(TEAM_ROW, mark))
        return (
          <div>
            <p className="px-1 pb-1 pt-3 text-3xs font-semibold uppercase tracking-wider text-muted">Team</p>
            <div data-testid="rotation-team-row" className="rounded-md border-t border-line-soft">
              <div className="flex min-h-[34px] items-center gap-2 px-1 pt-[9px]">
                <span className="w-[44px] shrink-0" />
                <span className="text-compact font-medium text-ink">{teamName(team)}</span>
                <span className="flex-1" />
                <span className="text-2xs text-muted">not charged to a player</span>
              </div>
              <div className="px-1 pb-2.5 pt-1.5">
                <div className="relative" style={{ height: laneH }}>
                  <div className="absolute inset-x-0 bottom-0">
                    <Track view={view} height={18} colors={colors} rotation={rotation} compact bare>{null}</Track>
                  </div>
                  {marks(
                    TEAM_ROW,
                    teamMarks,
                    mark => toneFor(mark.events, true, dark),
                    mark => `${teamName(team)}, ${callTitle(mark.events, teamEvents, true)}: ${callWhat(mark.events)}`,
                    false,
                  )}
                </div>
              </div>
              {activeGroup && <Callout call={describeCall(activeGroup, teamEvents, true, [], shared)} onClose={() => setCall(null)} />}
            </div>
          </div>
        )
      })()}
      <Legend shared={shared} compact merged={merged} />
    </>
  )
}
