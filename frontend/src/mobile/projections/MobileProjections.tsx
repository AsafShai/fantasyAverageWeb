import { useMemo, useState } from 'react'
import PlayerNameLink from '../../components/PlayerNameLink'
import { badgeFromStatus, injuryBadgeTitle, slateStatus } from '../../utils/injuryBadges'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { useAdjustableProjection, fmtProjStat, projPctParts } from '../../hooks/useAdjustableProjection'
import { fantasyTeamOptionLabel } from '../../myTeam/display'
import { changeScope, outTeammates, type Lineups, type LineupScope, type TeamLineup } from '../../hooks/useLineups'
import type { PlayerMatchup, ProjectionStats } from '../../types/api'
import { coherentInts } from '../../utils/coherentRound'
import { BottomSheet, ActiveFilterChips, PhoneButton, PhoneCard, Chip, ChipRow, FilterGroup, FilterSearchRow, FiltersSheet, MinutesStepper, Segmented, SelectSheet, StatusPill, useSheetHistory, type ActiveFilter, Checkbox } from '../../ui'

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
  nbaTeam: string
  setNbaTeam: (v: string) => void
  nbaTeamOptions: string[]
  fantasyTeamId: string
  setFantasyTeamId: (v: string) => void
  /** Fantasy teams, my team first. */
  fantasyTeams: { id: string; name: string; mine: boolean }[]
  /** After the page's filters. */
  matchups: PlayerMatchup[]
  /** Players with a game on the slate before search/filters (empty-state wording). */
  totalWithGames: number
  playerIdMap: Map<string, number>
  /** Who plays tonight per team, and the visitor's changes to it. */
  lineups: Lineups
}

type SortKey = 'pts' | 'min' | 'reb' | 'ast' | 'three_pm' | 'stl' | 'blk' | 'fg_pct' | 'ft_pct'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'pts', label: 'PTS' },
  { key: 'min', label: 'MIN' },
  { key: 'reb', label: 'REB' },
  { key: 'ast', label: 'AST' },
  { key: 'three_pm', label: '3PM' },
  { key: 'stl', label: 'STL' },
  { key: 'blk', label: 'BLK' },
  { key: 'fg_pct', label: 'FG%' },
  { key: 'ft_pct', label: 'FT%' },
]

/** Sort value from the model's line (not a stepper change, so cards don't jump while adjusting). */
function sortValue(m: PlayerMatchup, key: SortKey): number {
  const p = m.projection
  if (!p || p.status === 'red' || !p.stats) return -Infinity
  return key === 'min' ? p.default_minutes : (p.stats[key] as number)
}

/**
 * Projections on a phone: one card per player (status dot, injury tag,
 * matchup, minutes stepper, projected line), sort chips and "Reset to default
 * minutes". Projections.tsx keeps the slate, filters and data.
 */
