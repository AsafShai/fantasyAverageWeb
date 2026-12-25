import { useState } from 'react'
import { PlusMinusNote, StretchList, FoulsToggle, Track, Check, Legend, type Detail } from './RotationParts'
import { summary, pmClass, pfClass, type Shared } from './rotationText'
import { useTrackWidth } from './rotationSettings'
import {
  gameView,
  makeScale,
  axis,
  callsOf,
  teamCalls,
  TEAM_ROW,
  describeCall,
  teamName,
  pickFouls,
  boxPlusMinus,
  lastName,
  signed,
  PM_NOTE,
  toneFor,
  teamFoulLine,
  stintStyle,
  groupsOf,
  isMine,
  boxPf,
  togglePick,
  sharedSegments,
  type CallView,
} from './rotationView'
import { Disc, Discs, Mark } from './RotationMarks'
import { rowMarks, DESKTOP_MARK } from './markLayout'
import { markText, ejection, callTitle, callWhat, type MarkGroup } from '../fouls'
import { clockLabel, mmss, spanPlusMinus, overlapSeconds, periodStart, periodEnd, periodName, type PlayerRotation, type Span } from '../rotation'
import { Button } from '../../../ui'
import { OUT_CHIP } from '../rotation.tones'
import { ON_COURT_DOT_CLASS } from '../fantasyLineupMark'

