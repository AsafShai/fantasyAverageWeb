import { useShareWeights } from '../../hooks/useShareWeights'
import { weightsNote } from '../../utils/categoryWeights'
import { useCallback, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import '../shootingMap/shootingMap.css'
import { Segmented } from '../../ui/Segmented'
import { normalizePlayerName } from '../../utils/playerName'
import { usePhoneViewport } from '../../mobile/flag'
import { MinimumMinutesInput } from './MinimumMinutesInput'
import { NightMapPins } from './NightMapPins'
import { NightMapStatPicker } from './NightMapStatPicker'
import { NightMapTiles } from './NightMapTiles'
import { NightStripChart, type NightStripRef } from './NightStripChart'
import type { StripInput } from './nightStrip'
import { NightMapPoster } from '../share/NightMapShareCard'
import { ShareCardButton } from '../share/ShareCardButton'
import { describeMapStat, nightMapMessage, posterTeam } from './nightMapPoster'
import './nightMap.css'
import { buildNightScatter, isCategoryMetric, mapMetricLabel, metricLabel, nightCells, nightLineupOf, nightOwnerLabel, NIGHT_Z, type NightMapSettings, type NightScatterRow, type NightScatterScope } from './nightScatter'
import { DEFAULT_MIN_MINUTES, reweighNightRows, type NightPlayerRow, type NightTeamRef, type NightWeights } from './fantasyNight'
import { Heading } from '../../ui'

const VALUE_VIEWS = [{ value: 'z', label: 'Z-scores' }, { value: 'stats', label: 'Stats' }] as const
const SCOPES = [
  { value: 'all', label: 'All' }, { value: 'rostered', label: 'Rostered' }, { value: 'started', label: 'Started' }, { value: 'fa', label: 'FA' },
] as const
const NO_PINS: ReadonlySet<string> = new Set()
const MAC = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
const NOT_TAKEN: Record<string, string> = { 'FG%': 'took no shots', 'FT%': 'took no free throws' }

/**
 * The players as a graph instead of the table: one stat, every player on one
 * axis, best on top. Its filters are separate from the table's.
 */
export function NightScatterSection({ players, categories, reverseCategories, myTeamId, date, dateLabel, weights, settings, onSettingsChange }: {
  players: NightPlayerRow[]
  categories: string[]
  reverseCategories: string[]
  myTeamId: number | null
  date: string
  /** "Monday, Dec 21" */
  dateLabel: string
  weights?: NightWeights
  settings: NightMapSettings
  onSettingsChange: Dispatch<SetStateAction<NightMapSettings>>
}) {
  const { metric: pickedMetric, values, scope, team: pickedTeam, marked: pickedMark, minMinutes, pins } = settings
  const change = (next: Partial<NightMapSettings>) => onSettingsChange(prev => ({ ...prev, ...next }))
  const setPins = (next: (pins: ReadonlySet<string>) => ReadonlySet<string>) => onSettingsChange(prev => ({ ...prev, pins: next(prev.pins) }))
  // Tapping a button does not take focus from a field on iOS, so a reset starts the minutes field over.
  const [resets, setResets] = useState(0)
  const [query, setQuery] = useState('')
  const chart = useRef<NightStripRef>(null)
  const chartBox = useRef<HTMLDivElement>(null)
  const phone = usePhoneViewport()

  const metrics = [NIGHT_Z, ...categories, 'minutes', 'usage']
  const metric = metrics.includes(pickedMetric) ? pickedMetric : NIGHT_Z
  const teams = useMemo(() => {
    const byKey = new Map<string, NightTeamRef>()
    for (const { fantasyTeam } of players) if (fantasyTeam) byKey.set(fantasyTeam.key, fantasyTeam)
    const mine = (team: NightTeamRef) => Number(myTeamId != null && team.teamId === myTeamId)
    return [...byKey.values()].sort((a, b) => mine(b) - mine(a) || a.name.localeCompare(b.name))
  }, [players, myTeamId])
  // A team with nobody on the floor on this date falls back to all teams.
  const team = teams.some(({ key }) => key === pickedTeam) ? pickedTeam : null
  // The viewer's own team is highlighted until another one is picked.
  const myTeam = teams.find(({ teamId }) => myTeamId != null && teamId === myTeamId)
  const marked = teams.find(({ key }) => key === pickedMark) ?? myTeam ?? null
  const markedKey = marked?.key ?? null
  const scatter = useMemo(
    () => buildNightScatter(players, metric, values, { scope, team, minMinutes }, markedKey, reverseCategories),
    [players, metric, values, scope, team, minMinutes, markedKey, reverseCategories],
  )
  const { rows } = scatter
  // The poster's typefaces load when Share opens; the image waits for them.
  const [posterFonts, setPosterFonts] = useState(false)
  const onPosterFonts = useCallback(() => setPosterFonts(true), [])
  const input = useMemo<StripInput<NightScatterRow>>(() => {
    const { rows, axis, average, format, mark, pin, tipRows } = scatter
    return {
      rows, axis, format, mark, pin, tipRows, selected: pins,
      average: { value: average, label: `Avg of ${rows.length} shown`, text: format(average) },
      tipCells: d => nightCells(d.row, metric),
      tipLineup: d => nightLineupOf(d.row),
      tipSub: d => `${d.row.line.team_abbr} · ${nightOwnerLabel(d.row)}`,
    }
  }, [scatter, pins, metric])

  const togglePin = (key: string) => setPins(prev => {
    const next = new Set(prev)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const show = (key: string) => {
    setPins(prev => new Set(prev).add(key))
    // The pin reaches the chart first, then the view moves to the player.
    requestAnimationFrame(() => {
      chart.current?.focus(key)
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      chartBox.current?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
    })
  }
  const find = (text: string, exact: boolean) => {
    setQuery(text)
    const name = normalizePlayerName(text.trim())
    if (!name) return
    const hit = rows.find(d => normalizePlayerName(d.name) === name) ?? (exact ? undefined : rows.find(d => normalizePlayerName(d.name).includes(name)))
    if (!hit) return
    setQuery('')
    show(hit.key)
  }

  const pinned = rows.filter(d => pins.has(d.key))
  const typed = normalizePlayerName(query.trim())
  const missing = typed !== '' && !rows.some(d => normalizePlayerName(d.name).includes(typed))
  const category = isCategoryMetric(metric)
  // Minutes and usage are neither good nor bad, so their numbers carry no color.
  const colored = metric === NIGHT_Z || category
  // Box score numbers sit on the scale by value, but take their color from the z-score.
  const side = (word: string) => (category && values === 'stats' ? `Z-score ${word} 0` : `${word[0].toUpperCase()}${word.slice(1)} 0`)
  const empty = rows.length === 0
  const isZScore = metric === NIGHT_Z || (category && values === 'z')
  const about = `${isZScore ? '0 is an average fantasy player. ' : ''}Best on top; left or right only makes room.`

  // Free agents have no fantasy team.
  const pickScope = (next: NightScatterScope) => change(next === 'fa' ? { scope: next, team: null } : { scope: next })
  const widen = (minutes: number) => { change({ scope: 'all', team: null, minMinutes: minutes }); setResets(n => n + 1) }
  const reset = (scope !== 'all' || team !== null || minMinutes !== DEFAULT_MIN_MINUTES) && !empty && (
    <button type="button" className="nm-link -my-2 min-h-11 px-2 text-compact md:my-0 md:min-h-9" onClick={() => widen(DEFAULT_MIN_MINUTES)}>Reset filters</button>
  )
  const valuesSwitch = category && (
    <Segmented label="Map values" options={VALUE_VIEWS} value={values} onChange={next => change({ values: next })} size={phone ? 'md' : 'sm'} className="mr-fit nm-values" />
  )
  // Only the Night Z depends on the weights; every other stat is itself.
  const shareWeights = useShareWeights(metric === NIGHT_Z ? weights : undefined)
  const sharePlayers = useMemo(
    () => (metric === NIGHT_Z && weights && !shareWeights.weights ? reweighNightRows(players) : players),
    [metric, weights, shareWeights.weights, players],
  )
  const measured = `Best on top · left or right only makes room${isZScore ? ` · 0 = an average fantasy player` : ''}`
  const stat = describeMapStat(metric, values)
  const crowd = { all: 'players', rostered: 'rostered players', started: 'starters', fa: 'free agents' }[scope]
  const posterTitle = team ? teams.find(t => t.key === team)?.name ?? '' : { all: 'Every player', rostered: 'Rostered players', started: 'Fantasy starters', fa: 'Free agents' }[scope]
  const who = `${rows.length} ${team ? `of ${teams.find(t => t.key === team)?.name}’s ` : ''}${crowd}${minMinutes > 0 ? ` · ${minMinutes}+ minutes` : ''}`
  // The image goes out for the whole league unless asked otherwise; the team stays marked on the page either way.
  const [shareMarked, setShareMarked] = useState(false)
  const shownKey = shareMarked ? markedKey : null
  const shared = useMemo(
    () => buildNightScatter(sharePlayers, metric, values, { scope, team, minMinutes }, shownKey, reverseCategories),
    [sharePlayers, metric, values, scope, team, minMinutes, shownKey, reverseCategories],
  )
  const share = !empty && (
    <ShareCardButton
      title={`Player map ${mapMetricLabel(metric, values)}`}
      sheet={phone}
      pending={!posterFonts}
      weights={shareWeights}
      contentKey={[posterFonts, date, metric, values, scope, minMinutes, shownKey, shared.rows.map(d => `${d.key}:${d.value}`).join(',')].join('|')}
      shareText={nightMapMessage({ dateLabel, stat, team: posterTeam(shared.rows, shared.average, shownKey, shared.axis.flip), scatter: shared, who, url: `${window.location.origin}/fantasy-night?date=${date}` })}
      versions={marked ? { label: 'Who the image is about', options: [{ value: 'league', label: 'Whole league' }, { value: 'team', label: marked.name }], value: shareMarked ? 'team' : 'league', onChange: value => setShareMarked(value === 'team') } : undefined}
      renderCard={() => (
        <NightMapPoster onFonts={onPosterFonts} dateLabel={dateLabel} scatter={shared} title={posterTitle} teamKey={shownKey} metric={metric} colored={colored} stat={stat} note={measured} weightsNote={metric === NIGHT_Z ? weightsNote(shareWeights.weights) : undefined} who={who} />
      )}
    />
  )
  const search = (
    <div>
      <div className="relative">
        <FieldIcon className="nm-find-icon left-3" d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.8 10.8L14 14" />
        <input type="search" list="night-scatter-names" aria-label="Find a player on the map" aria-describedby="night-scatter-missing" placeholder={phone ? 'Find player' : 'Find a player'} value={query} autoComplete="off" enterKeyHint="search"
          className="nm-field ps-9 pe-2" onChange={e => find(e.target.value, true)} onKeyDown={e => { if (e.key === 'Enter') find(query, false) }} />
        <datalist id="night-scatter-names">{rows.map(d => <option key={d.key} value={d.name} />)}</datalist>
      </div>
      <p id="night-scatter-missing" role="status" className={missing ? 'pt-1.5 text-compact text-ink-4' : 'sr-only'}>
        {missing && 'Not on the map. Check the name or the filters.'}
      </p>
    </div>
  )
  const hint = (
    <p className="text-compact text-ink-4">
      <span className="nm-hint-mouse">{MAC ? '⌘' : 'Ctrl'} + scroll to zoom, drag to move, click players to compare</span>
      <span className="nm-hint-touch">Pinch to zoom, tap players to compare</span>
    </p>
  )
  const clearPins = pinned.length > 0 && (
    <button type="button" className="nm-link min-h-11 shrink-0 px-2 text-compact md:min-h-9" onClick={() => setPins(() => NO_PINS)}>Clear pins ({pinned.length})</button>
  )
  return (
    <section className="sm-root nm-card overflow-clip rounded-xl border shadow-sm" aria-labelledby="night-scatter-title" data-testid="night-scatter">
      <header className="flex items-start justify-between gap-6 px-3 pt-3 md:px-5 md:pt-5">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 md:min-h-0 md:items-baseline md:justify-start">
            <Heading id="night-scatter-title" className="text-transparent nm-title bg-gradient-to-r from-link to-brand-to bg-clip-text md:text-2xl dark:to-title-purple">Player map</Heading>
            {phone && valuesSwitch}
            <div className="flex w-full items-center justify-between md:w-auto">
              <p className="whitespace-nowrap text-compact font-medium text-ink-4 tabular-nums md:text-sm" data-testid="night-scatter-count" aria-live="polite">{rows.length} of {players.length} players</p>
              {phone && <div className="flex items-center gap-1">{reset}{share}</div>}
            </div>
          </div>
          {!phone && <p className="mt-1 text-sm text-ink-4">{about}</p>}
          {scatter.missing > 0 && <p className="mt-1 text-compact text-ink-4" data-testid="night-scatter-missing">{scatter.missing} {NOT_TAKEN[metric] ?? `have no ${metricLabel(metric)}`}</p>}
        </div>
        {!phone && <div className="flex shrink-0 items-start gap-3"><div className="w-60">{search}</div><div className="nm-share">{share}</div></div>}
      </header>

      <div className="mt-2 flex items-center gap-3 px-3 md:mt-3 md:px-5">
        <NightMapStatPicker metrics={metrics} values={values} value={metric} onChange={next => change({ metric: next })} />
        {!phone && valuesSwitch && <div className="shrink-0">{valuesSwitch}</div>}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 pt-2 md:gap-3 md:px-5">
        <div className="basis-full md:basis-auto">
          <Segmented label="Players on the map" options={SCOPES} value={scope} onChange={pickScope} size={phone ? 'md' : 'sm'} className={phone ? '' : 'mr-fit'} />
        </div>
        <div className="relative min-w-0 flex-[1_1_116px] md:w-52 md:flex-none">
          <select aria-label="Map fantasy team" value={team ?? ''} disabled={scope === 'fa'} onChange={e => change({ team: e.target.value || null })} className="nm-field appearance-none truncate ps-3 pe-8">
            <option value="">All teams</option>
            {teams.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </select>
          <FieldIcon className="right-3" d="M4 6l4 4 4-4" />
        </div>
        <div className="nm-min flex-[1_0_190px] md:flex-none">
          <MinimumMinutesInput key={resets} value={minMinutes} onChange={next => change({ minMinutes: next })} label="Map min minutes" />
        </div>
        <div className="relative min-w-0 basis-full md:basis-auto">
          <span aria-hidden="true" className="nm-mark-label"><i /><span>Highlight</span></span>
          <select aria-label="Fantasy team to highlight" value={markedKey ?? ''} onChange={e => change({ marked: e.target.value === myTeam?.key ? null : e.target.value || null })} className="nm-field nm-mark-field appearance-none truncate pe-8">
            {!myTeam && <option value="">No team</option>}
            {myTeam && <optgroup label="My team"><option value={myTeam.key}>{myTeam.name}</option></optgroup>}
            <optgroup label={myTeam ? 'Other teams' : 'Teams'}>
              {teams.filter(t => t !== myTeam).map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
            </optgroup>
          </select>
          <FieldIcon className="right-3" d="M4 6l4 4 4-4" />
        </div>
        {!phone && reset}
      </div>

      {empty ? (
        <div className="mt-4 border-t border-line px-4 py-14 text-center">
          <p className="text-base font-semibold text-ink">No players match these filters</p>
          <p className="mt-1 mb-4 text-sm text-ink-4">Lower the minimum minutes or widen who is shown.</p>
          <button type="button" className="nm-main" onClick={() => widen(0)}>Show all players</button>
        </div>
      ) : (
        <>
          <div className="px-3 py-3 md:px-5 md:py-4">
            <NightMapTiles scatter={scatter} metric={metric} weights={weights} colored={colored} onShow={show} />
          </div>
          <div ref={chartBox} className="scroll-mt-20 scroll-mb-24">
            <NightStripChart
              ref={chart}
              input={input}
              viewKey={`${date}|${metric}|${values}|${scope}|${team ?? ''}|${minMinutes}`}
              onToggle={togglePin}
              label={`${rows.length} players by ${mapMetricLabel(metric, values)} on one scale, best on top`}
            >
              {phone ? search : <div className="flex items-center justify-between gap-3">{hint}{clearPins}</div>}
            </NightStripChart>
          </div>
          <NightMapPins rows={pinned} metric={metric} weights={weights} onRemove={togglePin} />
          <footer className="flex flex-col gap-1 border-t border-line px-3 py-2 md:px-5 md:py-3">
            {phone && <p className="pt-1 text-compact text-ink-4">{about}</p>}
            {phone && <div className="flex min-h-11 items-center justify-between gap-2">{hint}{clearPins}</div>}
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-compact text-ink-4" aria-label="Legend">
              {colored && (
                <>
                  <LegendItem mark={<rect x="1" y="1" width="12" height="12" rx="3" fill="var(--hot)" />}>{side('above')}</LegendItem>
                  <LegendItem mark={<rect x="1" y="1" width="12" height="12" rx="3" fill="var(--cold)" />}>{side('below')}</LegendItem>
                </>
              )}
              {marked && (['started', 'bench'] as const).map(lineup => rows.some(d => d.marked && d.lineup === lineup) && (
                <LegendItem key={lineup} mark={<><rect x="0" y="4" width="14" height="6" rx="3" fill="var(--nm-mark)" /><rect x="4.5" y="5" width="5" height="4" rx="2" fill={`var(--nm-${lineup})`} /></>}>{marked.name}: {lineup === 'started' ? 'started' : 'benched'}</LegendItem>
              ))}
              <LegendItem mark={<circle cx="7" cy="7" r="3.5" fill="var(--neutral)" />}>Dot: no room for a face, zoom in</LegendItem>
            </ul>
          </footer>
        </>
      )}
    </section>
  )
}

function FieldIcon({ d, className }: { d: string; className: string }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted ${className}`}><path d={d} /></svg>
  )
}

function LegendItem({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return <li className="inline-flex items-center gap-1.5"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">{mark}</svg><span>{children}</span></li>
}
