import { useState } from 'react'
import { Link } from 'react-router'
import { useGetAdpMoversQuery } from '../../store/api/fantasyApi'
import { usePersistedState } from '../../hooks/usePersistedState'
import { getErrorMessage } from '../../utils/errorMessage'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import PlayerIdentityCell from '../../components/draft/PlayerIdentityCell'
import { SITE_LABEL, formatAdp, sitesForMetric, type AdpSiteKey } from '../../utils/adp'
import {
  MOVERS_TOP_OPTIONS,
  MOVERS_WINDOWS,
  SHOW_ALL_SECTIONS,
  type MoversDirection,
  type MoversShown,
  type MoversWindow,
  effectiveWindow,
  formatMoveDelta,
  formatMoverDate,
  moversQueryArgs,
  pickSections,
  shortDateRange,
} from '../../utils/adpMovers'
import type { AdpMetric, AdpMover, AdpMoversSection, AdpSnapshotHistory } from '../../types/api'
import { Heading, Card, Toggle, TextInput, Checkbox } from '../../ui'

const SITE_STORAGE: Record<AdpMetric, string> = {
  adp: 'draft.movers.adpSites',
  rank: 'draft.movers.rankSites',
}

function MoverRow({ mover, index, kind }: { mover: AdpMover; index: number; kind: 'up' | 'down' }) {
  const color =
    kind === 'up' ? 'text-good' : 'text-bad'
  return (
    <li className="flex items-center gap-2 py-2 border-b border-line-soft last:border-b-0">
      <span className="w-4 shrink-0 text-right text-xs tabular-nums text-faint">{index + 1}</span>
      <span className={`w-14 shrink-0 text-right text-lg font-bold tabular-nums ${color}`}>
        {formatMoveDelta(mover.delta)}
      </span>
      <div className="min-w-0 flex-1">
        <PlayerIdentityCell
          name={mover.name}
          playerId={mover.espn_id}
          photoUrl={mover.photo_url}
          teamAbbr={mover.team_abbr}
          positions={mover.positions}
        />
        <div className="pl-10 text-2xs tabular-nums text-muted">
          {formatAdp(mover.from_value)} → {formatAdp(mover.to_value)}
        </div>
      </div>
    </li>
  )
}

function MoverList({
  title,
  movers,
  kind,
  empty,
  scroll,
}: {
  title: string
  movers: AdpMover[]
  kind: 'up' | 'down'
  empty: string
  scroll: boolean
}) {
  const accent =
    kind === 'up'
      ? 'border-good-solid text-good-strong'
      : 'border-bad-solid text-bad-strong'
  return (
    <div className="min-w-0">
      <h3 className={`text-xs font-bold uppercase tracking-wide pb-1 mb-1 border-b-2 ${accent}`}>{title}</h3>
      {movers.length ? (
        <ol className={scroll ? 'max-h-[28rem] overflow-y-auto overscroll-contain pr-1' : undefined}>
          {movers.map((m, i) => (
            <MoverRow key={m.id} mover={m} index={i} kind={kind} />
          ))}
        </ol>
      ) : (
        <p className="text-sm text-faint py-3">{empty}</p>
      )}
    </div>
  )
}

