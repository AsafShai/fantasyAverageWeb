import { useRef, useState } from 'react'
import { useLocation, Link } from 'react-router'
import { SEG_GROUP, ROW_LABEL } from './mapStyles'
import { Toggle, arrowKeys, useClickAway, useOpenFocus } from '../../ui'
import { toListHeadshotUrl } from '../../utils/adp'
import { MODES, type ChartMode, type StatId, type ChartOption, type ScatterRow, type ChartMeta } from '../../utils/scatterMap'
import { samePair } from './mapParams'

const MENU_KEYS = arrowKeys({ items: '[role="menuitemradio"]' })

export function Seg<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange(v: T): void
}) {
  return (
    <div className={SEG_GROUP} role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <Toggle key={v} on={value === v} className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap" onClick={() => onChange(v)}>{text}</Toggle>
      ))}
    </div>
  )
}

/** Round headshot for the side lists; desktop only (hidden on phones), like Boom or Bust's table. */
function Headshot({ playerId }: { playerId: number | null | undefined }) {
  const src = playerId != null ? toListHeadshotUrl(`https://a.espncdn.com/i/headshots/nba/players/full/${playerId}.png`) : null
  return (
    <div aria-hidden="true" className="hidden md:block shrink-0 w-8 h-8 rounded-full overflow-hidden bg-track border border-line">
      {src ? (
        <>
          <img
            src={src} alt="" width={32} height={32} loading="lazy" decoding="async"
            className="w-full h-full object-cover object-top"
            onError={e => {
              e.currentTarget.style.display = 'none'
              const fallback = e.currentTarget.nextElementSibling
              if (fallback instanceof HTMLElement) fallback.hidden = false
            }}
          />
          <div hidden className="w-full h-full flex items-center justify-center text-sm">🏀</div>
        </>
      ) : (
        <div className="w-full h-full flex items-center justify-center text-sm">🏀</div>
      )}
    </div>
  )
}

/**
 * The three analyses on one row. Shooting and Per minute open a menu of their
 * charts; Custom has no menu: it opens the axis pickers on the page.
 */
export function ChartPicker({ mode, cx, cy, onPick, onCustom }: {
  mode: ChartMode; cx: StatId; cy: StatId; onPick(mode: ChartMode, o: ChartOption): void; onCustom(): void
}) {
  const [open, setOpen] = useState<ChartMode | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  useClickAway(row, () => setOpen(null), { open: open !== null })
  useOpenFocus(list, open !== null)
  return (
    <div ref={row} className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {open && <div aria-hidden="true" className="fixed inset-0 z-20" onClick={() => setOpen(null)} />}
      <span className={ROW_LABEL}>Chart</span>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Chart">
        {MODES.map(m => {
          const on = mode === m.id, menu = m.id !== 'custom', isOpen = open === m.id
          const current = on ? (m.options.find(o => samePair(o, cx, cy))?.label ?? `${cx} × ${cy}`) : null
          return (
            <div key={m.id} className="relative">
              <Toggle look="outline" on={on} aria-haspopup={menu ? 'menu' : undefined} aria-expanded={menu ? isOpen : undefined}
                onClick={() => { if (menu) setOpen(isOpen ? null : m.id); else { setOpen(null); onCustom() } }}
                className={`min-h-[38px] rounded-lg px-3.5 text-sm whitespace-nowrap ${on ? 'border-link bg-tint-blue text-link-strong' : 'bg-surface text-ink-3 hover:bg-sunken'}`}
              >
                {m.label}{current && <span className="font-normal">: {current}</span>}
                {menu && <span aria-hidden="true" className="ml-2 text-2xs">▾</span>}
              </Toggle>
              {isOpen && (
                <div ref={list} role="menu" aria-label={m.label} onKeyDown={MENU_KEYS}
                  className="absolute top-11 left-0 z-[21] min-w-[190px] p-1.5 flex flex-col gap-0.5 rounded-[10px] border border-line bg-surface shadow-xl">
                  {m.options.map(o => {
                    const sel = on && samePair(o, cx, cy)
                    return (
                      <button key={o.label} type="button" role="menuitemradio" aria-checked={sel} onClick={() => { setOpen(null); onPick(m.id, o) }}
                        className={`min-h-9 px-3 rounded-md text-left text-sm font-semibold whitespace-nowrap ${sel
                          ? 'bg-tint-blue text-link-strong'
                          : 'text-ink hover:bg-sunken'}`}>{o.label}</button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function PlayerItem({ d, meta, onFocus, onRemove }: {
  d: ScatterRow; meta: ChartMeta; onFocus(key: string): void; onRemove?: (key: string) => void
}) {
  const location = useLocation()
  const id = d.player.player_id
  return (
    <li className="py-2 border-t border-line-soft first:border-t-0 flex items-center gap-2.5">
      <Headshot playerId={id} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <button type="button" title="Show on the map" onClick={() => onFocus(d.key)}
            className="min-w-0 truncate text-left text-sm font-medium text-ink hover:text-link">
            {d.name}
          </button>
          <span className="flex items-center gap-2 shrink-0">
            <span className={`text-sm font-semibold tabular-nums ${d.z >= 0 ? 'text-good-strong' : 'text-danger-strong'}`}>
              {meta.impact(d)}
            </span>
            {onRemove && (
              <button type="button" aria-label={`Remove ${d.name}`} onClick={() => onRemove(d.key)}
                className="text-muted hover:text-ink-3 text-base leading-none">×</button>
            )}
          </span>
        </div>
        <div className="text-xs text-ink-4 tabular-nums mt-0.5">
          {/* Ranks are among the top 200; a team's other players get none. */}
          {d.team} · {meta.values(d)}
          {id != null && (
            <> · <Link className="text-link hover:underline" to={`/player/${id}`} state={{ from: `${location.pathname}${location.search}` }}>Profile</Link></>
          )}
        </div>
      </div>
    </li>
  )
}
