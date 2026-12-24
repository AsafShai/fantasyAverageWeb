import { BottomSheet } from '../../ui/BottomSheet'
import { Checkbox } from '../../ui'
import { useSheetHistory } from '../../ui/useSheetHistory'
import { InjuryTeamLogo } from '../../components/injuries/injuryVisuals'

interface MultiSelectSheetProps {
  /** Plural noun: "teams", "categories". */
  label: string
  /** Sheet heading, e.g. "Teams". */
  title: string
  options: string[]
  selected: string[]
  onChange: (values: string[]) => void
  /** Unique per page; the sheet is a history entry so back closes it. */
  id: string
  /** Optional logo URL per option (e.g. NBA teams on Injuries). */
  optionLogo?: (value: string) => string | null
}

/**
 * Phone version of the Today page's multi-select filter: a select button
 * ("All teams" / one name / "3 teams") that opens a bottom-sheet checklist.
 */
export function MultiSelectSheet({ label, title, options, selected, onChange, id, optionLogo }: MultiSelectSheetProps) {
  const sheet = useSheetHistory(id)
  const buttonLabel =
    selected.length === 0 ? `All ${label}` : selected.length === 1 ? selected[0] : `${selected.length} ${label}`

  const toggle = (option: string) =>
    onChange(selected.includes(option) ? selected.filter((o) => o !== option) : [...selected, option])

  return (
    <>
      <button
        type="button"
        className={`mr-select ${selected.length ? 'border-mr-primary! text-mr-primary!' : ''}`.trim()}
        aria-haspopup="dialog"
        aria-expanded={sheet.open}
        aria-label={`Filter ${label}: ${buttonLabel}`}
        onClick={sheet.show}
      >
        <span className={`mr-select-label${optionLogo && selected.length === 1 ? ' inline-flex min-w-0 items-center gap-2' : ''}`.trim()}>
          {optionLogo && selected.length === 1 ? (
            <>
              <InjuryTeamLogo abbr={optionLogo(selected[0])} />
              <span>{selected[0]}</span>
            </>
          ) : (
            buttonLabel
          )}
        </span>
        <span className="mr-caret" aria-hidden="true">▾</span>
      </button>
      <BottomSheet
        open={sheet.open}
        onClose={sheet.hide}
        title={title}
        action={
          <span className="inline-flex gap-3.5">
            {selected.length > 0 && (
              <button type="button" className="mr-link" onClick={() => onChange([])}>
                Clear
              </button>
            )}
            <button type="button" className="mr-link" onClick={sheet.hide}>
              Done
            </button>
          </span>
        }
      >
        <div role="group" aria-label={title}>
          {options.map((o) => (
            <label key={o} className="mr-opt flex! items-center gap-2.5">
              <Checkbox className="size-4.5 accent-mr-primary" checked={selected.includes(o)} onChange={() => toggle(o)} />
              <span className={optionLogo ? 'inline-flex min-w-0 items-center gap-2' : undefined}>
                {optionLogo ? <InjuryTeamLogo abbr={optionLogo(o)} /> : null}
                <span>{o}</span>
              </span>
            </label>
          ))}
        </div>
      </BottomSheet>
    </>
  )
}