function InOutList({
  title,
  movers,
  field,
  scroll,
}: {
  title: string
  movers: AdpMover[]
  field: 'to_value' | 'from_value'
  scroll: boolean
}) {
  if (!movers.length) return null
  return (
    <div className="min-w-0">
      <Heading as="h4" size="label" className="text-muted mb-1">{title}</Heading>
      <ul className={`flex flex-wrap gap-1.5 ${scroll ? 'max-h-32 overflow-y-auto overscroll-contain' : ''}`}>
        {movers.map((m) => (
          <li
            key={m.id}
            className="text-xs rounded-full px-2 py-0.5 bg-sunken-2 text-ink-3"
          >
            {m.name} <span className="tabular-nums text-muted">{formatAdp(m[field])}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SectionCard({
  section,
  direction,
  metric,
  top,
}: {
  section: AdpMoversSection
  direction: MoversDirection
  metric: AdpMetric
  top: number
}) {
  const unit = metric === 'adp' ? 'ADP' : 'rank'
  const range = shortDateRange(section.from_date, section.to_date)
  const hasMoves = section.risers.length || section.fallers.length
  const nothing = !hasMoves && !section.entered.length && !section.exited.length
  const depth = top ? `top ${top}` : 'the list'
  // Rankings come back uncapped, so each list scrolls inside the card instead of stretching the page.
  const scroll = metric === 'rank'
  return (
    <Card as="section" look="raised" className="p-3 sm:p-4 min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <Heading size="base" className="text-ink-2">
          {section.label} {unit === 'ADP' ? 'ADP' : 'Rankings'}
        </Heading>
        {range ? <span className="text-xs text-muted tabular-nums whitespace-nowrap">{range}</span> : null}
      </div>
      {section.note ? <p className="text-xs text-warning-strong mb-2">{section.note}</p> : null}
      {nothing && !section.note ? (
        <p className="text-sm text-faint py-2">No movement in {depth} for this period.</p>
      ) : null}
      {!nothing ? (
        <div className={`grid gap-4 ${direction === 'both' ? 'sm:grid-cols-2' : ''}`}>
          {direction !== 'fallers' ? (
            <MoverList title="Biggest risers" movers={section.risers} kind="up" empty="No risers." scroll={scroll} />
          ) : null}
          {direction !== 'risers' ? (
            <MoverList title="Biggest fallers" movers={section.fallers} kind="down" empty="No fallers." scroll={scroll} />
          ) : null}
        </div>
      ) : null}
      {section.entered.length || section.exited.length ? (
        <div className="mt-3 pt-3 border-t border-line-soft space-y-2">
          <InOutList title={`New in ${depth}`} movers={section.entered} field="to_value" scroll={scroll} />
          <InOutList title={`Dropped out of ${depth}`} movers={section.exited} field="from_value" scroll={scroll} />
        </div>
      ) : null}
      {section.compared ? (
        <p className="mt-2 text-2xs text-faint">{section.compared} players compared.</p>
      ) : null}
    </Card>
  )
}

function HistoryNote({ history, metric }: { history: AdpSnapshotHistory[]; metric: AdpMetric }) {
  if (!history.length) return null
  return (
    <div className="text-xs text-muted space-y-0.5">
      {history.map((h) => (
        <p key={h.key}>
          <span className="font-semibold">{h.label}:</span>{' '}
          {h.first_date ? (
            <>
              history since {formatMoverDate(h.first_date)}
              {metric === 'rank' ? (
                <>
                  {' · '}
                  {h.change_dates.length
                    ? `rankings updated ${h.change_dates.slice(-4).map(formatMoverDate).join(', ')}`
                    : 'no rankings update recorded yet'}
                </>
              ) : null}
            </>
          ) : (
            'no history yet'
          )}
        </p>
      ))}
    </div>
  )
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { key: T; label: string }[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted shrink-0">{label}</span>
      <div className="inline-flex flex-wrap rounded-md border border-line-strong overflow-hidden">
        {options.map((opt) => (
          <Toggle
            on={value === opt.key}
            key={String(opt.key)}
            onClick={() => onChange(opt.key)}
            className="min-h-9 px-2.5 py-1 text-xs font-semibold"
          >
            {opt.label}
          </Toggle>
        ))}
      </div>
    </div>
  )
}

export default function MoversPage() {
  const [metric, setMetric] = usePersistedState<AdpMetric>('draft.movers.metric', 'adp')
  const [adpSitesRaw, setAdpSites] = usePersistedState<AdpSiteKey[]>(SITE_STORAGE.adp, sitesForMetric('adp'))
  const [rankSitesRaw, setRankSites] = usePersistedState<AdpSiteKey[]>(SITE_STORAGE.rank, sitesForMetric('rank'))
  const [adpWindow, setAdpWindow] = usePersistedState<MoversWindow>('draft.movers.adpWindow', '3d')
  const [rankWindow, setRankWindow] = usePersistedState<MoversWindow>('draft.movers.rankWindow', 'last_update')
  const [direction, setDirection] = usePersistedState<MoversDirection>('draft.movers.direction', 'both')
  const [top, setTop] = usePersistedState<number>('draft.movers.top', 150)
  const [shown, setShown] = usePersistedState<MoversShown>('draft.movers.shown', 'blend')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  const available = sitesForMetric(metric)
  const stored = metric === 'adp' ? adpSitesRaw : rankSitesRaw
  const sites = available.filter((s) => stored.includes(s))
  const activeSites = sites.length ? sites : available
  const setSites = metric === 'adp' ? setAdpSites : setRankSites
  const period = effectiveWindow(metric, metric === 'adp' ? adpWindow : rankWindow)
  const setPeriod = metric === 'adp' ? setAdpWindow : setRankWindow

  const toggleSite = (site: AdpSiteKey) =>
    setSites((prev) => (prev.includes(site) ? prev.filter((s) => s !== site) : [...prev, site]))

  // RTK Query keys requests by serialized args, so a fresh object each render is fine.
  const args = moversQueryArgs({ metric, sites: activeSites, window: period, top, customFrom, customTo })
  const { data, isLoading, isFetching, error } = useGetAdpMoversQuery(args ?? { metric, mode: 'range', top }, {
    skip: args === null,
  })

  const visible = data ? pickSections(data.sections, shown) : []
  const visibleKey = shown === SHOW_ALL_SECTIONS ? shown : (visible[0]?.key ?? shown)

  const windows = MOVERS_WINDOWS.filter((w) => w.key !== 'last_update' || metric === 'rank')

  return (
    <div className="max-w-screen-2xl mx-auto px-4 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-4">
        <div>
          <Heading as="h1" size="page" className="text-ink-2">
            {metric === 'adp' ? 'ADP Movers' : 'Rankings Movers'}
          </Heading>
          <p className="text-sm text-muted mt-1 max-w-3xl">
            {metric === 'adp'
              ? 'Who is climbing and sliding in drafts. Each site’s ADP is saved once a day, and a move is the change between the two dates. Blend only counts sites that list the player on both dates.'
              : 'How each site’s own rankings changed. Sites republish rankings every week or two, so “Latest update” compares each site’s newest list with the one before it.'}
          </p>
        </div>
        <Link to="/draft/rankings-adp" className="text-sm text-link-strong hover:underline whitespace-nowrap">
          Open Rankings &amp; ADP
        </Link>
      </div>

      <Card look="raised" className="p-3 sm:p-4 mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented
            label="View"
            options={[
              { key: 'adp' as AdpMetric, label: 'ADP' },
              { key: 'rank' as AdpMetric, label: 'Rankings' },
            ]}
            value={metric}
            onChange={setMetric}
          />
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Sites</span>
            {available.map((site) => (
              <label key={site} className="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                <Checkbox
                  checked={activeSites.includes(site)}
                  onChange={() => toggleSite(site)}
                />
                {SITE_LABEL[site]}
              </label>
            ))}
          </div>
          <Segmented
            label="Show"
            options={[
              { key: 'both' as MoversDirection, label: 'Both' },
              { key: 'risers' as MoversDirection, label: 'Risers' },
              { key: 'fallers' as MoversDirection, label: 'Fallers' },
            ]}
            value={direction}
            onChange={setDirection}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented label="Period" options={windows} value={period} onChange={setPeriod} />
          {period === 'custom' ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <TextInput
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="From date"
                className="py-1 text-base"
              />
              <span className="text-faint">→</span>
              <TextInput
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="To date"
                className="py-1 text-base"
              />
            </div>
          ) : null}
          <Segmented
            label="Depth"
            options={MOVERS_TOP_OPTIONS.map((n) => ({ key: n, label: n ? `Top ${n}` : 'All' }))}
            value={top}
            onChange={setTop}
          />
        </div>
      </Card>

      {args === null ? (
        <p className="text-sm text-muted py-6 text-center">Pick a start date to compare.</p>
      ) : isLoading && !data ? (
        <LoadingSpinner />
      ) : error && !data ? (
        <ErrorMessage message={getErrorMessage(error, 'Failed to load movers')} />
      ) : data ? (
        <div className={isFetching ? 'opacity-70' : undefined}>
          {data.sections.length > 1 ? (
            <div className="mb-3">
              <Segmented
                label="List"
                options={[
                  ...data.sections.map((s) => ({ key: s.key, label: s.label })),
                  { key: SHOW_ALL_SECTIONS, label: 'All side by side' },
                ]}
                value={visibleKey}
                onChange={setShown}
              />
            </div>
          ) : null}
          <div className={visible.length > 1 ? 'grid gap-4 lg:grid-cols-2' : 'max-w-4xl'}>
            {visible.map((section) => (
              <SectionCard key={section.key} section={section} direction={direction} metric={metric} top={top} />
            ))}
          </div>
          <div className="mt-4">
            <HistoryNote history={data.history} metric={metric} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
