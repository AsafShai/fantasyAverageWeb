import { useState } from 'react'
import type { ConferenceDivisionTree } from '../../minigames/conferenceDivisionTree'
import { nbaTeamLogoUrl } from '../../minigames/conferenceDivisionTree'
import type { WhoAmIMapExclusions } from '../../minigames/whoAmIMapExclusions'
import { emptyWhoAmIMapExclusions } from '../../minigames/whoAmIMapExclusions'
import { BottomSheet, Heading, Tray, Toggle, Dialog } from '../../ui'

type ConferenceKey = 'East' | 'West'

const RuledOutHint =
  'Ruled out for the mystery player by your Team, Conference, or Division column feedback so far'

function isDivisionRuledOut(
  ex: WhoAmIMapExclusions,
  tab: ConferenceKey,
  division: string,
): boolean {
  if (ex.excludedConferences.has(tab)) return true
  return ex.excludedDivisions.has(division)
}

function isTeamRuledOut(
  ex: WhoAmIMapExclusions,
  tab: ConferenceKey,
  division: string,
  teamName: string,
): boolean {
  if (isDivisionRuledOut(ex, tab, division)) return true
  return ex.excludedTeams.has(teamName)
}

export function NbaMapInfoButton({
  onOpen,
  label = 'View NBA conference and division reference',
}: {
  onOpen: () => void
  label?: string
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onOpen()
      }}
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-faint hover:bg-sunken-2 hover:text-ink-3"
      aria-label={label}
      title={label}
    >
      <span className="text-xs font-bold leading-none" aria-hidden>
        ⓘ
      </span>
    </button>
  )
}

export function NbaConferenceDivisionMapDialog({
  open,
  onOpenChange,
  tree,
  clueExclusions,
  sheet = false,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  tree: ConferenceDivisionTree
  clueExclusions?: WhoAmIMapExclusions | null
  /** Phone redesign: same content in a bottom sheet instead of a centered dialog. */
  sheet?: boolean
}) {
  const [tab, setTab] = useState<ConferenceKey>('East')
  const rows = tab === 'East' ? tree.East : tree.West

  const ex = clueExclusions ?? emptyWhoAmIMapExclusions()
  const hasClueNarrowing =
    ex.excludedConferences.size + ex.excludedDivisions.size + ex.excludedTeams.size > 0

  const eastOut = ex.excludedConferences.has('East')
  const westOut = ex.excludedConferences.has('West')
  const tabConflict = eastOut && westOut

  // Opening lands on a conference the clues haven't ruled out, and the tab
  // follows if the open conference gets ruled out. Adjusted while rendering so
  // the dialog never paints the ruled-out tab first.
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setTab(eastOut && !westOut ? 'West' : 'East')
  } else if (open) {
    if (tab === 'East' && eastOut && !westOut) setTab('West')
    if (tab === 'West' && westOut && !eastOut) setTab('East')
  }

  if (!open) return null

  const description = (
    <p className="text-sm text-ink-4">
      2025-26 season teams in this game, grouped the same way as the Team, Conference, and
      Division columns.
      {hasClueNarrowing ? (
        <>
          {' '}
          <span className="text-ink-2">
            Dimmed entries match locations ruled out from your past guesses (Team /
            Conference / Division cells only).
          </span>
        </>
      ) : null}
    </p>
  )
  const tabs = (
    <Tray
      className="flex w-full"
      role="tablist"
      aria-label="Choose conference"
    >
      {(
        [
          { value: 'East', label: 'Eastern' },
          { value: 'West', label: 'Western' },
        ] as const
      ).map((opt) => {
        const disabled = !tabConflict && (opt.value === 'East' ? eastOut : westOut)
        const active = tab === opt.value
        return (
          <Toggle look="tray" on={active}
            key={opt.value}
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => setTab(opt.value)}
            className={`flex-1 px-3 py-1.5 text-sm font-medium ${active ? 'text-link' : 'text-ink-4'}`}
          >
            {opt.label}
          </Toggle>
        )
      })}
    </Tray>
  )
  const grid = tabConflict ? (
    <p className="text-sm text-danger" role="status">
      Conference clues conflict; both conferences look ruled out. Keep guessing in the
      main grid to refine.
    </p>
  ) : rows.length === 0 ? (
    <p className="text-sm text-muted">No teams loaded for this conference.</p>
  ) : (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {rows.map(({ division, teams }) => {
        const divOut = isDivisionRuledOut(ex, tab, division)
        return (
          <div
            key={division}
            className={`flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-sunken p-2 sm:p-2.5 ${
              divOut ? 'opacity-45' : ''
            }`}
            title={divOut ? RuledOutHint : undefined}
          >
            <h3
              className={`text-center text-3xs font-bold uppercase leading-tight tracking-wide sm:text-xs ${
                divOut
                  ? 'line-through text-faint'
                  : 'text-muted'
              }`}
            >
              {division}
            </h3>
            <ul className="flex min-w-0 flex-col gap-2 sm:gap-2.5">
              {teams.map((t) => {
                const teamOut = isTeamRuledOut(ex, tab, division, t.name)
                return (
                  <li
                    key={t.abbr}
                    className="min-w-0 border-b border-line pb-2 last:border-0 last:pb-0"
                    title={teamOut ? RuledOutHint : undefined}
                  >
                    <div
                      className={`flex min-w-0 items-center gap-1.5 ${
                        teamOut ? 'opacity-40 grayscale' : ''
                      }`}
                    >
                      <img
                        src={nbaTeamLogoUrl(t.abbr)}
                        alt=""
                        className="h-5 w-5 shrink-0 object-contain"
                      />
                      <span className="truncate text-2xs font-medium text-ink sm:text-xs">
                        {t.name}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )

  if (sheet) {
    return (
      <BottomSheet open title="Conferences and divisions" className="mr-mg-map" onClose={() => onOpenChange(false)}>
        {description}
        {tabs}
        <div role="region" aria-label={tab === 'East' ? 'Eastern conference' : 'Western conference'}>
          {grid}
        </div>
      </BottomSheet>
    )
  }

  return (
    <Dialog onClose={() => onOpenChange(false)} labelledBy="conf-div-map-title" size="xl" className="flex max-h-[min(85vh,800px)] flex-col overflow-hidden p-0">
        <div className="shrink-0 space-y-2 border-b border-line bg-sunken px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <Heading size="base" id="conf-div-map-title" className="font-semibold">
              Conferences and divisions
            </Heading>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-faint hover:text-ink-3 text-lg leading-none px-1"
              aria-label="Close"
            >
              ×
            </button>
          </div>
          {description}
        </div>

        <div className="shrink-0 border-b border-line px-4 py-3">
          {tabs}
        </div>

        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4 sm:py-4"
          role="region"
          aria-label={tab === 'East' ? 'Eastern conference' : 'Western conference'}
        >
          {grid}
        </div>
    </Dialog>
  )
}
