import { useEffect, useId, useRef, useState } from 'react'
import type { RankedRow } from './rankingsTableShared'

const LOCKED_VIEW_ID = 'pr-locked-only'
const LOCK_HINT_ID = 'pr-lock-hint'

function LockIcon({ locked = true }: { locked?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5.5" y="10.5" width="13" height="10" rx="2" />
      {locked ? <path d="M8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5" /> : <path d="M8.5 10.5V7a3.5 3.5 0 0 1 6.8-1" />}
      <path d="M12 14.5v2" />
    </svg>
  )
}

export function RankingsLockSettings({ enabled, alwaysShow, onEnabledChange, onAlwaysShowChange }: {
  enabled: boolean
  alwaysShow: boolean
  onEnabledChange: (enabled: boolean) => void
  onAlwaysShowChange: (alwaysShow: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const area = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !area.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [open])

  return (
    <div
      ref={area}
      className="pr-lock-menu"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        setOpen(false)
        trigger.current?.focus({ preventScroll: true })
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="pr-lock-settings-button"
        aria-expanded={open}
        aria-controls={id}
        data-enabled={enabled}
        onClick={() => setOpen(current => !current)}
      >
        <LockIcon locked={enabled} />
        Locks
        <svg className="pr-lock-menu-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <div id={id} className="pr-lock-settings" role="group" aria-label="Lock settings" hidden={!open}>
        <LockSwitch label="Show locks" checked={enabled} onChange={onEnabledChange} />
        {enabled && (
          <LockSwitch label="Always show locked players" checked={alwaysShow} onChange={onAlwaysShowChange}>
            Even when they don’t match filters.
          </LockSwitch>
        )}
      </div>
    </div>
  )
}

function LockSwitch({ label, checked, onChange, children }: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  children?: string
}) {
  const hintId = useId()
  return (
    <button
      type="button"
      role="switch"
      className="pr-lock-switch"
      aria-label={label}
      aria-describedby={children ? hintId : undefined}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="pr-lock-switch-copy">
        <span>{label}</span>
        {children && <small id={hintId}>{children}</small>}
      </span>
      <span className="pr-lock-switch-track" aria-hidden="true" />
    </button>
  )
}

export function RankingsLockControls({ count, only, alwaysShow, onToggleOnly, onClear }: {
  count: number
  only: boolean
  alwaysShow: boolean
  onToggleOnly: () => void
  onClear: () => void
}) {
  const hint = useRef<HTMLSpanElement>(null)
  return (
    <div className="pr-lock-bar" role="group" aria-label="Player locks">
      <div className="pr-lock-summary">
        <span className={count > 0 ? 'pr-lock-count' : 'sr-only'} role="status">
          {count > 0 ? <><LockIcon />{count} locked</> : 'No locked players'}
        </span>
        <span ref={hint} id={LOCK_HINT_ID} tabIndex={-1} className="pr-lock-hint">
          {alwaysShow ? 'Locked players stay visible across filters.' : 'Locked players follow the current filters.'}
        </span>
      </div>
      {count > 0 && (
        <div className="pr-lock-actions">
          <button id={LOCKED_VIEW_ID} type="button" className="pr-lock-only" aria-pressed={only} onClick={onToggleOnly}>Locked only</button>
          <button type="button" className="pr-lock-clear" onClick={() => {
            hint.current?.focus({ preventScroll: true })
            onClear()
          }}>Clear locks</button>
        </div>
      )}
    </div>
  )
}

export function RankingRowLock({ name, locked = false, onToggle }: { name: string; locked?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="pr-row-lock"
      aria-pressed={locked}
      aria-label={`Lock ${name}`}
      title={locked ? 'Unlock player' : 'Lock player'}
      onClick={event => {
        const button = event.currentTarget
        onToggle()
        // Unlocking can remove this row while it has keyboard focus.
        requestAnimationFrame(() => {
          if (!button.isConnected && document.activeElement === document.body) {
            (document.getElementById(LOCKED_VIEW_ID) ?? document.getElementById(LOCK_HINT_ID))?.focus()
          }
        })
      }}
    >
      <LockIcon locked={locked} />
    </button>
  )
}

export function RankingLockNote({ locked, noStats }: Pick<RankedRow, 'locked' | 'noStats'>) {
  if (!locked || !noStats) return null
  return <span className="pr-lock-note">No period stats</span>
}
