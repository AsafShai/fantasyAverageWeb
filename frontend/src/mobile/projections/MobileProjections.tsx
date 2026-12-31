import type { CategoryWeights } from '../../utils/categoryWeights'
import { useCallback, useEffect, useMemo, useState } from 'react'
import PlayerNameLink from '../../components/PlayerNameLink'
import { badgeFromStatus, injuryBadgeTitle, slateStatus } from '../../utils/injuryBadges'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { NbaTeamLogo } from '../../components/NbaTeamSelect'
import { NBA_TEAMS } from '../../components/playerRankings/nbaTeams'
import { IntegerSwitch, ProjectionHeat, ProjectionStatus, ProjectionZ } from '../../components/projections/ProjectionBits'
import { useAdjustableProjection, fmtProjStat, projPctParts } from '../../hooks/useAdjustableProjection'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { changeScope, LINEUP_SORTS, outTeammates, type Lineups, type LineupScope, type LineupSort, type TeamLineup } from '../../hooks/useLineups'
import type { Player, PlayerMatchup, ProjectionStats } from '../../types/api'
import { coherentInts } from '../../utils/coherentRound'
import type { RankingCategory } from '../../utils/playerRankings'
import { PROJECTION_SORTS, PROJECTION_STATUS, PROJECTION_Z_CATEGORIES, displayedProjectionStats, projectionCategoryZ, projectionLineZ, projectionScoreExplanation, sortProjectionRows, toggleTeam, type ProjectionSortKey } from '../../utils/projectionDisplay'
import { BottomSheet, ActiveFilterChips, PhoneButton, PhoneCard, Chip, ChipRow, FilterGroup, FilterSearchRow, FiltersSheet, MinutesStepper, Segmented, StatusPill, useSheetHistory, type ActiveFilter } from '../../ui'
import { SlateCalendarPicker } from '../../components/projections/SlateCalendarPicker'
import { FollowsWeights } from '../../components/WeightsStripe'

export interface MobileProjectionsProps {
  isLoading: boolean
  error: boolean
  slateDate: string
  setSlateDate: (d: string) => void
  upcomingDates: string[]
  pastDates: string[]
  currentSlateDate: string | null | undefined
  integerMode: boolean
  setIntegerMode: (v: boolean) => void
  search: string
  setSearch: (v: string) => void
  nbaTeams: string[]
  setNbaTeams: (v: string[]) => void
  nbaTeamOptions: string[]
  fantasyTeamIds: string[]
  setFantasyTeamIds: (v: string[]) => void
  fantasyTeams: { id: string; name: string; mine: boolean }[]
  matchups: PlayerMatchup[]
  totalWithGames: number
  playerIdMap: Map<string, number>
  lineups: Lineups
  zPool: Player[]
  weights?: CategoryWeights
}

/**
 * Projections on a phone: one card per player (status, injury tag,
 * matchup, minutes stepper, projected line), sort chips and "Reset to default
 * minutes". Projections.tsx keeps the slate, filters and data.
 */
