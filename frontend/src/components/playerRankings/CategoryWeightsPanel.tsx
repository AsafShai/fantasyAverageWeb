import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { WeightSliders } from './WeightSliders'
import { WeightRows } from '../../mobile/WeightRows'
import { useMobileRedesign } from '../../mobile/flag'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useSlidersKey } from '../../hooks/useWeightDraft'
import type { PageWeights } from '../../hooks/useCategoryWeights'
import { effectiveRankingWeights, weightsDifferFromEven, type RankingCategory } from '../../utils/playerRankings'
import { EVEN_WEIGHTS, weightSummary, type CategoryWeights } from '../../utils/categoryWeights'
import { orderCategories } from '../../utils/statOrder'
import { announce, Button, PhoneButton } from '../../ui'

export const SAVED_MESSAGE = 'Saved to global. The rest of the site follows.'

interface PanelProps {
  /** Which card this is: its open or closed state is remembered under it. */
  id: 'settings' | 'rankings' | 'trade'
  categories: RankingCategory[]
  weights: CategoryWeights
  onChange: (weights: CategoryWeights) => void
  /** The word next to the title. */
  pill: string
  /** Amber: the weights on this card are not the usual ones here. */
  marked: boolean
  /** What the sliders change. */
  note: ReactNode
  /** Under the sliders while the card is open. */
  footer?: ReactNode
  /** Shown with the card closed too. */
  status?: ReactNode
  defaultOpen: boolean
  className?: string
}

/**
 * The category weights card: title, a one-line summary, and sliders that fold
 * away. The same card is on Settings (the site's weights), Player Rankings and
 * Trade (weights of the page), on desktop and phone.
 */
