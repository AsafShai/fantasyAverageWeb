import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { usePersistedState } from '../../hooks/usePersistedState'
import type { RegressionMode, RegressionPlayerGroup, RegressionStat } from '../../types/api'
import { RowButton, Select, Toggle } from '../../ui'
import { BASELINE_LABEL } from '../../utils/trendBaseline'
import { NORMALIZES_COL, sortRegressionGroups, type Filters, type StatFilter } from '../../utils/trendsShared'
import { RangeLegend } from '../shooting/RangeStrip'
import TrendGameLogChart from '../TrendGameLogChart'
import { BaselineCell, Caret, DeltaPill, NormalizePill, ShotMakingCell, StatusBadge, UnusualCell, ZCell } from './cells'
import { EmptyRow, ExpandRow, OwnerTh, PlayerTh, Th, TrendTable, WIDE_ONLY } from './TrendTable'
import { useTrendSort } from './useTrendSort'

/** Both shooting tabs: a player's stats listed together, one open chart per player. */
export function ShootingTable({ items, filters, windowDays, baselineSeasons, mode, normalSigma = 1.5, shotLayer = false }: {
  items: RegressionPlayerGroup[]; filters: Filters; windowDays: number; baselineSeasons: number; mode: RegressionMode
  normalSigma?: number; shotLayer?: boolean
}) {
  const isForm = mode === 'form'
  const colCount = isForm ? 11 : shotLayer ? 12 : 11
  const [hideNormal, setHideNormal] = usePersistedState('trends.hideNormalSwings', false)
  const sort = useTrendSort(isForm ? 'z' : 'dev')
  const [statFilter, setStatFilter] = useState<StatFilter>('all')
  const [expanded, setExpanded] = useState<Record<number, RegressionStat>>({})

  const toggleStat = (playerId: number, stat: RegressionStat) => setExpanded(prev => {
    const next = { ...prev }
    if (next[playerId] === stat) delete next[playerId]
    else next[playerId] = stat
    return next
  })

  const groups = useMemo(
    () => sortRegressionGroups(items, filters, statFilter, sort.col, sort.asc, isForm, !isForm && hideNormal ? normalSigma : null),
    [items, filters, statFilter, sort.col, sort.asc, isForm, hideNormal, normalSigma],
  )

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <Select
          aria-label="Shooting stat"
          value={statFilter}
          onChange={e => setStatFilter(e.target.value as typeof statFilter)}
          className="rounded-lg py-2 text-xs w-full sm:w-auto sm:py-1.5"
        >
          <option value="all">All stats</option>
          <option value="3P%">3P%</option>
          <option value="FT%">FT%</option>
          <option value="FG%">FG%</option>
        </Select>
        {!isForm && (
          <Toggle
            on={hideNormal}
            onClick={() => setHideNormal(h => !h)}
            title={`Hide rows inside the normal range: a gap luck alone often gives for this many attempts (under ${normalSigma}σ)`}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${hideNormal ? 'border-accent' : 'border-line-strong'}`}
          >
            Hide normal ups and downs
          </Toggle>
        )}
      </div>
      <p className="text-xs text-muted mb-2">
        {isForm
          ? 'Filter: a gap of at least 1.5 standard errors — so a hot night on thin volume never lists. Ranked by z: the least likely to be luck first.'
          : 'Shows players whose gap is worth at least 0.35 makes a game (attempts a game × gap). A player’s stats are listed together, biggest gap first. How unusual: his season % against his Baseline for this many attempts.'}
      </p>
      {!isForm && <div className="mb-2"><RangeLegend /></div>}
      <TrendTable caption={isForm ? 'Hot and cold shooting' : 'Shooting against the baseline'}>
        <thead>
          <tr className="border-b border-line bg-sunken">
            <PlayerTh sort={sort} />
            <Th col="team" label="Team" sort={sort} className={WIDE_ONLY} />
            <Th col="g15" label={`G(${windowDays}d)`} sort={sort} className={WIDE_ONLY} />
            <Th col="stat" label="Stat" sort={sort} title="Shooting category: 3P%, FT%, or FG%" />
            {isForm ? (
              <>
                <Th col="cur" label={`Last ${windowDays}d %`} sort={sort} title={`Shooting % over the last ${windowDays} days only — the stretch being judged.`} />
                <Th col="base" label="Baseline %" sort={sort} title="What he normally shoots, excluding this window." />
                <Th col="dev" label="Gap" sort={sort} title="Window % minus baseline %. Negative = cold, positive = hot." />
                <Th col="z" label="z" sort={sort} title="How unlikely the gap is to be luck. Above 1.5 = notable." />
                <Th col="att" label="Att/g" sort={sort} className={WIDE_ONLY} />
                <Th col={NORMALIZES_COL} label="If it normalizes" sort={sort} title="Makes/game change if he reverts to baseline, at current volume." />
              </>
            ) : (
              <>
                <Th col="cur" label="Season%" sort={sort} title="Shooting % across the whole season to date (made/attempted below). This is the number compared against the baseline." />
                <Th col="base" label="Baseline" sort={sort} title={`What he shot before this season (${BASELINE_LABEL[baselineSeasons]}, the Baseline switch above). FG%: adjusted for his mix of 2s and 3s (his earlier 2P% and 3P% on this season's share of each).`} />
                <Th col="dev" label="vs Baseline" sort={sort} title="Season% minus Baseline%. Negative = cold, positive = hot." />
                <Th col="sigma" label="How unusual" sort={sort} title={`The luck test: his season % against his Baseline for this many attempts, in standard deviations (σ). Inside the grey band (±${normalSigma}σ) is a gap luck alone gives about 7 times in 8.`} />
                {shotLayer && <Th col="making" label="Makes vs league" sort={sort} title="FG% rows: his eFG% minus the league's on shots like his (same area and distance, ESPN play-by-play), in eFG% points. eFG%: FG% with a made three counting as 1.5 makes. Below: whether his shots got easier or harder than last season." />}
                <Th col="att" label="Att/g" sort={sort} className={WIDE_ONLY} />
                <Th col={NORMALIZES_COL} label="If it normalizes" sort={sort} title="Makes/game change if he reverts to baseline, at current volume." />
              </>
            )}
            <OwnerTh />
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 && (
            <EmptyRow
              colSpan={colCount}
              noneQualify={items.length === 0}
              hint={isForm && baselineSeasons === 0 ? 'Early in the season, try "Last season only".' : undefined}
            />
          )}
          {groups.map(({ group, stats }) => {
            const openStat = expanded[group.player_id]
            const toggle = (stat: RegressionStat) => toggleStat(group.player_id, stat)
            return (
            <Fragment key={group.player_id}>
            {stats.map((s, i) => {
              const active = openStat === s.stat
              return (
              <tr
                key={`${group.player_id}-${s.stat}`}
                onClick={() => toggle(s.stat)}
                className={`cursor-pointer border-b border-line-soft hover:bg-sunken ${active ? 'bg-tint-blue' : i > 0 ? 'bg-well' : ''}`}
              >
                {i === 0 && (
                  <>
                    <th scope="row" rowSpan={stats.length} className="ui-row-name align-top font-medium text-ink whitespace-nowrap sticky left-0 z-10 bg-surface border-r border-line">
                      <Caret open={openStat !== undefined} />{group.player_name}
                    </th>
                    <td rowSpan={stats.length} className="hidden sm:table-cell align-top text-muted">{group.pro_team}</td>
                    <td rowSpan={stats.length} className="hidden sm:table-cell align-top text-ink-3">{group.games_last_15d}</td>
                  </>
                )}
                <td className={`text-ink-3 ${i > 0 ? 'pl-5 sm:pl-3' : ''}`}>
                  {i > 0 && <span aria-hidden="true" className="text-faint">↳ </span>}
                  <RowButton aria-expanded={active} aria-label={`${group.player_name} ${s.stat}`} onClick={() => toggle(s.stat)}>{s.stat}</RowButton>
                </td>
                <td className="text-ink-3">
                  {s.current_pct.toFixed(1)}%
                  {!isForm && s.attempts != null && <span className="block text-3xs text-faint tabular-nums">{s.made}/{s.attempts}</span>}
                </td>
                <td className="text-ink-3"><BaselineCell s={s} /></td>
                <td><DeltaPill value={s.dev} unit="%" /></td>
                {isForm && <td><ZCell z={s.z} /></td>}
                {!isForm && <td><UnusualCell sigma={s.sigma} k={normalSigma} /></td>}
                {!isForm && shotLayer && <td><ShotMakingCell s={s} /></td>}
                <td className={`${WIDE_ONLY} text-ink-3`}>{s.attempts_per_game.toFixed(1)}</td>
                <td><NormalizePill stat={s} /></td>
                {i === 0 && <td rowSpan={stats.length} className="align-top"><StatusBadge fantasyStatus={group.fantasy_status} /></td>}
              </tr>
            )})}
            {openStat !== undefined && (
              <ExpandRow colSpan={colCount}>
                <Link to={`/player/${group.player_id}?tab=shooting`} className="mb-2 inline-block text-xs text-link hover:underline">
                  {group.player_name}’s shooting breakdown →
                </Link>
                <TrendGameLogChart
                  playerId={group.player_id}
                  playerName={group.player_name}
                  mode="shooting"
                  regressionMode={mode}
                  windowDays={windowDays}
                  baselineSeasons={baselineSeasons}
                  stat={openStat}
                  qualifiedStats={stats.map(s => s.stat)}
                  onStatChange={stat => setExpanded(prev => ({ ...prev, [group.player_id]: stat }))}
                />
              </ExpandRow>
            )}
            </Fragment>
          )})}
        </tbody>
      </TrendTable>
    </div>
  )
}