export default function MobileProjections(p: MobileProjectionsProps) {
  const sheet = useSheetHistory('filters')
  const [sort, setSort] = useState<ProjectionSortKey>('z')
  const [resetKey, setResetKey] = useState(0)
  const [adjusted, setAdjusted] = useState<Set<string>>(() => new Set())
  const markAdjusted = useCallback((name: string, on: boolean) => {
    setAdjusted(current => {
      if (current.has(name) === on) return current
      const next = new Set(current)
      if (on) next.add(name)
      else next.delete(name)
      return next
    })
  }, [])
  const lineupSheet = useSheetHistory('lineup')
  const [lineupFor, setLineupFor] = useState<{ team: string; player: string } | null>(null)
  const openLineup = lineupFor ? p.lineups.dialog(lineupFor.team, lineupFor.player) : undefined
  const openedFrom = lineupFor && p.lineups.rows.find((m) => m.player_name === lineupFor.player)?.projection

  const rows = useMemo(
    () => sortProjectionRows(p.matchups, sort, 'desc', p.zPool, p.integerMode, p.weights),
    [p.matchups, sort, p.zPool, p.integerMode, p.weights],
  )

  const teamName = (id: string) => (id === '0' ? 'Free Agents / Waivers' : p.fantasyTeams.find((t) => t.id === id)?.name ?? id)
  const nbaTeamName = (abbr: string) => NBA_TEAMS.find((team) => team.abbr === abbr)?.name ?? abbr
  const nbaTeamChips = [...p.nbaTeamOptions].sort((a, b) => nbaTeamName(a).localeCompare(nbaTeamName(b)))
  const active: ActiveFilter[] = [
    ...p.nbaTeams.map((t) => ({ key: `nba-${t}`, label: nbaTeamName(t), onRemove: () => p.setNbaTeams(toggleTeam(p.nbaTeams, t)) })),
    ...p.fantasyTeamIds.map((id) => ({ key: `ft-${id}`, label: teamName(id), onRemove: () => p.setFantasyTeamIds(toggleTeam(p.fantasyTeamIds, id)) })),
  ]

  return (
    <div className="mr-root mr-page">
      <div>
        <h1 className="mr-h1">Projections</h1>
        <FollowsWeights />
        <p className="mr-meta">
          {p.slateDate
            ? `Slate of ${p.slateDate} — predictions use current player state (what-if view).`
            : "Live model projections for tonight's games."}
        </p>
      </div>

      <div className="mr-frow">
        <span className="mr-meta">Slate</span>
        <div className="min-w-0 flex-1">
          <SlateCalendarPicker
            look="phone"
            slateDate={p.slateDate}
            currentSlateDate={p.currentSlateDate}
            upcomingDates={p.upcomingDates}
            pastDates={p.pastDates}
            onChange={p.setSlateDate}
          />
        </div>
      </div>
      <IntegerSwitch compact on={p.integerMode} onChange={p.setIntegerMode} />

      <FilterSearchRow
        search={p.search}
        onSearchChange={p.setSearch}
        placeholder="Search player..."
        activeCount={active.length}
        onOpenFilters={sheet.show}
        filtersOpen={sheet.open}
      />
      <ActiveFilterChips active={active} idle={['All NBA Teams', 'All Fantasy Teams']} onOpen={sheet.show} />

      <ul className="flex flex-wrap gap-1.5" aria-label="Projection confidence">
        {(Object.keys(PROJECTION_STATUS) as (keyof typeof PROJECTION_STATUS)[]).map(status => (
          <li key={status} className="inline-flex items-center gap-1 text-2xs text-mr-muted">
            <ProjectionStatus status={status} />
            <span>{PROJECTION_STATUS[status].hint}</span>
          </li>
        ))}
      </ul>

      {p.lineups.stalled.length > 0 && (
        <PhoneCard>
          <div className="mr-frow" role="status">
            <span className="flex-1 text-xs/normal font-semibold text-mr-down">
              {p.lineups.stalled.length === 1 ? 'A lineup change' : `${p.lineups.stalled.length} lineup changes`} could not be applied to this game day.
            </span>
            <PhoneButton size="sm" onClick={p.lineups.retry}>Try again</PhoneButton>
          </div>
        </PhoneCard>
      )}

      {p.lineups.changes.length > 0 && (
        <PhoneCard>
          <div className="mr-frow">
            <span className="flex-1 text-sm/normal font-bold text-mr-text">Your lineup changes</span>
            <PhoneButton size="sm" onClick={p.lineups.resetAll}>↺ Injury report</PhoneButton>
          </div>
          <ul className="flex flex-col">
            {p.lineups.changes.map((c) => (
              <li key={c.key} className="flex items-center gap-2 border-t border-mr-divider py-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b className="text-sm/normal text-mr-text">{changeScope(c)}</b>
                  <span className="flex flex-wrap gap-x-3 text-xs/normal font-semibold">
                    {c.out.map((n) => <span key={n} className="text-mr-down">✕ {n} out</span>)}
                    {c.plays.map((n) => <span key={n} className="text-mr-up">✓ {n} plays</span>)}
                  </span>
                </span>
                <PhoneButton size="sm" onClick={() => p.lineups.drop(c.key)} aria-label={`Undo the change for ${changeScope(c)}`}>✕</PhoneButton>
              </li>
            ))}
          </ul>
        </PhoneCard>
      )}

      <div className="mr-frow">
        <span className="mr-meta flex-1" aria-live="polite">{p.matchups.length} players</span>
        {adjusted.size > 0 && (
          <PhoneButton size="sm" onClick={() => setResetKey((k) => k + 1)}>↺ Reset to default minutes</PhoneButton>
        )}
      </div>

      <div className="mr-frow flex-nowrap!">
        <span className="mr-meta">Sort</span>
        <ChipRow label="Sort by">
          {PROJECTION_SORTS.map((s) => (
            <Chip key={s.key} selected={sort === s.key} onClick={() => setSort(s.key)}>{s.label}</Chip>
          ))}
        </ChipRow>
      </div>

      {p.isLoading ? (
        <PhoneCard><p className="mr-meta" role="status">Loading projections...</p></PhoneCard>
      ) : p.error ? (
        <PhoneCard><p className="text-sm/normal text-mr-down" role="alert">Failed to load projections.</p></PhoneCard>
      ) : rows.length === 0 ? (
        <PhoneCard>
          <p className="mr-meta">
            {p.totalWithGames === 0
              ? p.slateDate ? `No games on ${p.slateDate}.` : 'No games today.'
              : 'No players match the filters.'}
          </p>
        </PhoneCard>
      ) : (
        <div className="flex flex-col gap-2.5">
          {rows.map((m) => (
            <ProjectionCard
              key={m.player_name}
              matchup={m}
              integerMode={p.integerMode}
              resetKey={resetKey}
              playerId={p.playerIdMap.get(m.player_name)}
              lineup={p.lineups.lineups.get(m.pro_team)}
              edited={p.lineups.edited(m.pro_team, m.player_name)}
              zPool={p.zPool}
              weights={p.weights}
              onAdjusted={markAdjusted}
              onOpenLineup={(team, player) => { setLineupFor({ team, player }); lineupSheet.show() }}
            />
          ))}
        </div>
      )}

      <BottomSheet
        open={lineupSheet.open && !!openLineup}
        onClose={lineupSheet.hide}
        title={`Who plays · ${openLineup?.team ?? ''}`}
        className="gap-2!"
        action={openLineup?.edited
          ? <PhoneButton size="sm" onClick={() => lineupFor && p.lineups.reset(openLineup.team, lineupFor.player)}>↺ {p.lineups.scope === 'player' ? 'Reset' : 'Injury report'}</PhoneButton>
          : undefined}
      >
        {openLineup && <LineupList lineup={openLineup} playerIds={p.playerIdMap} player={lineupFor && openedFrom ? { name: lineupFor.player, minutes: openedFrom.default_minutes } : undefined} scope={p.lineups.scope} onScope={p.lineups.setScope} sort={p.lineups.sort} onSort={p.lineups.setSort} onSetPlays={(name, plays) => lineupFor && p.lineups.setPlays(openLineup.team, lineupFor.player, name, plays)} />}
      </BottomSheet>

      <FiltersSheet
        open={sheet.open}
        onClose={sheet.hide}
        onReset={() => {
          p.setNbaTeams([])
          p.setFantasyTeamIds([])
        }}
      >
        <FilterGroup label="NBA team" hint="pick any number">
          <ChipRow label="NBA team" wrap>
            <Chip selected={p.nbaTeams.length === 0} onClick={() => p.setNbaTeams([])}>All NBA Teams</Chip>
            {nbaTeamChips.map((t) => (
              <Chip key={t} selected={p.nbaTeams.includes(t)} onClick={() => p.setNbaTeams(toggleTeam(p.nbaTeams, t))}>
                <NbaTeamLogo abbr={t} size={16} />
                {nbaTeamName(t)}
              </Chip>
            ))}
          </ChipRow>
        </FilterGroup>
        <FilterGroup label="Fantasy team" hint="pick any number">
          <ChipRow label="Fantasy team" wrap>
            <Chip selected={p.fantasyTeamIds.length === 0} onClick={() => p.setFantasyTeamIds([])}>All Fantasy Teams</Chip>
            <Chip selected={p.fantasyTeamIds.includes('0')} onClick={() => p.setFantasyTeamIds(toggleTeam(p.fantasyTeamIds, '0'))}>Free Agents / Waivers</Chip>
            {p.fantasyTeams.map((t) => (
              <Chip key={t.id} selected={p.fantasyTeamIds.includes(t.id)} onClick={() => p.setFantasyTeamIds(toggleTeam(p.fantasyTeamIds, t.id))}>
                {fantasyTeamOptionLabel(t.name, t.mine)}
              </Chip>
            ))}
          </ChipRow>
        </FilterGroup>
      </FiltersSheet>
    </div>
  )
}

