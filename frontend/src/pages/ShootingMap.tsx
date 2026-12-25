import { type ChartMeta, type ScatterRow } from '../utils/scatterMap'
import {
MODES, STATS,
AXIS_ORDER,
pctLike, type StatId
} from '../utils/scatterMap'
import {
storedPair, samePair,
fantasyParamValue,
byNameExact
} from '../components/shootingMap/mapParams'
import { POOL_SIZE, type ShotUnit } from '../utils/shootingMap'
import ShootingMapChart from '../components/shootingMap/ShootingMapChart'
import { Card, Heading, TextInput, Toggle, Button, Select, PeriodChips } from '../ui'
import { ChartPicker, PlayerItem, Seg } from '../components/shootingMap/MapParts'
import { pill, SEG_GROUP, ROW_LABEL } from '../components/shootingMap/mapStyles'
import { leadWithMyTeam, fantasyTeamOptionLabel } from '../myTeam/display'
import TimePeriodSelector from '../components/TimePeriodSelector'
import ErrorMessage from '../components/ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import LoadingSpinner from '../components/LoadingSpinner'
import '../components/shootingMap/shootingMap.css'
import { useShootingMap } from '../components/shootingMap/useShootingMap'

const MIN_GP_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 15, 20]
const MIN_MIN_OPTIONS = [0, 5, 10, 15, 20, 25, 30]
const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C']

