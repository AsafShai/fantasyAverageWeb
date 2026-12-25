import DateRangePicker from '../components/DateRangePicker'
import ErrorMessage from '../components/ErrorMessage'
import LoadingSpinner from '../components/LoadingSpinner'
import { CategoryTable, MinutesTable, UsageTable } from '../components/trends/MoversTables'
import { ShootingTable } from '../components/trends/ShootingTable'
import { useTrendsPage } from '../hooks/useTrendsPage'
import { useMobileRedesign } from '../mobile/flag'
import MobileTrends from '../mobile/trends/MobileTrends'
import { fantasyTeamOptionLabel } from '../myTeam/display'
import { Heading, Select, TextInput, Toggle } from '../ui'
import { formatShort } from '../utils/dateRange'
import {
  ALL_POSITIONS, BASELINE_OPTIONS, FORM_BASELINE_OPTIONS, OWNERSHIP_OPTIONS, TABS, WINDOW_OPTIONS,
} from '../utils/trendsShared'

export default function Trends() {
  const mobile = useMobileRedesign()
  const t = useTrendsPage(mobile)

  const customPanel = (
    <>
      {!t.anchorIso ? (
        <p className="text-xs text-muted py-2">
          {t.anchorLoading ? 'Loading latest game day…' : 'Could not determine the latest game day.'}
        </p>
              ) : (
                <>
          <DateRangePicker
            seasonStart={t.customMinStartIso}
            fixedEnd={t.anchorIso}
            initialStart={t.customStartIso ?? ''}
            onApply={t.handleCustomApply}
          />
          {t.customError && <p role="alert" className="mt-1 text-xs text-danger"><span aria-hidden="true">⚠</span> {t.customError}</p>}
                </>
              )}
    </>
  )

  if (mobile) return <MobileTrends {...t} customPanel={customPanel} />

  return (
    <div className="min-h-screen bg-sunken p-4">
      <div className="max-w-screen-2xl mx-auto">
        <Heading as="h1" size="page" className="mb-1"><span aria-hidden="true">📈 </span>Trends</Heading>
        <p className="text-sm text-muted mb-6">Whose situation just changed — minutes, usage, scoring categories, shooting. Click any player for their game-by-game chart.</p>

        <div className="bg-surface rounded-xl shadow p-4 sm:p-4 mb-6 space-y-4">
          {/* mobile: one control group per full-width row, buttons stretched to a
              common edge; desktop keeps the flowing single row */}
          <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-2 sm:gap-y-3 sm:items-center">
            {/* five tabs overflow one row at 390px, so mobile gets a 2-column grid, the odd last tab full width */}
            <div role="group" aria-label="What changed" className="col-span-2 grid grid-cols-2 sm:flex rounded-lg border border-line-strong overflow-hidden text-xs sm:text-sm">
              {TABS.map(([key, label, help]) => (
                <Toggle
                  on={t.tab === key}
                  key={key}
                  onClick={() => t.setTab(key)}
                  title={help}
                  className="px-3 py-2 sm:py-1.5 whitespace-nowrap last:col-span-2"
                >
                  {label}
                </Toggle>
              ))}
            </div>
            <TextInput
              type="text"
              aria-label="Search player"
              placeholder="Search player…"
              value={t.filters.nameFilter}
              onChange={e => t.setSearch(e.target.value)}
              className="rounded-lg py-2 sm:py-1.5 sm:min-w-[150px]"
            />
            <Select
              aria-label="Position"
              value={t.position ?? ''}
              onChange={e => t.setPosition(e.target.value || null)}
              className="rounded-lg py-2 sm:py-1.5"
            >
              <option value="">All positions</option>
              {ALL_POSITIONS.map(p => <option key={p} value={p}>{p}</option>)}
            </Select>
            <span className="hidden sm:block flex-1" />
            <div className="col-span-2 flex flex-wrap items-center gap-2">
              {t.isShootingSeasonTab && (
                <span className="text-xs text-faint whitespace-nowrap">Activity window</span>
              )}
              <div
                role="group"
                aria-label="Activity window"
                className={`flex rounded-lg border overflow-hidden text-xs sm:text-sm ${t.isShootingSeasonTab ? 'border-line opacity-70' : 'border-line-strong'}`}
                title={t.isShootingSeasonTab
                  ? "Doesn't change who is flagged or the Season% / baseline numbers. Only sets the G column, the Min games filter, and the highlighted stretch in the player chart."
                  : 'Recency window for the G column and eligibility filter'}
              >
                {WINDOW_OPTIONS.map(d => (
                  <Toggle
                    on={!t.customStartIso && t.windowDays === d}
                    key={d}
                    onClick={() => t.selectPreset(d)}
                    className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap"
                  >
                    {d}d
                  </Toggle>
                ))}
                <Toggle
                  on={!!t.customStartIso}
                  onClick={t.toggleCustom}
                  aria-expanded={t.customOpen}
                  title="Pick a custom start date — the window always ends on the latest game day"
                  className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap"
                >
                  <span aria-hidden="true">📆 </span>Custom
                </Toggle>
              </div>
              {t.customStartIso && !t.customOpen && (
                <span className="text-xs text-ink-4 whitespace-nowrap">
                  since {formatShort(t.customStartIso)} · {t.windowDays} days
                </span>
              )}
              {t.gameNights !== null && (
                <span className="text-xs text-muted whitespace-nowrap">{t.gameNights} game nights</span>
              )}
            </div>
            {!t.isShootingSeasonTab && t.windowDays < 10 && (
              <p className="col-span-2 text-xs text-warning-strong bg-tint-amber border border-line-amber rounded-lg px-2.5 py-1.5">
                ⚠ Short window ({t.windowDays}d) — most rows will be based on very few games and marked <span className="font-semibold">partial</span>.
              </p>
            )}
            {t.customOpen && <div className="col-span-2">{customPanel}</div>}
            <div role="group" aria-label="Ownership" className="col-span-2 flex rounded-lg border border-line-strong overflow-hidden text-xs sm:text-sm" title="Which players to show: everyone, free agents only, or rostered only">
              {OWNERSHIP_OPTIONS.map(([key, label]) => (
                <Toggle
                  on={t.filters.ownership === key}
                  key={key}
                  onClick={() => t.setOwnership(key)}
                  className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap"
                >
                  {label}
                </Toggle>
              ))}
            </div>
            <Select
              aria-label="Fantasy team"
              value={t.fantasyTeam ?? ''}
              onChange={e => t.setFantasyTeam(e.target.value || null)}
              title="Show only players on one fantasy team"
              className="rounded-lg py-2 col-span-2 sm:py-1.5 sm:max-w-[170px]"
            >
              <option value="">All fantasy teams</option>
              {t.teamOptions.map(team => (
                <option key={team} value={team}>{fantasyTeamOptionLabel(team, team === t.myTeamName)}</option>
              ))}
            </Select>
            <label className="col-span-2 flex items-center gap-1.5 text-xs sm:text-sm text-ink-4">
              <span className="w-[72px] sm:w-auto shrink-0">Min games</span>
              <Select
                value={t.effectiveMinGames}
                onChange={e => t.setMinGames(Number(e.target.value))}
                title={t.minGamesFloor > 0
                  ? `Fewest games in the last ${t.windowDays} days (at least ${t.minGamesFloor} here)`
                  : `Fewest games in the last ${t.windowDays} days`}
                className="rounded-lg py-2 flex-1 sm:flex-none sm:py-1.5"
              >
                {t.minGamesOptions.map(n => <option key={n} value={n}>{n === 0 ? 'Any' : `${n}+`}</option>)}
              </Select>
            </label>
            {t.tab === 'categories' && (
              <div className="col-span-2 sm:basis-full flex items-center gap-1.5 overflow-x-auto sm:flex-wrap" role="group" aria-label="Category">
                <span className="shrink-0 text-xs sm:text-sm text-ink-4 mr-1">Category</span>
                {t.leagueCats.map(c => (
                  <Toggle
                    on={t.activeCategory === c}
                    key={c}
                    onClick={() => t.setCategory(c)}
                    title={`Players whose ${c} per game moved`}
                    className={`shrink-0 px-2.5 py-2 sm:py-1.5 rounded-lg border text-xs sm:text-sm whitespace-nowrap ${t.activeCategory === c ? 'border-accent' : 'border-line-strong'}`}
                  >
                    {c}
                  </Toggle>
                ))}
              </div>
            )}
            {t.isShooting && (
              <div
                role="group"
                aria-label="Baseline"
                className="col-span-2 flex flex-col items-stretch gap-1 sm:flex-row sm:items-center sm:gap-1.5 sm:ml-4 text-xs sm:text-sm text-ink-4"
                title={t.isFormTab
                  ? 'What the last-N-days window is judged against. Whichever past seasons you pick are pooled with this season up to the start of the window — never the window itself.'
                  : "Which past seasons this season's shooting is measured against."}
              >
                <span className="shrink-0">Baseline</span>
                <div className="flex flex-1 sm:flex-none rounded-lg border border-line-strong overflow-hidden text-xs sm:text-sm">
                  {(t.isFormTab ? FORM_BASELINE_OPTIONS : BASELINE_OPTIONS).map(([value, label, help]) => (
                    <Toggle
                      on={t.baselineSeasons === value}
                      key={value}
                      onClick={() => t.setBaselineSeasons(value)}
                      title={help}
                      className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap"
                    >
                      {label}
                    </Toggle>
                  ))}
                </div>
              </div>
            )}
          </div>

          {t.isLoading && <LoadingSpinner />}
          {t.errorMessage && <ErrorMessage message={t.errorMessage} />}

          {!t.isLoading && !t.errorMessage && (
            <>
              {t.eligibilityRule && <p className="text-xs text-muted">{t.eligibilityRule}</p>}
              {t.tab === 'minutes' && t.minutes && <MinutesTable items={t.minutes} filters={t.filters} windowDays={t.windowDays} />}
              {t.tab === 'usage' && t.usage && <UsageTable items={t.usage} filters={t.filters} windowDays={t.windowDays} />}
              {t.tab === 'categories' && t.categories && (
                <CategoryTable key={t.activeCategory} items={t.categories} cat={t.activeCategory} cats={t.leagueCats} reverse={t.reverseCats} filters={t.filters} windowDays={t.windowDays} />
              )}
              {t.isShooting && t.regression && (
                <ShootingTable
                  key={t.regression.mode}
                  items={t.regression.items}
                  filters={t.filters}
                  windowDays={t.windowDays}
                  baselineSeasons={t.regression.baseline_seasons}
                  mode={t.regression.mode}
                  normalSigma={t.regression.normal_range_sigma}
                  shotLayer={t.regression.shot_layer}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
