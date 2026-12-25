import { useId, useMemo, useRef, useState } from 'react'
import { BottomSheet, Button, PhoneButton, Popover, SelectButton, Toggle, useClickAway, useSheetHistory } from '../../ui'
import {
  WEEKDAYS,
  adjacentSlateDate,
  allowedSlateDates,
  dayName,
  formatSlateDay,
  monthCells,
  monthHasAllowed,
  monthName,
  parseIso,
  selectedSlateIso,
  slateButtonLabel,
  slateDateFromPick,
} from './slateCalendar'

interface SlateCalendarPickerProps {
  slateDate: string
  currentSlateDate: string | null | undefined
  upcomingDates: string[]
  pastDates?: string[]
  onChange: (slateDate: string) => void
  look?: 'desktop' | 'phone'
}

export function SlateCalendarPicker({
  slateDate,
  currentSlateDate,
  upcomingDates,
  pastDates = [],
  onChange,
  look = 'desktop',
}: SlateCalendarPickerProps) {
  const allowed = useMemo(
    () => allowedSlateDates(currentSlateDate, upcomingDates, pastDates),
    [currentSlateDate, upcomingDates, pastDates],
  )
  const allowedSet = useMemo(() => new Set(allowed), [allowed])
  const selected = selectedSlateIso(slateDate, currentSlateDate)
  const label = slateButtonLabel(slateDate, currentSlateDate)
  const prev = selected ? adjacentSlateDate(allowed, selected, -1) : undefined
  const next = selected ? adjacentSlateDate(allowed, selected, 1) : undefined
  const pick = (iso: string) => onChange(slateDateFromPick(iso, currentSlateDate))

  if (look === 'phone') {
    return (
      <PhoneSlateCalendar
        label={label}
        selected={selected}
        liveDate={currentSlateDate ?? ''}
        allowed={allowedSet}
        prev={prev}
        next={next}
        onPick={pick}
      />
    )
  }

  return (
    <DesktopSlateCalendar
      label={label}
      selected={selected}
      liveDate={currentSlateDate ?? ''}
      allowed={allowedSet}
      active={slateDate !== ''}
      prev={prev}
      next={next}
      onPick={pick}
    />
  )
}