export default function ShootingMap() {
  const {
    mobile, period, setPeriod, customRange, setCustomRange, isLoading, isFetching, error, storedPairs, mode, cx, cy,
    unit, minXText, setMinXText, minYText, setMinYText, filter, setFilter, clearThresholds, setPair, pickAxis, setUnit,
    positions, setPositions, setDragMode, minMin, setMinMin, minGp, setMinGp, fantasyTeams, myTeamId, isMyTeam, query,
    setQuery, searchMiss, setSearchMiss, chartRef, teams, team, fantasy, hasMin, data, M, rule, toggle, setParam, minX,
    minY, chartInput, viewKey, selectedRows, top, bottom, trySearch, categoryCount, focus, remove, scoped, rates,
    custom, shot, scouting, scoredIds, gamesText, ruleText, subtitle, emptyText, chips,
  } = useShootingMap()

  const listCard = (title: string, rows: ScatterRow[], empty: string, removable = false) => (
    <Card look="soft" className="rounded-xl p-4">
      <Heading size="small" className="font-semibold mb-1">{title}</Heading>
      {rows.length > 0 ? (
        <ul>
          {rows.map(d => <PlayerItem key={d.key} d={d} meta={M} onFocus={focus} onRemove={removable ? remove : undefined} />)}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
    </Card>
  )
  const thresholdBox = (th: ChartMeta['th1'], text: string, setText: (v: string) => void) => (
    <label className="flex items-center gap-1.5">
      <span>{th.label} ≥</span>
      <TextInput
        type="number"
        inputMode="decimal"
        min={0}
        max={th.suffix === '%' ? 100 : undefined}
        step={th.step}
        placeholder="any"
        className="rounded-lg py-2 sm:py-1.5 w-16 text-center"
        aria-label={`Minimum ${th.label}${th.suffix === '/g' ? ' per game' : ''}`}
        value={text}
        onChange={e => setText(e.target.value)}
      />
      {th.suffix && <span className="text-muted">{th.suffix}</span>}
    </label>
  )

  return (
    <div className="sm-root min-h-screen bg-sunken p-4">
      <div className="max-w-screen-2xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 mb-6">
          <div>
            <Heading as="h1" size="page" className="mb-1">🎯 Player Scatter Map</Heading>
            <p className="text-sm text-ink-4">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-ink-4" aria-hidden="true">
            <span>{M.words.low}</span><span className="sm-ramp" /><span>{M.words.high}</span>
          </div>
        </div>

        <Card as="section" look="soft" className="rounded-xl px-4 py-3.5 mb-4 flex flex-col gap-2.5" aria-label="Chart">
          <ChartPicker mode={mode} cx={cx} cy={cy} onPick={(m, o) => setPair(o.x, o.y, m)}
            onCustom={() => { const [x, y] = storedPair('custom', storedPairs); setPair(x, y, 'custom') }} />
          {mode === 'custom' && (
            <>
              {([[0, 'X axis', cx], [1, 'Y axis', cy]] as [0 | 1, string, StatId][]).map(([axis, title, value]) => (
                <div key={title} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className={ROW_LABEL}>{title}</span>
                  <div className="flex max-w-full overflow-x-auto rounded-lg border border-line-strong text-sm" role="group" aria-label={title}>
                    {AXIS_ORDER.map(id => (
                      <Toggle
                        on={value === id}
                        key={id}
                        onClick={() => pickAxis(axis, id)}
                        className="shrink-0 min-w-[52px] px-3 py-[7px] whitespace-nowrap font-semibold"
                      >{id}</Toggle>
                    ))}
                  </div>
                  <span className="text-sm text-ink-4">{STATS[value].name}{pctLike(STATS[value]) ? '' : ' per game'}</span>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button onClick={() => setPair(cy, cx)} className="rounded-lg text-compact bg-surface">Swap axes</Button>
                <span className="text-compact text-ink-4">Ideas:</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ideas">
                  {MODES[2].options.map(o => (
                    <button key={o.label} type="button" aria-pressed={samePair(o, cx, cy)} className={pill(samePair(o, cx, cy))} onClick={() => setPair(o.x, o.y)}>{o.label}</button>
                  ))}
                </div>
              </div>
            </>
          )}
          <p className="text-compact text-ink-4"><span className="font-semibold text-ink">Color:</span> {ruleText}</p>
        </Card>

        <Card look="soft" className="rounded-xl p-4 mb-6" role="toolbar" aria-label="Display options">
          <div className="flex flex-wrap items-center gap-2">
            {shot && <Seg<ShotUnit> label="Units" value={unit} onChange={setUnit} options={[['pg', 'Per game'], ['tot', 'Totals']]} />}
            <div className={`${SEG_GROUP} max-w-full overflow-x-auto [scrollbar-width:none]`} role="group" aria-label="Filter">
              {chips.map(([key, label]) => label && (
                <Toggle key={key} on={filter === key} className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap" onClick={() => setFilter(key)}>{label}</Toggle>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <label htmlFor="sm-team" className="sr-only">NBA team</label>
            <Select id="sm-team" className="rounded-lg py-2 sm:py-1.5 min-w-0 basis-[calc(50%-4px)] sm:basis-auto" value={team ?? ''} onChange={e => setParam('team', e.target.value)}>
              <option value="">All NBA teams</option>
              {teams.map(t => <option key={t} value={t}>{t}</option>)}
            </Select>
            <label htmlFor="sm-fteam" className="sr-only">Fantasy team</label>
            <Select
              id="sm-fteam"
              className="rounded-lg py-2 sm:py-1.5 min-w-0 basis-[calc(50%-4px)] sm:basis-auto sm:max-w-[200px]"
              value={fantasyParamValue(fantasy)}
              onChange={e => setParam('fteam', e.target.value)}
            >
              <option value="">All fantasy teams</option>
              <option value="rostered">Rostered</option>
              <option value="fa">Free agents / waivers</option>
              {leadWithMyTeam(fantasyTeams ?? [], myTeamId).map(t => (
                <option key={t.team_id} value={t.team_id}>{fantasyTeamOptionLabel(t.team_name, isMyTeam(t.team_id))}</option>
              ))}
            </Select>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-ink-4" role="group" aria-label="Positions">
              <span>Position</span>
              {/* Any of the picked positions; none picked means everyone. */}
              <div className={SEG_GROUP}>
                {POSITIONS.map(pos => {
                  const on = positions.includes(pos)
                  return (
                    <Toggle key={pos} on={on} className="flex-1 sm:flex-none px-2.5 py-2 sm:py-1.5 whitespace-nowrap min-w-10 font-semibold"
                      onClick={() => setPositions(on ? positions.filter(x => x !== pos) : [...positions, pos])}>{pos}</Toggle>
                  )
                })}
              </div>
            </div>
            <div className="relative w-full sm:w-auto">
              <label htmlFor="sm-q" className="sr-only">Find a player</label>
              <TextInput
                id="sm-q" list="sm-names" placeholder="Search player…" autoComplete="off" value={query}
                className="rounded-lg py-2 sm:py-1.5 w-full sm:min-w-[170px]"
                onChange={e => {
                  setQuery(e.target.value)
                  setSearchMiss(false)
                  // Picking from the datalist fills the exact name: jump straight to it.
                  if (byNameExact(data.rows, e.target.value)) trySearch(e.target.value)
                }}
                onKeyDown={e => { if (e.key === 'Enter') trySearch(query) }}
              />
              {searchMiss && <div className="absolute left-2 top-full mt-0.5 text-xs text-danger" role="status">No player found</div>}
              <datalist id="sm-names">
                {data.rows.map(d => <option key={d.key} value={d.name} />)}
              </datalist>
            </div>
            <label className="flex items-center gap-1.5 text-xs sm:text-sm text-ink-4">
              <span>Min games</span>
              <Select
                className="rounded-lg py-2 sm:py-1.5"
                value={minGp}
                onChange={e => setMinGp(Number(e.target.value))}
                title="Fewest games in the selected period"
              >
                {(MIN_GP_OPTIONS.includes(minGp) ? MIN_GP_OPTIONS : [...MIN_GP_OPTIONS, minGp].sort((a, b) => a - b))
                  .map(n => <option key={n} value={n}>{n}+</option>)}
              </Select>
            </label>
            {hasMin && (
              <label className="flex items-center gap-1.5 text-xs sm:text-sm text-ink-4">
                <span>Min minutes per game</span>
                <Select className="rounded-lg py-2 sm:py-1.5" value={minMin} onChange={e => setMinMin(Number(e.target.value))}>
                  {(MIN_MIN_OPTIONS.includes(minMin) ? MIN_MIN_OPTIONS : [...MIN_MIN_OPTIONS, minMin].sort((a, b) => a - b))
                    .map(n => <option key={n} value={n}>{n === 0 ? 'Any' : `${n}+`}</option>)}
                </Select>
              </label>
            )}
          </div>
          <div className="mt-3">
            {mobile ? (
              <PeriodChips value={period} onChange={setPeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
            ) : (
              <TimePeriodSelector value={period} onChange={setPeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
            )}
          </div>
        </Card>

        {error ? (
          <ErrorMessage message={getErrorMessage(error, 'Failed to load players.')} />
        ) : isLoading ? (
          <div className="py-16"><LoadingSpinner /></div>
        ) : data.rows.length === 0 ? (
          <Card look="soft" className="rounded-xl p-8 text-center text-sm text-ink-4">{emptyText}</Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start" style={{ opacity: isFetching ? 0.6 : 1 }}>
            <ShootingMapChart
              ref={chartRef} input={chartInput} viewKey={viewKey} onToggle={toggle} onDragMode={setDragMode}
              toolbar={(
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-ink-4" role="group" aria-label="Thresholds">
                  {thresholdBox(M.th1, minXText, setMinXText)}
                  {thresholdBox(M.th2, minYText, setMinYText)}
                  {(minX !== null || minY !== null) && (
                    <Button variant="link" onClick={clearThresholds}>Clear</Button>
                  )}
                </div>
              )}
            />
            <aside className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="sm:col-span-2 lg:col-span-1">
                {listCard('Pinned players', selectedRows, 'Click a dot or search for a player to pin them. Pinned players stay labeled on the map.', true)}
              </div>
              {listCard(`${M.words.best}${scoped}`, top, 'No players to show.')}
              {listCard(`${M.words.worst}${scoped}`, bottom, 'No other players to show.')}
            </aside>
          </div>
        )}

        <div className="mt-6 space-y-2 text-xs text-ink-4 max-w-4xl">
          {rates ? (
            <>
              <p>
                Every player with at least {minMin} minutes per game and {gamesText} in the selected period is on the map (change both with
                Min minutes per game and Min games). Averages, colors and ranks come from those players.
              </p>
              <p>
                Per-minute value = {rule.kind === 'rate' && rule.stat} per 36 minutes. Every player on one dashed line produces the same per minute: the gray line is the
                pool average, green and red are 1 and 2 standard deviations above and below it. A dot high on the left is a player who
                produces a lot in few minutes.
              </p>
            </>
          ) : (
            <>
              <p>
                "Top {POOL_SIZE}" = the {categoryCount}-category z-score ranking (same as Player Rankings, per game, equal weights) for the
                selected period, minimum {gamesText} (change it with Min games). Averages, the colors and the ranks always come from those {POOL_SIZE} players;
                picking an NBA or fantasy team also shows that team's other players, measured against the same pool.
              </p>
              {custom ? (
                <p>
                  Each stat becomes a z-score: how many standard deviations a player is above or below the average of the top {POOL_SIZE}.
                  {scoredIds.length === 2
                    ? ' The color is the average of the two z-scores, so a player strong in both is the greenest.'
                    : ' Attempts, minutes and usage are volume: more of them is not better, so they are on the chart but not in the color.'}
                  {M.lines && ' Every player on one dashed line has the same average z-score: the gray line is the pool average, green is above it and red below.'}
                  {(STATS[cx].kind === 'pct' || STATS[cy].kind === 'pct')
                    && ' A percentage is scored as in Player Rankings: makes above the pool percentage on the player\'s own attempts, so a good percentage on many attempts counts more than on few.'}
                  {(STATS[cx].kind === 'impact' || STATS[cy].kind === 'impact')
                    && ' FG Imp / FT Imp = makes minus (average % × attempts), per game: the shooting charts\' impact as a stat of its own.'}
                  {(cx === 'USG%' || cy === 'USG%')
                    && ' USG% = the share of his team\'s plays he ends with a shot, free throws or a turnover while on the floor, averaged over his games. A player with no box scores in the period has no usage and is left off.'}
                </p>
              ) : shot && (
                <p>
                  {scouting
                    ? 'TS% = points / (2 × (FGA + 0.44 × FTA)). Points vs. average = points minus what an average scorer gets from the same attempts.'
                    : 'Impact = makes minus (average % × attempts): how many extra makes a player brings to the category.'}
                  {' '}The dashed curves join players with equal impact (±1 and ±2 standard deviations); the straight lines are the pool averages.
                  Players with no attempts are left out. Percentage ranks need {shot.minRank} {shot.att} per game.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