function CategoryWeightsPanel({ id, categories, weights, onChange, pill, marked, note, footer, status, defaultOpen, className = '' }: PanelProps) {
  const phone = useMobileRedesign()
  // Null until the user opens or closes it.
  const [saved, setOpen] = usePersistedState<boolean | null>(`weightsPanel.${id}`, null)
  const open = saved ?? defaultOpen
  const effective = effectiveRankingWeights(categories, weights)

  const sliders = useSlidersKey(categories, effective, onChange)

  if (categories.length === 0) return null
  const Sliders = phone ? WeightRows : WeightSliders
  const pad = phone ? 'px-3.5' : 'px-3'
  const quiet = phone ? 'text-mr-muted' : 'text-muted'

  return (
    <section
      aria-label="Category weights"
      className={`border ${phone ? 'rounded-(--mr-radius-card) bg-mr-card' : 'rounded-xl bg-surface shadow-sm'} ${
        marked ? 'border-line-amber-strong' : phone ? 'border-transparent' : 'border-line'} ${className}`.trim()}
    >
      <h2>
        <button
          type="button"
          data-weights-head=""
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[inherit] py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${pad}`}
        >
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${marked ? 'bg-chip-amber text-warning-strong' : phone ? 'bg-mr-sunken text-mr-text-2' : 'bg-sunken-2 text-ink-4'}`} aria-hidden="true">
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path d="M3 5.75A.75.75 0 0 1 3.75 5h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 5.75ZM3 10a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 10Zm0 4.25a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75a.75.75 0 0 1-.75-.75Z" />
              <circle cx="7" cy="5.75" r="1.6" />
              <circle cx="13" cy="10" r="1.6" />
              <circle cx="9" cy="14.25" r="1.6" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className={phone ? 'text-[15px] font-bold' : 'text-sm font-semibold text-ink'}>Category weights</span>
              <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${marked ? 'bg-chip-amber text-on-chip-amber' : phone ? 'bg-mr-sunken text-mr-text-2' : 'bg-sunken-2 text-ink-4'}`}>
                {pill}
              </span>
            </span>
            <span className={`mt-0.5 block truncate text-xs font-normal ${quiet}`}>{weightSummary(categories, effective)}</span>
          </span>
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={`h-4 w-4 shrink-0 text-faint transition-transform ${open ? 'rotate-180' : ''}`}>
            <path fillRule="evenodd" d="M5.22 7.22a.75.75 0 0 1 1.06 0L10 10.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 8.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        </button>
      </h2>
      {open && (
        <div className={`space-y-3 border-t py-3 ${phone ? 'border-mr-divider' : 'border-line-soft'} ${pad}`}>
          <p className={`text-xs leading-relaxed ${quiet}`}>{note}</p>
          <Sliders
            key={sliders.key}
            categories={categories}
            initialWeights={effective}
            onCommit={sliders.commit}
          />
          {footer}
        </div>
      )}
      {status && <div className={`border-t py-2 ${phone ? 'border-mr-divider' : 'border-line-soft'} ${pad}`}>{status}</div>}
    </section>
  )
}

/** The site's weights, on the Settings page. */
export function GlobalWeightsPanel({ categories, weights, onChange, className }: {
  categories: RankingCategory[]
  weights: CategoryWeights
  onChange: (weights: CategoryWeights) => void
  className?: string
}) {
  const phone = useMobileRedesign()
  const ordered = orderCategories(categories)
  const adjusted = weightsDifferFromEven(ordered, weights)
  return (
    <CategoryWeightsPanel
      id="settings"
      className={className}
      categories={ordered}
      weights={weights}
      onChange={onChange}
      pill={adjusted ? 'Adjusted' : 'Even'}
      marked={adjusted}
      defaultOpen
      note="Every rank and total Z on the site follows these weights. Set a category to 0, or tap punt, to leave it out. Player Rankings and the Trade Analyzer start from them, and what you change there stays there until you save it to global."
      footer={(
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className={`text-xs ${phone ? 'text-mr-muted' : 'text-muted'}`}>
            {phone ? 'Saved on this device as you move a slider.' : 'Saved in this browser as you move a slider.'}
          </span>
          {adjusted && <QuietAction phone={phone} onClick={() => onChange(EVEN_WEIGHTS)}>Reset to even</QuietAction>}
        </div>
      )}
    />
  )
}

// `!` on the colours: desktop Rankings has its filters in an .mr-root, whose
// unlayered `button { color: inherit }` beats Tailwind's.
function QuietAction({ phone, onClick, children }: { phone: boolean; onClick: () => void; children: ReactNode }) {
  return phone
    ? <button type="button" className="mr-link min-h-11! shrink-0" onClick={onClick}>{children}</button>
    : <Button variant="link" onClick={onClick} className="min-h-11 shrink-0 text-xs font-semibold text-link! sm:min-h-8">{children}</Button>
}

/** Where a page's weights stand against the site's, with the way back and the small "Save to global". */
export function PageWeightsStatus({ page, categories }: { page: PageWeights; categories: RankingCategory[] }) {
  const phone = useMobileRedesign()
  const row = useRef<HTMLDivElement>(null)
  // The pressed button goes away with the change it made; keep the keyboard next to it.
  const act = (change: () => void) => {
    const card = row.current?.closest('section')
    change()
    requestAnimationFrame(() => {
      const next = row.current?.querySelector<HTMLElement>('button, a') ?? card?.querySelector<HTMLElement>('[data-weights-head]')
      next?.focus({ preventScroll: true })
    })
  }
  const text = `min-w-0 flex-1 text-xs leading-relaxed ${phone ? 'text-mr-muted' : 'text-muted'}`
  const strong = phone ? 'text-mr-text' : 'text-ink'

  return (
    <div ref={row} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {page.own ? (
        <>
          <p className={`${text} basis-52`}>
            <b className={strong}>Only on this page.</b> Global: {weightSummary(categories, page.global, { even: 'every category at 1' })}
          </p>
          <div className="flex items-center gap-3">
            <QuietAction phone={phone} onClick={() => act(page.backToGlobal)}>Back to global</QuietAction>
            <SaveButton phone={phone} onClick={() => act(() => { page.saveToGlobal(); announce(SAVED_MESSAGE) })} />
          </div>
        </>
      ) : page.undoSave ? (
        <>
          <p className={`${text} basis-52`}>{SAVED_MESSAGE}</p>
          <QuietAction phone={phone} onClick={() => act(page.undoSave ?? (() => {}))}>Undo</QuietAction>
        </>
      ) : (
        <>
          <p className={`${text} basis-52`}>Same as your global weights. Move a slider to try something on this page only.</p>
          <Link to="/settings" className={phone ? 'mr-link min-h-11! shrink-0' : 'inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-link hover:underline sm:min-h-8'}>
            Open Settings
          </Link>
        </>
      )}
    </div>
  )
}

function SaveButton({ phone, onClick }: { phone: boolean; onClick: () => void }) {
  return phone
    ? <PhoneButton size="sm" onClick={onClick}>Save to global</PhoneButton>
    : <Button size="xs" onClick={onClick} className="min-h-11 sm:min-h-8">Save to global</Button>
}

/** The weights of Player Rankings or Trade: the site's until a slider moves. */
export function PageWeightsPanel({ id, categories, page, onChange = page.setWeights, defaultOpen = false, note, className }: {
  id: 'rankings' | 'trade'
  categories: RankingCategory[]
  page: PageWeights
  /** Instead of page.setWeights, when the page has more to do on a change. */
  onChange?: (weights: CategoryWeights) => void
  defaultOpen?: boolean
  note: ReactNode
  className?: string
}) {
  const ordered = orderCategories(categories)
  const [stored] = useState(page.own)
  const always = page.own || page.undoSave !== null
  return (
    <CategoryWeightsPanel
      id={id}
      className={className}
      categories={ordered}
      weights={page.weights}
      onChange={onChange}
      pill={page.own ? 'Only here' : 'Global'}
      marked={page.own}
      defaultOpen={defaultOpen || stored}
      note={note}
      footer={always ? undefined : <PageWeightsStatus page={page} categories={ordered} />}
      status={always ? <PageWeightsStatus page={page} categories={ordered} /> : undefined}
    />
  )
}