export function DesktopBody({ shared }: { shared: Shared }) {
  const { rotation, rot, colors, cmp, team, side, picks, setPicks, mineIds, fouls, showFouls, setShowFouls, dark } = shared
  const [detail, setDetail] = useState<Detail | null>(null)
  const [pmOpen, setPmOpen] = useState(false)
  const [axisRef, trackWidth] = useTrackWidth(760)
  const view = gameView(rotation)
  const scale = makeScale(view)
  const { ticks } = axis(view, false)
  const n = cmp.picked.length
  const s = summary(shared)
  const active = detail && detail.side === side ? detail : null
  const lane = Boolean(fouls && showFouls)
  const grid = fouls ? 'grid grid-cols-[200px_minmax(0,1fr)_44px_30px] items-center gap-3' : 'grid grid-cols-[200px_minmax(0,1fr)_48px] items-center gap-3'

  const rows = new Map(rot.players.map(player => {
    const { events, numbered } = callsOf(shared, player)
    return [player.id, { events, numbered, marks: lane ? rowMarks(events, numbered, view, trackWidth, DESKTOP_MARK) : [] }]
  }))
  const teamEvents = lane ? teamCalls(shared) : []
  const teamMarks = rowMarks(teamEvents, true, view, trackWidth, DESKTOP_MARK)
  const merged = [...rows.values()].some(row => row.marks.some(mark => mark.events.length > 1)) || teamMarks.some(mark => mark.events.length > 1)
  const isOn = (id: string, group: MarkGroup) => active?.kind === 'call' && active.id === id && group.events.some(event => active.orders.includes(event.order))
  const pickCall = (id: string, group: MarkGroup) => () => setDetail({ side, kind: 'call', id, orders: group.events.map(event => event.order) })

  let stintDetail: { player: PlayerRotation; stint: Span; index: number } | null = null
  let callDetail: (CallView & { name: string; jersey: string }) | null = null
  if (active?.kind === 'stint') {
    const player = rot.players.find(p => p.id === active.id)
    const stint = player?.stints[active.index]
    if (player && stint) stintDetail = { player, stint, index: active.index }
  } else if (active?.kind === 'call') {
    if (active.id === TEAM_ROW) {
      const group = teamMarks.find(mark => isOn(TEAM_ROW, mark))
      if (group) callDetail = { ...describeCall(group, teamEvents, true, [], shared), name: teamName(team), jersey: '' }
    } else {
      const player = rot.players.find(p => p.id === active.id)
      const row = player ? rows.get(player.id) : undefined
      const group = row?.marks.find(mark => isOn(active.id, mark))
      if (player && row && group) callDetail = { ...describeCall(group, row.events, row.numbered, player.stints, shared), name: player.player.name, jersey: player.player.jersey }
    }
  }

  const single = n === 1 ? cmp.picked[0] : null
  const foulFacts = single ? pickFouls(shared, single) : { text: '', alert: '' }
  const boxPm = single && !rotation.live ? boxPlusMinus(single.player.plus_minus) : null
  const pmDiffers = boxPm != null && boxPm !== s.pm

  return (
    <>
      <div aria-live="polite" className="rounded-lg bg-sunken px-3 py-2.5 text-xs text-ink-3">
        {n === 0 ? (
          <p className="flex min-h-7 items-center gap-2 text-muted">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.2v4M8 4.8v.1" /></svg>
            Click player names below to highlight them and see how many minutes they shared, in total and stretch by stretch.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {cmp.picked.map(player => (
                <Button variant="raised" size="bare"
                  key={player.id}
                  onClick={() => setPicks(picks.filter(id => id !== player.id))}
                  aria-label={`Remove ${player.player.name} from the comparison`}
                  className="inline-flex h-7 items-center gap-1.5 rounded-full pl-2.5 pr-2 text-xs font-semibold text-ink shadow-none"
                >
                  <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ background: colors.bar }} />
                  {lastName(player.player.name)}
                  <svg aria-hidden="true" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="text-faint"><path d="M3 3l6 6M9 3l-6 6" /></svg>
                </Button>
              ))}
              <button
                type="button"
                onClick={() => setPicks([])}
                className="ml-auto h-7 rounded px-1.5 text-xs font-semibold text-alt-ink hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                Clear
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className={`text-2xs font-semibold uppercase tracking-wider ${s.together ? 'text-good-strong' : 'text-muted'}`}>
                {s.together ? 'Together' : `${s.name} on the floor`}
              </span>
              <span className="text-2xl font-bold leading-none tabular-nums text-ink">{s.total}</span>
              <span className="text-muted">{[s.together ? s.pct : '', s.count, foulFacts.text, s.nowNote].filter(Boolean).join(' · ')}</span>
              {foulFacts.alert && <span className="font-bold text-on-chip-red">{foulFacts.alert}</span>}
              <span className="tabular-nums">
                <span className="text-muted">+/- </span><b className={pmClass(s.pm)}>{signed(s.pm)}</b>
                {pmDiffers && <><span className="text-muted"> · </span><PlusMinusNote boxPm={boxPm} open={pmOpen} setOpen={setPmOpen} /></>}
              </span>
            </div>
            {pmDiffers && pmOpen && <p data-testid="rotation-pm-note" className="mt-1 text-muted">{PM_NOTE}</p>}
            {n >= 2 && (
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 tabular-nums text-muted">
                {s.shares.map(x => (
                  <span key={x.name}><b className="font-semibold text-ink-3">{x.name}</b> {x.own} on the floor · {x.pct} of it together</span>
                ))}
              </div>
            )}
            <StretchList shared={shared} label={n >= 2 ? 'Stretches on the floor together' : 'Stints'} compact={false} />
            {n >= 2 && cmp.shared.length === 0 && (
              <p className="mt-2 text-muted">They were never on the floor at the same time.</p>
            )}
          </>
        )}
      </div>

      <div aria-live="polite" data-testid="rotation-detail" className="mt-2 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-dashed border-line px-3 py-1.5 text-xs text-ink-3">
        {callDetail ? (
          <>
            <span className="inline-flex items-center gap-2 font-semibold text-ink">
              <Disc tone={callDetail.tone} text={callDetail.group.text} size={16} />
              {callDetail.jersey && <span className="text-2xs font-medium tabular-nums text-muted">{callDetail.jersey}</span>}
              {callDetail.name}
            </span>
            <span className="font-bold" style={{ color: callDetail.tone.text }}>{callDetail.title}</span>
            <span className="tabular-nums">{callDetail.what}</span>
            <span className={callDetail.ejected ? 'font-bold text-on-chip-red' : 'text-muted'}>{callDetail.after}</span>
          </>
        ) : stintDetail ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <span className="text-2xs font-medium tabular-nums text-muted">{stintDetail.player.player.jersey}</span>
              {stintDetail.player.player.name}
            </span>
            <span className="text-muted">Stint {stintDetail.index + 1} of {stintDetail.player.stints.length}</span>
            <span className="tabular-nums">
              <span className="text-muted">In </span>{clockLabel(stintDetail.stint.start)}
              <span className="text-muted">{'  →  '}Out </span>{stintDetail.stint.open ? 'now' : clockLabel(stintDetail.stint.end, true)}
            </span>
            <span className="tabular-nums"><span className="text-muted">On floor </span><b className="text-ink">{mmss(stintDetail.stint.end - stintDetail.stint.start)}</b></span>
            <span className="tabular-nums"><span className="text-muted">+/- </span><b className={pmClass(spanPlusMinus(side, stintDetail.stint))}>{signed(spanPlusMinus(side, stintDetail.stint))}</b></span>
            {lane && (() => {
              const row = rows.get(stintDetail.player.id)
              const inside = (row?.events ?? []).filter(event => event.t >= stintDetail.stint.start && event.t <= stintDetail.stint.end)
              if (!row || inside.length === 0) return null
              return (
                <span className="inline-flex items-center gap-1">
                  <span className="mr-0.5 text-muted">Fouls</span>
                  <Discs discs={inside.map(event => ({ tone: toneFor([event], row.numbered, dark), text: markText(event, row.numbered) }))} />
                </span>
              )
            })()}
            {n >= 2 && picks.includes(stintDetail.player.id) && (
              <span className="font-semibold text-good-strong">
                {mmss(overlapSeconds(cmp.shared, stintDetail.stint.start, stintDetail.stint.end))} of it with all picked players
              </span>
            )}
          </>
        ) : (
          <span className="text-muted">Hover a bar for that stint&apos;s check-in, check-out and +/-{lane ? ', or a marker for the call' : ''}.</span>
        )}
      </div>

      {fouls && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <FoulsToggle on={showFouls} set={setShowFouls} compact={false} />
          {showFouls && <span className="text-2xs text-muted">{teamFoulLine(shared)}. Hover a marker for the call.</span>}
        </div>
      )}

      <div role="group" aria-label={`${team.name} rotation: each bar is a stint on the floor${lane ? ', each marker a foul, technical or ejection' : ''}`} className={fouls ? 'mt-2' : 'mt-3'}>
        <div className={`${grid} items-end pb-1.5`}>
          <span className="text-2xs text-muted">Clock: minutes left in the quarter</span>
          <div ref={axisRef} className="relative h-8" aria-hidden="true">
            {view.periods.map(period => (
              <span
                key={period}
                className="absolute top-0 -translate-x-1/2 text-2xs font-bold tracking-wide text-ink-3"
                style={{ left: scale.left((periodStart(period) + periodEnd(period)) / 2) }}
              >
                {periodName(period)}
              </span>
            ))}
            {ticks.map((tick, i) => (
              <span
                key={`${tick.at}-${i}`}
                className={`absolute top-[18px] text-3xs tabular-nums ${tick.strong ? 'font-semibold text-ink-3' : 'text-muted'} ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
                style={{ left: scale.left(tick.at) }}
              >
                {tick.label}
              </span>
            ))}
          </div>
          <span className="text-right text-2xs font-semibold tracking-wide text-muted">MIN</span>
          {fouls && <span className="text-right text-2xs font-semibold tracking-wide text-muted">PF</span>}
        </div>

        {n >= 2 && (
          <div className={`${grid} -mx-2 mb-1 mt-0.5 min-h-9 rounded-md bg-tint-emerald px-2`} data-testid="rotation-together">
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-xs font-bold text-good-strong">Together</span>
              <span className="truncate text-2xs text-ink-3">{s.name}</span>
            </span>
            <Track view={view} height={16} colors={colors} rotation={rotation} compact={false}>
              {cmp.shared.map(x => {
                const w = x.end - x.start
                return (
                  <span
                    key={x.start}
                    className="absolute inset-y-0 flex min-w-[3px] items-center justify-center overflow-hidden whitespace-nowrap text-3xs font-bold tabular-nums"
                    style={{ ...stintStyle(scale, x.start, x.end, colors.together, x.open), color: colors.togetherInk }}
                  >
                    {w / view.w1 >= 0.065 ? mmss(w) : ''}
                  </span>
                )
              })}
            </Track>
            <span className="text-right text-xs font-bold tabular-nums text-good-strong">{mmss(cmp.sharedSeconds)}</span>
            {fouls && <span />}
          </div>
        )}

        {groupsOf(rot).map(group => (
          <div key={group.label}>
            <p className="pb-1 pt-2 text-3xs font-semibold uppercase tracking-wider text-muted">{group.label}</p>
            {group.players.map(player => {
              const picked = picks.includes(player.id)
              const mode = n === 0 ? 'all' : picked ? 'picked' : 'dim'
              const split = mode === 'picked' && n >= 2
              const base = mode === 'dim' ? colors.dim : split ? colors.solo : colors.bar
              const mine = isMine(mineIds, player.id)
              const row = rows.get(player.id)!
              const ejected = ejection(row.events)
              const pf = boxPf(player.player.pf)
              return (
                <div
                  key={player.id}
                  data-testid="rotation-row"
                  className={`${grid} -mx-2 ${lane ? 'h-[42px]' : 'h-8'} rounded border-t border-line-soft px-2 ${mine ? 'bg-tint-blue shadow-mine' : picked ? 'bg-sunken' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => togglePick(shared, player.id)}
                    aria-pressed={picked}
                    aria-label={`${picked ? 'Remove' : 'Compare'} ${player.player.name}`}
                    className="-ml-1 flex h-7 min-w-0 items-center gap-2 rounded px-1 text-left text-xs hover:bg-sunken-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <Check on={picked} color={colors.bar} size="sm" />
                    <span className="w-4 shrink-0 text-right text-2xs font-medium tabular-nums text-muted">{player.player.jersey}</span>
                    <span className={`truncate ${mode === 'dim' ? 'font-medium text-muted' : picked ? 'font-bold text-ink' : 'font-medium text-ink'}`}>
                      {player.player.name}
                    </span>
                    {ejected && (
                      <span title={`Ejected ${clockLabel(ejected.t)}`} className={`shrink-0 rounded-[3px] px-1 text-4xs font-bold leading-[14px] ${OUT_CHIP}`}>EJ</span>
                    )}
                    {rotation.live && player.player.on_court && (
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ON_COURT_DOT_CLASS}`} role="img" title="On court" aria-label="On court" />
                    )}
                  </button>
                  <div className="relative" style={{ height: lane ? 36 : 16 }}>
                    <div className="absolute inset-x-0 bottom-0">
                      <Track view={view} height={16} colors={colors} rotation={rotation} compact={false}>
                        {player.stints.map((stint, index) => {
                          const w = stint.end - stint.start
                          const on = active?.kind === 'stint' && active.id === player.id && active.index === index
                          const segments = split ? sharedSegments(cmp.shared, stint.start, stint.end) : []
                          const label = !split && mode !== 'dim' && w / view.w1 >= 0.065 ? mmss(w) : ''
                          const pick = () => setDetail({ side, kind: 'stint', id: player.id, index })
                          return (
                            <button
                              key={stint.start}
                              type="button"
                              className={`absolute inset-y-0 min-w-[3px] cursor-pointer overflow-hidden border-0 p-0 hover:brightness-110 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${on ? 'z-[2] outline-2 outline-offset-1 outline-inverse' : ''}`}
                              style={stintStyle(scale, stint.start, stint.end, base, stint.open)}
                              onClick={pick}
                              onMouseEnter={pick}
                              onFocus={pick}
                              aria-pressed={on}
                              aria-label={`${player.player.name}, stint ${index + 1} of ${player.stints.length}: in ${clockLabel(stint.start)}, out ${stint.open ? 'now' : clockLabel(stint.end, true)}, ${mmss(w)} on the floor, ${signed(spanPlusMinus(side, stint))}`}
                            >
                              {segments.map(seg => (
                                <span key={seg.left} className="absolute inset-y-0" style={{ left: seg.left, width: seg.width, background: colors.bar }} />
                              ))}
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden whitespace-nowrap text-3xs font-semibold tabular-nums" style={{ color: colors.ink }}>
                                {label}
                              </span>
                            </button>
                          )
                        })}
                      </Track>
                    </div>
                    {row.marks.map(mark => (
                      <Mark
                        key={mark.events[0].order}
                        group={mark}
                        tone={toneFor(mark.events, row.numbered, dark)}
                        layout={DESKTOP_MARK}
                        left={scale.left(mark.at)}
                        on={isOn(player.id, mark)}
                        dim={mode === 'dim'}
                        dark={dark}
                        label={`${player.player.name}, ${callTitle(mark.events, row.events, row.numbered)}: ${callWhat(mark.events)}`}
                        onPick={pickCall(player.id, mark)}
                        hover
                      />
                    ))}
                  </div>
                  <span className={`text-right text-xs font-semibold tabular-nums ${mode === 'dim' ? 'text-muted' : 'text-ink'}`}>
                    {player.player.min || '—'}
                  </span>
                  {fouls && (
                    <span className="flex justify-end">
                      <span className={`min-w-[18px] text-center text-xs leading-[18px] tabular-nums ${pf != null && pf >= 4 ? pfClass(pf) : mode === 'dim' ? 'font-semibold text-muted' : 'font-semibold text-ink'}`}>
                        {pf ?? '—'}
                      </span>
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        ))}

        {teamEvents.length > 0 && (
          <div>
            <p className="pb-1 pt-2 text-3xs font-semibold uppercase tracking-wider text-muted">Team</p>
            <div data-testid="rotation-team-row" className={`${grid} -mx-2 h-[42px] rounded border-t border-line-soft px-2`}>
              <span className="flex min-w-0 flex-col pl-[26px] leading-tight">
                <span className="truncate text-xs font-medium text-ink">{teamName(team)}</span>
                <span className="truncate text-2xs text-muted">Not charged to a player</span>
              </span>
              <div className="relative" style={{ height: 36 }}>
                <div className="absolute inset-x-0 bottom-0">
                  <Track view={view} height={16} colors={colors} rotation={rotation} compact={false} bare>{null}</Track>
                </div>
                {teamMarks.map(mark => (
                  <Mark
                    key={mark.events[0].order}
                    group={mark}
                    tone={toneFor(mark.events, true, dark)}
                    layout={DESKTOP_MARK}
                    left={scale.left(mark.at)}
                    on={isOn(TEAM_ROW, mark)}
                    dim={false}
                    dark={dark}
                    label={`${teamName(team)}, ${callTitle(mark.events, teamEvents, true)}: ${callWhat(mark.events)}`}
                    onPick={pickCall(TEAM_ROW, mark)}
                    hover
                  />
                ))}
              </div>
              <span />
              <span className="text-right text-xs text-muted">—</span>
            </div>
          </div>
        )}
      </div>
      <Legend shared={shared} compact={false} merged={merged} />
    </>
  )
}