const LINE: { key: keyof ProjectionStats; label: string }[] = [
  { key: 'pts', label: 'PTS' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'three_pm', label: '3PM' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
]

const LABEL = 'text-2xs font-bold tracking-[0.02em] text-mr-muted'
const NUMBER = 'flex items-baseline gap-1 font-mr-num text-[17px] font-bold text-mr-text tabular-nums'

function LineupList({ lineup, player, playerIds, scope, onScope, sort, onSort, onSetPlays }: {
  lineup: TeamLineup
  playerIds: Map<string, number>
  scope: LineupScope
  onScope: (scope: LineupScope) => void
  sort: LineupSort
  onSort: (sort: LineupSort) => void
  player?: { name: string; minutes: number }
  onSetPlays: (name: string, plays: boolean) => void
}) {
  return (
    <>
      <p className="mr-meta">Out, Doubtful and Suspended count as not playing.</p>
      {player && (
        <Segmented size="sm" label="Apply injury override to" value={scope} onChange={onScope}
          options={[{ value: 'team', label: `All of ${lineup.team}` }, { value: 'player', label: `Only ${player.name}` }]} />
      )}
      <p className="mr-meta flex items-center gap-2 rounded-xl bg-mr-sunken px-2.5 py-1" aria-live="polite">
        {player && (
          <>
            <PlayerHeadshot playerId={playerIds.get(player.name)} size={24} loading="eager" />
            <span className="flex min-w-0 gap-1">
              <span className="truncate">{player.name}:</span>
              <span className="shrink-0">default now <span className="font-bold tabular-nums text-mr-text">{player.minutes.toFixed(1)} min</span></span>
            </span>
          </>
        )}
        <span className="ml-auto shrink-0">{lineup.pending ? 'Updating…' : lineup.edited ? 'Your what-if' : 'As reported'}</span>
      </p>
      <div className="flex items-center gap-2">
        <span className="mr-meta shrink-0" aria-hidden="true">Sort by</span>
        <Segmented size="sm" className="flex-1" label="Sort teammates by" value={sort} onChange={onSort} options={LINEUP_SORTS} />
      </div>
      {/* About four and a half rows, the half saying there is more. A new order starts from its top, so it is a new list. */}
      <ul key={sort} aria-label="Teammates" className="flex max-h-[12.5rem] shrink-0 flex-col overflow-y-auto overscroll-contain">
        {lineup.players.length === 0 && <li className="mr-meta py-2">No other {lineup.team} player gets significant minutes.</li>}
        {lineup.players.map((pl) => (
          <li key={pl.name} className="flex min-h-11 shrink-0 items-center gap-2 border-t border-mr-divider py-1 [&>.mr-pill]:shrink-0 [&>[data-tip]]:shrink-0">
            <PlayerHeadshot playerId={playerIds.get(pl.name)} size={28} loading="eager" className={pl.plays ? '' : 'opacity-50 grayscale'} />
            <span className="min-w-0 flex-1 truncate text-sm/normal font-semibold text-mr-text">{pl.name}</span>
            {pl.status && <StatusPill status={pl.status} source={pl.source ?? undefined} player={pl.name}>{pl.status}</StatusPill>}
            {pl.plays !== pl.reportedPlays && <span className="shrink-0 text-2xs font-bold text-mr-primary">Edited</span>}
            <span className="mr-meta shrink-0 tabular-nums">{Math.round(pl.minutes)} min</span>
            <PhoneButton
              size="sm"
              role="switch"
              aria-checked={pl.plays}
              aria-label={`${pl.name} plays${pl.plays !== pl.reportedPlays ? ' (your change)' : ''}`}
              onClick={() => onSetPlays(pl.name, !pl.plays)}
              className={`w-[84px] shrink-0 ${pl.plays ? 'text-mr-up!' : 'text-mr-down!'} ${pl.plays !== pl.reportedPlays ? 'border-mr-primary! bg-mr-row-me!' : ''}`}
            >
              <span aria-hidden="true">{pl.plays ? '✓' : '✕'}</span> {pl.plays ? 'Plays' : 'Out'}
            </PhoneButton>
          </li>
        ))}
      </ul>
      {lineup.failed && <p role="alert" className="text-sm/normal text-mr-down">Could not update the minutes. Try again.</p>}
    </>
  )
}

function ProjectionCard({ matchup, integerMode, resetKey, playerId, lineup, edited, zPool, weights, onAdjusted, onOpenLineup }: {
  matchup: PlayerMatchup
  integerMode: boolean
  resetKey: number
  playerId: number | undefined
  lineup: TeamLineup | undefined
  edited: boolean
  zPool: Player[]
  weights?: CategoryWeights
  onAdjusted: (name: string, on: boolean) => void
  onOpenLineup: (team: string, player: string) => void
}) {
  const { proj, minutes, stats, setMinutes, resetToDefault, defaultMinutes, isAdjusted } = useAdjustableProjection(matchup, resetKey)
  useEffect(() => {
    onAdjusted(matchup.player_name, isAdjusted)
    return () => onAdjusted(matchup.player_name, false)
  }, [isAdjusted, matchup.player_name, onAdjusted])
  const shown = stats ? displayedProjectionStats(stats, integerMode) : null
  const z = shown ? projectionCategoryZ(matchup, shown, zPool) : {}
  const zOf = (key: string) => z[PROJECTION_Z_CATEGORIES[key] as RankingCategory]
  const lineZ = shown ? projectionLineZ(matchup, shown, zPool, weights) : undefined
  const lineExplanation = shown ? projectionScoreExplanation(matchup, shown, zPool) : null
  const noData = !proj || proj.status === 'red' || !stats
  const status = noData ? 'red' : proj.status
  const def = Math.round(defaultMinutes)
  const out = outTeammates(matchup)
  const injury = slateStatus(matchup)
  const initials = matchup.player_name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')

  const head = (
    <div className="flex min-w-0 items-center gap-2.5">
      <PlayerHeadshot playerId={playerId} size={44} fallback={initials} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 [&>.mr-pill]:shrink-0 [&>[data-tip]]:shrink-0 [&_.mr-pill]:text-3xs/[1.4]!">
          <PlayerNameLink name={matchup.player_name} playerId={playerId} className="min-w-0 truncate font-mr-num text-base/normal font-bold text-mr-primary no-underline" />
          {injury && <StatusPill status={injury} source={matchup.injury_source ?? undefined} title={injuryBadgeTitle(badgeFromStatus(matchup.player_name, injury, matchup.injury_source, matchup)!)} returnDate={matchup.injury_return} player={matchup.player_name}>{injury}</StatusPill>}
        </div>
        <p className="mt-1 flex items-center gap-1 text-xs text-mr-muted">
          <NbaTeamLogo abbr={matchup.pro_team} size={14} />
          <span>{matchup.pro_team}</span>
          <span>{matchup.is_home ? 'vs' : '@'}</span>
          <NbaTeamLogo abbr={matchup.opponent} size={14} />
          <span>{matchup.opponent}</span>
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <ProjectionStatus status={status} reason={proj?.reason} />
        {!noData && (
          <span className="inline-flex items-baseline gap-1 text-sm font-bold tabular-nums text-mr-muted">
            Z <ProjectionZ z={lineZ} look="phone" name={matchup.player_name} playerId={playerId} explanation={lineExplanation} weights={weights} />
          </span>
        )}
      </div>
    </div>
  )

  if (noData) {
    return (
      <section className="mr-card" data-testid="projection-card">
        {head}
        <p className="text-compact text-mr-faint italic">not enough data{proj?.reason ? ` · ${proj.reason}` : ''}</p>
      </section>
    )
  }

  const coherent = integerMode ? coherentInts(stats) : null
  const fg = projPctParts(stats.fg_pct, coherent ? coherent.fgm : stats.fgm, coherent ? coherent.fga : stats.fga, integerMode)
  const ft = projPctParts(stats.ft_pct, coherent ? coherent.ftm : stats.ftm, coherent ? coherent.fta : stats.fta, integerMode)
  const val = (key: keyof ProjectionStats) =>
    coherent && (key === 'pts' || key === 'three_pm') ? String(coherent[key]) : fmtProjStat(stats[key] as number, integerMode)

  return (
    <section className="mr-card" data-testid="projection-card">
      {head}
      <div className="mr-frow">
        <MinutesStepper
          value={Math.round(minutes)}
          defaultValue={def}
          playerName={matchup.player_name}
          onChange={(v) => (v === def ? resetToDefault() : setMinutes(v))}
        />
        {isAdjusted && <span className="text-2xs font-semibold text-mr-text-2">Edited · default {def}</span>}
        {lineup && (
          <PhoneButton size="sm" className="ml-auto" onClick={() => onOpenLineup(matchup.pro_team, matchup.player_name)}
            aria-label={`Who plays for ${matchup.pro_team}${out.length ? `. Minutes adjusted: ${out.join(', ')} out` : ''}`}>
            {(edited || out.length > 0) && <span aria-hidden="true" className={`mr-1 inline-block size-2 rounded-full ${edited ? 'bg-mr-primary' : 'bg-warning-solid'}`} />}
            {edited ? 'Lineup · edited' : out.length > 0 ? `${out.length} out` : 'Lineup'}
          </PhoneButton>
        )}
        {proj.status !== 'green' && proj.reason && <span className="mr-meta">{proj.reason}</span>}
      </div>
      <dl className="grid grid-cols-4 gap-x-1.5 gap-y-2.5">
        {LINE.map((s) => (
          <ProjectionHeat key={s.key} z={zOf(s.key)} label={s.label} look="phone" className="min-w-0 overflow-hidden rounded-lg bg-mr-sunken px-1.5 py-1.5">
            <dt className={LABEL}>{s.label}</dt>
            <dd className={NUMBER}>{val(s.key)}</dd>
          </ProjectionHeat>
        ))}
        <ProjectionHeat z={zOf('fg_pct')} label="FG%" look="phone" className="min-w-0 overflow-hidden rounded-lg bg-mr-sunken px-1.5 py-1.5">
          <dt className={LABEL}>FG%</dt>
          <dd className="flex min-w-0 flex-col font-mr-num font-bold tabular-nums">
            <span className="text-[17px] leading-tight text-mr-text">{fg.pct}</span>
            {fg.ok && <small className="truncate font-mr text-2xs font-medium text-mr-muted">{fg.m}/{fg.a}</small>}
          </dd>
        </ProjectionHeat>
        <ProjectionHeat z={zOf('ft_pct')} label="FT%" look="phone" className="min-w-0 overflow-hidden rounded-lg bg-mr-sunken px-1.5 py-1.5">
          <dt className={LABEL}>FT%</dt>
          <dd className="flex min-w-0 flex-col font-mr-num font-bold tabular-nums">
            <span className="text-[17px] leading-tight text-mr-text">{ft.pct}</span>
            {ft.ok && <small className="truncate font-mr text-2xs font-medium text-mr-muted">{ft.m}/{ft.a}</small>}
          </dd>
        </ProjectionHeat>
      </dl>
    </section>
  )
}