function DesktopSlateCalendar({
  label, selected, liveDate, allowed, active, prev, next, onPick,
}: {
  label: string
  selected: string
  liveDate: string
  allowed: ReadonlySet<string>
  active: boolean
  prev?: string
  next?: string
  onPick: (iso: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [visible, setVisible] = useState(() => selected || [...allowed][0] || '2026-01-01')
  const root = useRef<HTMLDivElement>(null)
  const dialogId = useId()
  useClickAway(root, () => setOpen(false), { open })

  const openCalendar = () => {
    setVisible(selected || [...allowed][0] || visible)
    setOpen(current => !current)
  }

  return (
    <div ref={root} className="relative flex items-center gap-1">
      <Button
        variant="raised"
        size="bare"
        aria-label="Previous game day"
        disabled={!prev}
        onClick={() => prev && onPick(prev)}
        className="grid h-9 w-9 place-items-center rounded-lg text-lg disabled:text-ghost"
      >
        ‹
      </Button>
      <SelectButton
        aria-label="Slate"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        active={active}
        onClick={openCalendar}
        className="min-w-44"
      >
        <CalendarIcon />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <span aria-hidden="true" className="text-faint">▾</span>
      </SelectButton>
      <Button
        variant="raised"
        size="bare"
        aria-label="Next game day"
        disabled={!next}
        onClick={() => next && onPick(next)}
        className="grid h-9 w-9 place-items-center rounded-lg text-lg disabled:text-ghost"
      >
        ›
      </Button>
      {open && (
        <Popover
          id={dialogId}
          aria-label="Choose a slate"
          className="absolute right-0 top-full z-30 mt-2 w-[18.5rem]"
        >
          <CalendarMonth
            look="desktop"
            visible={visible}
            selected={selected}
            liveDate={liveDate}
            allowed={allowed}
            onVisible={setVisible}
            onPick={iso => {
              onPick(iso)
              setOpen(false)
            }}
          />
        </Popover>
      )}
    </div>
  )
}

function PhoneSlateCalendar({
  label, selected, liveDate, allowed, prev, next, onPick,
}: {
  label: string
  selected: string
  liveDate: string
  allowed: ReadonlySet<string>
  prev?: string
  next?: string
  onPick: (iso: string) => void
}) {
  const sheet = useSheetHistory('slate')
  const [visible, setVisible] = useState(() => selected || [...allowed][0] || '2026-01-01')

  return (
    <div className="flex items-center gap-1.5">
      <PhoneButton
        size="sm"
        aria-label="Previous game day"
        disabled={!prev}
        onClick={() => prev && onPick(prev)}
        className="w-10 px-0"
      >
        ‹
      </PhoneButton>
      <PhoneButton
        grow
        aria-label="Slate"
        aria-haspopup="dialog"
        aria-expanded={sheet.open}
        onClick={() => {
          setVisible(selected || [...allowed][0] || visible)
          sheet.show()
        }}
      >
        <CalendarIcon phone />
        <span className="min-w-0 truncate">{label}</span>
      </PhoneButton>
      <PhoneButton
        size="sm"
        aria-label="Next game day"
        disabled={!next}
        onClick={() => next && onPick(next)}
        className="w-10 px-0"
      >
        ›
      </PhoneButton>
      <BottomSheet open={sheet.open} onClose={sheet.hide} title="Slate">
        <CalendarMonth
          look="phone"
          visible={visible}
          selected={selected}
          liveDate={liveDate}
          allowed={allowed}
          onVisible={setVisible}
          onPick={iso => {
            onPick(iso)
            sheet.hide()
          }}
        />
        <p className="mr-meta mt-3">Only game days can be picked.</p>
      </BottomSheet>
    </div>
  )
}

function CalendarMonth({
  look, visible, selected, liveDate, allowed, onVisible, onPick,
}: {
  look: 'desktop' | 'phone'
  visible: string
  selected: string
  liveDate: string
  allowed: ReadonlySet<string>
  onVisible: (iso: string) => void
  onPick: (iso: string) => void
}) {
  const shown = parseIso(visible)
  const year = shown.getUTCFullYear()
  const month = shown.getUTCMonth()
  const cells = monthCells(year, month)
  const prevMonth = new Date(Date.UTC(year, month - 1, 1))
  const nextMonth = new Date(Date.UTC(year, month + 1, 1))
  const phone = look === 'phone'
  const muted = phone ? 'text-mr-muted' : 'text-ink-3'
  const title = phone ? 'text-sm font-bold text-mr-text' : 'text-sm font-semibold text-ink'
  const faint = phone ? 'text-mr-faint' : 'text-faint'

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <MonthButton
          look={look}
          label="Previous month"
          disabled={!monthHasAllowed(prevMonth.getUTCFullYear(), prevMonth.getUTCMonth(), allowed)}
          onClick={() => onVisible(prevMonth.toISOString().slice(0, 10))}
        >
          ‹
        </MonthButton>
        <p className={title}>{monthName(year, month)}</p>
        <MonthButton
          look={look}
          label="Next month"
          disabled={!monthHasAllowed(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), allowed)}
          onClick={() => onVisible(nextMonth.toISOString().slice(0, 10))}
        >
          ›
        </MonthButton>
      </div>
      <div className={`grid grid-cols-7 gap-1 text-center text-2xs font-semibold uppercase tracking-wide ${faint}`}>
        {WEEKDAYS.map(day => <span key={day}>{day}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map(iso => {
          const allowedDay = allowed.has(iso)
          const inMonth = parseIso(iso).getUTCMonth() === month
          const on = iso === selected
          const live = iso === liveDate
          const name = live ? `${dayName(iso)}, live` : dayName(iso)
          if (phone) {
            return (
              <PhoneButton
                key={iso}
                size="sm"
                disabled={!allowedDay}
                aria-label={name}
                aria-pressed={on}
                onClick={() => onPick(iso)}
                className={`h-10 px-0 tabular-nums ${on ? 'mr-pri' : ''} ${allowedDay ? '' : 'opacity-40'} ${inMonth ? '' : 'opacity-50'}`}
              >
                {parseIso(iso).getUTCDate()}
              </PhoneButton>
            )
          }
          return (
            <Toggle
              look="tabs"
              on={on}
              key={iso}
              disabled={!allowedDay}
              aria-label={name}
              onClick={() => onPick(iso)}
              className={`h-8 text-sm tabular-nums ${on ? 'font-semibold' : allowedDay ? `${inMonth ? 'text-ink-2' : muted} hover:bg-sunken-2` : 'text-ghost'}`}
            >
              {parseIso(iso).getUTCDate()}
            </Toggle>
          )
        })}
      </div>
      {look === 'desktop' && <p className="mt-2 text-2xs text-muted">Only game days can be picked.</p>}
      {liveDate && selected !== liveDate && (
        look === 'phone' ? (
          <PhoneButton className="mt-3 w-full" onClick={() => onPick(liveDate)}>
            Back to live · {formatSlateDay(liveDate)}
          </PhoneButton>
        ) : (
          <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => onPick(liveDate)}>
            Back to live · {formatSlateDay(liveDate)}
          </Button>
        )
      )}
    </div>
  )
}

function MonthButton({
  look, label, disabled, onClick, children,
}: {
  look: 'desktop' | 'phone'
  label: string
  disabled: boolean
  onClick: () => void
  children: string
}) {
  if (look === 'phone') {
    return (
      <PhoneButton size="sm" aria-label={label} disabled={disabled} onClick={onClick} className="w-10 px-0 text-lg">
        {children}
      </PhoneButton>
    )
  }
  return (
    <Button
      variant="ghost"
      size="bare"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center text-lg text-ink-3 disabled:text-ghost disabled:hover:bg-transparent"
    >
      {children}
    </Button>
  )
}

function CalendarIcon({ phone = false }: { phone?: boolean }) {
  return (
    <svg className={`h-4 w-4 shrink-0 ${phone ? 'text-mr-primary' : 'text-link'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  )
}