export default function MobileProjections(p: MobileProjectionsProps) {
  const sheet = useSheetHistory('filters')
  const [sort, setSort] = useState<SortKey>('pts')
  const [resetKey, setResetKey] = useState(0)
  const lineupSheet = useSheetHistory('lineup')
  const [lineupFor, setLineupFor] = useState<{ team: string; player: string } | null>(null)
  const openLineup = lineupFor ? p.lineups.dialog(lineupFor.team, lineupFor.player) : undefined
  const openedFrom = lineupFor && p.lineups.rows.find((m) => m.player_name === lineupFor.player)?.projection

  const rows = useMemo(
    () => [...p.matchups].sort((a, b) => sortValue(b, sort) - sortValue(a, sort)),
    [p.matchups, sort],
  )

  const slateOptions = [
    {
      value: '',
      label:
        p.slateDate === '' && p.currentSlateDate
          ? `Upcoming (live) — ${p.currentSlateDate}`
          : p.slateDate === '' && p.currentSlateDate === null
            ? 'Upcoming (live) — no games scheduled'
            : 'Upcoming (live)',
    },
    ...p.upcomingDates.map((d) => ({ value: d, label: d })),
    ...p.pastDates.map((d) => ({ value: `past:${d}`, label: `${d} · past (debug)` })),
  ]
  // Past and upcoming lists can share a date; the prefix keeps the options apart.
  const slateValue = p.slateDate === '' || p.upcomingDates.includes(p.slateDate) ? p.slateDate : `past:${p.slateDate}`

  const teamName = (id: string) => (id === '0' ? 'Free Agents / Waivers' : p.fantasyTeams.find((t) => t.id === id)?.name ?? id)
  const active: ActiveFilter[] = [
    ...(p.nbaTeam ? [{ key: 'nba', label: p.nbaTeam, onRemove: () => p.setNbaTeam('') }] : []),
    ...(p.fantasyTeamId !== '' ? [{ key: 'ft', label: teamName(p.fantasyTeamId), onRemove: () => p.setFantasyTeamId('') }] : []),
  ]

  return (
    <div className="mr-root mr-page">
      <div>
        <h1 className="mr-h1">Projections</h1>
        <p className="mr-meta">
          {p.slateDate
            ? `Slate of ${p.slateDate} — predictions use current player state (what-if view).`
            : "Live model projections for tonight's games."}
        </p>
      </div>

      <div className="mr-frow">
        <span className="mr-meta">Slate</span>
        <SelectSheet
          id="slate"
          label="Slate"
          options={slateOptions}
          value={slateValue}
          onChange={(v) => p.setSlateDate(v.startsWith('past:') ? v.slice(5) : v)}
        />
      </div>
      <label className="inline-flex min-h-8 items-center gap-2 text-sm/normal text-mr-text-2">
        <Checkbox className="size-4.5 accent-(--mr-primary-2)" checked={p.integerMode} onChange={(e) => p.setIntegerMode(e.target.checked)} />
        Integer projections
      </label>

      <FilterSearchRow
        search={p.search}
        onSearchChange={p.setSearch}
        placeholder="Search player..."
        activeCount={active.length}
        onOpenFilters={sheet.show}
        filtersOpen={sheet.open}
      />
      <ActiveFilterChips active={active} idle={['All NBA Teams', 'All Fantasy Teams']} onOpen={sheet.show} />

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
              <li key={c.key} className="flex items-center gap-2 border-t border-mr-line py-1.5">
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
        <PhoneButton size="sm" onClick={() => setResetKey((k) => k + 1)}>↺ Reset to default minutes</PhoneButton>
      </div>

      <div className="mr-frow flex-nowrap!">
        <span className="mr-meta">Sort</span>
        <ChipRow label="Sort by">
          {SORTS.map((s) => (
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
              onOpenLineup={(team, player) => { setLineupFor({ team, player }); lineupSheet.show() }}
            />
          ))}
        </div>
      )}

      <BottomSheet
        open={lineupSheet.open && !!openLineup}
        onClose={lineupSheet.hide}
        title={`Who plays · ${openLineup?.team ?? ''}`}
        action={openLineup?.edited
          ? <PhoneButton size="sm" onClick={() => lineupFor && p.lineups.reset(openLineup.team, lineupFor.player)}>↺ {p.lineups.scope === 'player' ? 'Reset' : 'Injury report'}</PhoneButton>
          : undefined}
      >
        {openLineup && <LineupList lineup={openLineup} playerIds={p.playerIdMap} player={lineupFor && openedFrom ? { name: lineupFor.player, minutes: openedFrom.default_minutes } : undefined} scope={p.lineups.scope} onScope={p.lineups.setScope} onSetPlays={(name, plays) => lineupFor && p.lineups.setPlays(openLineup.team, lineupFor.player, name, plays)} />}
      </BottomSheet>

      <FiltersSheet
        open={sheet.open}
        onClose={sheet.hide}
        onReset={() => {
          p.setNbaTeam('')
          p.setFantasyTeamId('')
        }}
      >
        <FilterGroup label="NBA team">
          <ChipRow label="NBA team" wrap>
            <Chip selected={p.nbaTeam === ''} onClick={() => p.setNbaTeam('')}>All NBA Teams</Chip>
            {p.nbaTeamOptions.map((t) => (
              <Chip key={t} selected={p.nbaTeam === t} onClick={() => p.setNbaTeam(t)}>{t}</Chip>
            ))}
          </ChipRow>
        </FilterGroup>
        <FilterGroup label="Fantasy team">
          <ChipRow label="Fantasy team" wrap>
            <Chip selected={p.fantasyTeamId === ''} onClick={() => p.setFantasyTeamId('')}>All Fantasy Teams</Chip>
            <Chip selected={p.fantasyTeamId === '0'} onClick={() => p.setFantasyTeamId('0')}>Free Agents / Waivers</Chip>
            {p.fantasyTeams.map((t) => (
              <Chip key={t.id} selected={p.fantasyTeamId === t.id} onClick={() => p.setFantasyTeamId(t.id)}>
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

const DOT = { green: 'bg-success-solid', amber: 'bg-warning-solid', red: 'bg-danger-solid' }
const LABEL = 'text-2xs font-bold tracking-[0.02em] text-mr-muted'
const NUMBER = 'flex items-baseline gap-1 font-mr-num text-[17px] font-bold text-mr-text tabular-nums'

/** One team's significant players: injury status, and a ✓/✕ for whether the
 *  projections take him as playing. Only the ✓/✕ is the visitor's to change. */
function LineupList({ lineup, player, playerIds, scope, onScope, onSetPlays }: {
  lineup: TeamLineup
  /** Each player's id by name, for his photo. */
  playerIds: Map<string, number>
  /** A change moves every card of the team, or only this player's. */
  scope: LineupScope
  onScope: (scope: LineupScope) => void
  /** The player whose card opened this, with the default minutes his slider has now. */
  player?: { name: string; minutes: number }
  onSetPlays: (name: string, plays: boolean) => void
}) {
  return (
    <>
      <p className="mr-meta">
        Out, Doubtful and Suspended count as not playing. Change who plays to see the minutes move.
      </p>
      {player && (
        <Segmented size="sm" label="Apply injury override to" value={scope} onChange={onScope}
          options={[{ value: 'team', label: `All of ${lineup.team}` }, { value: 'player', label: `Only ${player.name}` }]} />
      )}
      {player && (
        <p className="mr-meta flex items-center gap-2" aria-live="polite">
          <PlayerHeadshot playerId={playerIds.get(player.name)} size={32} loading="eager" />
          <span>{player.name}: default now <span className="font-bold tabular-nums text-mr-text">{player.minutes.toFixed(1)} min</span></span>
        </p>
      )}
      <ul className="flex flex-col">
        {lineup.players.map((pl) => (
          <li key={pl.name} className="flex min-h-11 items-center gap-2 border-t border-mr-line py-1.5 [&>.mr-pill]:shrink-0">
            <PlayerHeadshot playerId={playerIds.get(pl.name)} size={28} loading="eager" className={pl.plays ? '' : 'opacity-50 grayscale'} />
            <span className="min-w-0 flex-1 truncate text-sm/normal font-semibold text-mr-text">{pl.name}</span>
            {pl.status && <StatusPill status={pl.status} source={pl.source ?? undefined}>{pl.status}</StatusPill>}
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
      <p className="mr-meta" aria-live="polite">{lineup.pending ? 'Updating…' : lineup.edited ? 'Your what-if, not the injury report.' : 'As on the injury report.'}</p>
    </>
  )
}

function ProjectionCard({ matchup, integerMode, resetKey, playerId, lineup, edited, onOpenLineup }: {
  matchup: PlayerMatchup
  integerMode: boolean
  resetKey: number
  playerId: number | undefined
  lineup: TeamLineup | undefined
  /** His numbers follow the visitor's what-if, not the injury report. */
  edited: boolean
  onOpenLineup: (team: string, player: string) => void
}) {
  const { proj, minutes, stats, setMinutes, resetToDefault, defaultMinutes } = useAdjustableProjection(matchup, resetKey)
  const noData = !proj || proj.status === 'red' || !stats
  const status = noData ? 'red' : proj.status
  const mu = `${matchup.pro_team} ${matchup.is_home ? 'vs' : '@'} ${matchup.opponent}`
  const def = Math.round(defaultMinutes)
  const out = outTeammates(matchup)
  const injury = slateStatus(matchup)

  const head = (
    <div className="flex min-w-0 items-center gap-1.5 [&>.mr-pill]:shrink-0 [&>.mr-pill]:text-3xs/[1.4]!">
      <span className={`size-[9px] shrink-0 rounded-full ${DOT[status]}`} role="img" aria-label={`Projection status: ${status}`} title={proj?.reason || undefined} />
      <PlayerHeadshot playerId={playerId} size={26} />
      <PlayerNameLink name={matchup.player_name} playerId={playerId} className="min-w-0 truncate font-mr-num text-base/normal font-bold text-mr-primary no-underline" />
      {injury && <StatusPill status={injury} source={matchup.injury_source ?? undefined} title={injuryBadgeTitle(badgeFromStatus(matchup.player_name, injury, matchup.injury_source, matchup)!)}>{injury}</StatusPill>}
      <span className="mr-meta ml-auto shrink-0 whitespace-nowrap">{mu}</span>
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
        {lineup && (
          <PhoneButton size="sm" className="ml-auto" onClick={() => onOpenLineup(matchup.pro_team, matchup.player_name)}
            aria-label={`Who plays for ${matchup.pro_team}${out.length ? `. Minutes adjusted: ${out.join(', ')} out` : ''}`}>
            {(edited || out.length > 0) && <span aria-hidden="true" className={`mr-1 inline-block size-2 rounded-full ${edited ? 'bg-mr-primary' : 'bg-warning-solid'}`} />}
            {edited ? 'Lineup · edited' : out.length > 0 ? `${out.length} out` : 'Lineup'}
          </PhoneButton>
        )}
        {proj.status !== 'green' && proj.reason && <span className="mr-meta">{proj.reason}</span>}
      </div>
      <dl className="grid grid-cols-4 gap-x-1.5 gap-y-2">
        {LINE.map((s) => (
          <div key={s.key}>
            <dt className={LABEL}>{s.label}</dt>
            <dd className={NUMBER}>{val(s.key)}</dd>
          </div>
        ))}
        <div>
          <dt className={LABEL}>FG%</dt>
          <dd className={NUMBER}>
            {fg.pct}
            {fg.ok && <small className="font-mr text-2xs font-medium text-mr-muted">{fg.m}/{fg.a}</small>}
          </dd>
        </div>
        <div>
          <dt className={LABEL}>FT%</dt>
          <dd className={NUMBER}>
            {ft.pct}
            {ft.ok && <small className="font-mr text-2xs font-medium text-mr-muted">{ft.m}/{ft.a}</small>}
          </dd>
        </div>
      </dl>
    </section>
  )
}
