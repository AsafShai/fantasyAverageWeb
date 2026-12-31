import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { usePersistedState } from '../../hooks/usePersistedState'
import { useMyTeam } from '../../context/MyTeamContext'
import {
  useGetAllPlayersQuery, useGetInjuryBadgesQuery, useGetTeamsListQuery, useGetWithWithoutTeamQuery, useGetWithWithoutTeamsQuery,
} from '../../store/api/fantasyApi'
import { tradeLinkForPlayer } from '../../mobile/player/tradePreset'
import { orderCategories } from '../../utils/statOrder'
import { getErrorMessage } from '../../utils/errorMessage'
import { buildInjuryBadgeMap, injuryBadgeFor } from '../../utils/injuryBadges'
import { normalizePlayerName } from '../../utils/playerName'
import { formatShort } from '../../utils/dateRange'
import { matchesPositionFilter, seasonReferencePool } from '../../utils/playerRankings'
import { POSITIONS } from '../../utils/playerList'
import { gameZ } from '../../components/boxScores/slateValues'
import type { ZScoreSource } from '../../components/boxScores/ZScoreBreakdown'
import type { CustomDateRange, Player, TimePeriod } from '../../types/api'
import type { InjuryBadgeInfo } from '../../types/injury'
import type { WithWithoutGame, WithWithoutPlayer, WithWithoutTeam } from '../../types/withWithout'
import {
  MAX_PICKS, SMALL_SAMPLE, buildZContext, entryStats, gameLogCell, joinNames, missedGames, nbaAbbr, periodDates, seasonWithin,
  splitGames, teammatePositions, teammateRows,
  type GameKind, type MatchMode, type TeammateRow,
} from '../../utils/withWithout'

/** What the category cells show. */
export type CellMode = 'delta' | 'with' | 'without'
/** Cards sort from the toolbar; the table sorts from its column headers. */
export type ResultLayout = 'cards' | 'table'
/** 'zw' / 'zwo' / 'zd' (Z with, without, change) or a column (MIN / a category). */
export type SortKey = string
export type LogFilter = 'all' | 'with' | 'without'

export const Z_SORTS: { key: SortKey; label: string; tip: string }[] = [
  { key: 'zw', label: 'Z with', tip: 'Fantasy value in games with them' },
  { key: 'zwo', label: 'Z without', tip: 'Fantasy value in games without them' },
  { key: 'zd', label: 'Z change', tip: 'Z without minus Z with' },
]

export interface TeamOption extends WithWithoutTeam {
  /** Players from your fantasy roster on this NBA team. */
  mine: number
}

export interface PickOption {
  name: string
  player: WithWithoutPlayer | null
  missed: number | null
  badge: InjuryBadgeInfo | null
}

export interface GameSplit {
  kinds: GameKind[]
  counts: { with: number; without: number; unused: number }
  /** "Haliburton & Siakam" — who the comparison is without. */
  names: string
}

export interface LogGame {
  game: WithWithoutGame
  kind: GameKind
  /** He was on the team but didn't play. */
  dnp: boolean
  cells: string[]
  /** This game's numbers and its Z, as the box score gives them; null when he didn't play. */
  stats: Record<string, number> | null
  z: number | null
}

export interface GameLog {
  tabs: { key: LogFilter; label: string; count: number }[]
  games: LogGame[]
}

const PERIOD_LABELS: Partial<Record<TimePeriod, string>> = { last_7: 'Last 7 days', last_15: 'Last 15 days', last_30: 'Last 30 days' }
const ZERO_STATS = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, ftm: 0, fta: 0, fg_percentage: 0, ft_percentage: 0, three_pm: 0, minutes: 0, gp: 0 }
const PICK_STATUS_ORDER = ['Out', 'Doubtful', 'Questionable', 'Probable']
const ESPN_POSITIONS = new Set<string>(POSITIONS)

function pickStatusPriority(status?: string) {
  const index = PICK_STATUS_ORDER.indexOf(status ?? '')
  return index < 0 ? PICK_STATUS_ORDER.length : index
}

/** The page's state and comparison data, shared by cards and the table. */
export function useWithWithout() {
  const navigate = useNavigate()
  const { myTeamId } = useMyTeam()
  const teamsQuery = useGetWithWithoutTeamsQuery()
  const [savedTeam, setSavedTeam] = usePersistedState<number | null>('withWithout.team', null)
  /** Picked a team on this visit (until then the page may open on its own choice). */
  const [userTeam, setUserTeam] = useState(false)
  /** Who sat, as you set it; null = not touched yet. */
  const [userPicks, setUserPicks] = useState<number[] | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [mode, setMode] = useState<MatchMode>('all')
  const [period, setPeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  const [faOnly, setFaOnlyState] = useState(false)
  const [mineOnly, setMineOnlyState] = useState(false)
  /** Empty = every position. Only the Teammate impact rows use this. */
  const [positions, setPositions] = useState<string[]>([])
  /** Hide small samples: as you set it; null = not touched yet. */
  const [userMinGames, setMinGames] = useState<boolean | null>(null)
  const [cellMode, setCellMode] = useState<CellMode>('delta')
  const [layout, setLayout] = useState<ResultLayout>('cards')
  const [sort, setSort] = useState<SortKey>('zd')
  const [showGames, setShowGames] = useState(false)
  const [openIds, setOpenIds] = useState<number[]>([])
  const [logIds, setLogIds] = useState<number[]>([])
  const [logFilters, setLogFilters] = useState<Record<number, LogFilter>>({})

  // Z is scored against the Player Rankings pool at its defaults (same request
  // as that page, so the cache is shared). The same list says which NBA teams
  // your fantasy players are on.
  const playersQuery = useGetAllPlayersQuery({ limit: 1200, time_period: 'season' })
  const fantasyTeamsQuery = useGetTeamsListQuery()
  const leaguePlayers = playersQuery.data?.players
  const fantasyTeams = fantasyTeamsQuery.data
  const sourceTeams = teamsQuery.data?.teams

  const nbaTeams: TeamOption[] = useMemo(() => {
    const mine = new Map<string, number>()
    for (const p of leaguePlayers ?? []) {
      if (myTeamId != null && p.team_id === myTeamId && p.pro_team) {
        const abbr = nbaAbbr(p.pro_team)
        mine.set(abbr, (mine.get(abbr) ?? 0) + 1)
      }
    }
    return (sourceTeams ?? [])
      .map(t => ({ ...t, mine: mine.get(t.abbr) ?? 0 }))
      .sort((a, b) => Number(b.mine > 0) - Number(a.mine > 0) || Number(b.has_out_today) - Number(a.has_out_today) || a.name.localeCompare(b.name))
  }, [sourceTeams, leaguePlayers, myTeamId])

  // Opening the page: a team with one of your players and someone out today;
  // else the team you used last; else none. Nobody is picked for you.
  const autoReady = (playersQuery.isSuccess || playersQuery.isError) && (fantasyTeamsQuery.isSuccess || fantasyTeamsQuery.isError)
  const autoTeam = useMemo(
    () => [...nbaTeams].filter(t => t.mine > 0 && t.has_out_today).sort((a, b) => b.mine - a.mine)[0] ?? null,
    [nbaTeams],
  )
  const savedValid = savedTeam != null && nbaTeams.some(t => t.team_id === savedTeam) ? savedTeam : null
  const teamId = userTeam ? savedValid : !autoReady ? null : autoTeam?.team_id ?? savedValid
  const team = nbaTeams.find(t => t.team_id === teamId) ?? null

  const seasonQuery = useGetWithWithoutTeamQuery(teamId ?? 0, { skip: teamId == null })
  const fullSeason = seasonQuery.data?.team_id === teamId ? seasonQuery.data : undefined
  const lastNight = playersQuery.data?.actual_end ?? fullSeason?.games.at(-1)?.date ?? null
  const dates = useMemo(() => periodDates(period, customRange, lastNight), [period, customRange, lastNight])
  /** The team's season, cut to the chosen period. */
  const season = useMemo(() => fullSeason && seasonWithin(fullSeason, dates), [fullSeason, dates])
  const { data: injuryReport } = useGetInjuryBadgesQuery({ includeAvailable: true }, {
    skip: teamId == null,
    pollingInterval: 5 * 60 * 1000,
  })

  const injuryByName = useMemo(() => {
    if (!team) return buildInjuryBadgeMap(undefined)
    if (injuryReport) {
      return buildInjuryBadgeMap(injuryReport.badges
        .filter(badge => (badge.team_name ?? badge.team).toLowerCase() === team.name.toLowerCase() ||
          nbaAbbr(badge.team) === nbaAbbr(team.abbr))
        .map(badge => ({ ...badge, injury: '' })))
    }
    // Keep the season payload's Out labels if the report feed hasn't loaded.
    return buildInjuryBadgeMap(season?.players.flatMap(player => player.out_today ? [{
      player: player.name, team: team.name, status: player.out_today.status,
      source: 'report' as const, injury: '',
    }] : []))
  }, [injuryReport, season, team])

  const weights = useFollowedWeights()
  const zContext = useMemo(() => {
    if (!leaguePlayers || !fullSeason) return null
    return buildZContext(leaguePlayers, fullSeason.categories, fullSeason.reverse_categories, weights)
  }, [leaguePlayers, fullSeason, weights])
  // A single game is scored like the box score and the player page's game log do it.
  const zSource = useMemo<ZScoreSource | undefined>(() => {
    if (!leaguePlayers || !fullSeason) return undefined
    const { categories, reverse_categories: reverseCategories } = fullSeason
    const pool = seasonReferencePool(leaguePlayers, categories, new Set(reverseCategories))
    return pool.length > 0 ? { pool, categories, reverseCategories, weights } : undefined
  }, [leaguePlayers, fullSeason, weights])

  const pickedIds = useMemo(() => userPicks ?? [], [userPicks])
  // Says why the page opened on this team; gone once you pick a team or a player.
  const autoNote = !userTeam && userPicks === null && autoTeam && season && season.team_id === autoTeam.team_id
    ? `Opened on ${season.name}: you have players here and someone is out today.`
    : null

  const columns = useMemo(() => {
    if (!fullSeason) return []
    const usage = fullSeason.line_fields.includes('USG%') ? ['USG%'] : []
    return ['MIN', ...usage, ...orderCategories(fullSeason.categories)]
  }, [fullSeason])
  const reverse = useMemo(() => new Set(fullSeason?.reverse_categories ?? []), [fullSeason])

  const picked = useMemo(
    () => (season ? pickedIds.map(id => season.players.find(p => p.player_id === id)).filter((p): p is WithWithoutPlayer => !!p) : []),
    [season, pickedIds],
  )
  const effectiveMode: MatchMode = picked.length > 1 ? mode : 'all'

  const canPickMore = picked.length < MAX_PICKS

  /** Show current outs even without game history; everyone else needs a missed game. */
  const pickOptions: PickOption[] = useMemo(() => {
    if (!season) return []
    const options: PickOption[] = []
    const seasonNames = new Set<string>()
    for (const player of season.players) {
      seasonNames.add(normalizePlayerName(player.name))
      if (pickedIds.includes(player.player_id)) continue
      const { missed, onTeam } = missedGames(player)
      const badge = injuryBadgeFor(injuryByName, player.name)
      if (badge?.status === 'Out' || (canPickMore && missed > 0)) {
        options.push({ name: player.name, player, missed: onTeam ? missed : null, badge })
      }
    }
    for (const [key, badge] of injuryByName) {
      if (badge.status === 'Out' && !seasonNames.has(key)) {
        options.push({ name: badge.player, player: null, missed: null, badge })
      }
    }
    return options.sort((a, b) => pickStatusPriority(a.badge?.status) - pickStatusPriority(b.badge?.status) ||
      (b.missed ?? -1) - (a.missed ?? -1) || a.name.localeCompare(b.name))
  }, [season, pickedIds, injuryByName, canPickMore])

  const split: GameSplit | null = useMemo(() => {
    if (!season || picked.length === 0) return null
    const kinds = splitGames(season, picked, effectiveMode)
    return {
      kinds,
      counts: {
        with: kinds.filter(k => k === 'with').length,
        without: kinds.filter(k => k === 'without').length,
        unused: kinds.filter(k => k === 'unused').length,
      },
      names: joinNames(picked.map(p => p.name), effectiveMode === 'all' ? '&' : 'or'),
    }
  }, [season, picked, effectiveMode])

  const allRows: TeammateRow[] = useMemo(() => {
    if (!season || !split) return []
    return teammateRows(season, pickedIds, split.kinds, columns, zContext)
  }, [season, split, pickedIds, columns, zContext])
  /** The same rows with every category counting the same, for the share image. */
  const evenRows = useMemo(() => {
    if (!weights || !leaguePlayers || !season || !split) return null
    const even = buildZContext(leaguePlayers, season.categories, season.reverse_categories)
    return new Map(teammateRows(season, pickedIds, split.kinds, columns, even).map(row => [row.player.player_id, row]))
  }, [weights, leaguePlayers, season, split, pickedIds, columns])

  // On from the start, but in a period too short for anyone to reach it, it would hide every row.
  const minGames = userMinGames ?? !(dates && split && split.counts.without < SMALL_SAMPLE)

  const playersById = useMemo(() => {
    const map = new Map<number, Player>()
    for (const p of leaguePlayers ?? []) if (p.player_id != null) map.set(p.player_id, p)
    return map
  }, [leaguePlayers])

  const { rows, hiddenSmall } = useMemo(() => {
    let out = allRows
    if (positions.length) {
      out = out.filter(r => matchesPositionFilter(
        teammatePositions(r.player, playersById.get(r.player.player_id)?.positions),
        null,
        positions,
      ))
    }
    if (faOnly) out = out.filter(r => r.player.owner === null)
    if (mineOnly) out = out.filter(r => myTeamId != null && r.player.owner?.team_id === myTeamId)
    const small = out.filter(r => r.small).length
    if (minGames) out = out.filter(r => !r.small)
    const sorted = [...out]
    if (sort === 'name') sorted.sort((a, b) => a.player.name.localeCompare(b.player.name))
    else if (sort === 'gpw' || sort === 'gpwo') {
      const games = (r: TeammateRow) => sort === 'gpw' ? r.withGroup.games : r.withoutGroup.games
      sorted.sort((a, b) => games(b) - games(a))
    } else {
      const key = (r: TeammateRow): number => {
        const z = sort === 'zw' ? r.zWith : sort === 'zwo' ? r.zWithout : sort === 'zd' ? r.zDelta : undefined
        if (z !== undefined) return z ?? -Infinity
        const v = cellMode === 'with' ? r.withVals[sort] : cellMode === 'without' ? r.withoutVals[sort] : r.deltas[sort]
        if (v === undefined || Number.isNaN(v)) return -Infinity
        return reverse.has(sort) ? -v : v
      }
      sorted.sort((a, b) => key(b) - key(a))
    }
    return { rows: sorted, hiddenSmall: minGames ? small : 0 }
  }, [allRows, positions, playersById, faOnly, mineOnly, minGames, sort, cellMode, reverse, myTeamId])

  const toggleIn = (list: number[], id: number) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

  const resetRows = () => { setOpenIds([]); setLogIds([]) }

  const addPick = (id: number) => {
    setUserPicks(pickedIds.includes(id) || pickedIds.length >= MAX_PICKS ? pickedIds : [...pickedIds, id])
    setPickerOpen(false)
    resetRows()
  }
  const removePick = (id: number) => {
    setUserPicks(pickedIds.filter(x => x !== id))
    resetRows()
  }

  const pickTeam = (id: number | null) => {
    setUserTeam(true)
    setSavedTeam(id)
    setUserPicks([])
    setPickerOpen(false)
    resetRows()
  }

  /** The row's game-by-game log: every game he was on the team for. */
  const gameLog = (row: TeammateRow): GameLog => {
    const filter = logFilters[row.player.player_id] ?? 'all'
    const games: LogGame[] = []
    if (season && split) {
      row.player.lines.forEach((e, i) => {
        if (e === null) return
        const line = Array.isArray(e) ? e : null
        const stats = line && entryStats(line, season.line_fields, season.categories)
        games.push({
          game: season.games[i],
          kind: split.kinds[i],
          dnp: line === null,
          cells: columns.map(c => (line ? gameLogCell(line, season.line_fields, c) : '—')),
          stats,
          z: stats && gameZ(stats, leaguePlayers ?? [], season.categories, season.reverse_categories, weights),
        })
      })
    }
    const countOf = (k: LogFilter) => games.filter(g => k === 'all' || (!g.dnp && g.kind === k)).length
    return {
      tabs: (['all', 'without', 'with'] as LogFilter[]).map(key => ({
        key, count: countOf(key), label: key === 'all' ? 'All games' : key === 'with' ? 'With' : 'Without',
      })),
      games: games.filter(g => filter === 'all' || (!g.dnp && g.kind === filter)),
    }
  }

  /** Trade Analyzer with him filled in, opened the way the player page does. */
  const openTrade = (player: WithWithoutPlayer) => {
    const known = playersById.get(player.player_id)
    const asPlayer: Player = known ?? {
      player_name: player.name,
      player_id: player.player_id,
      pro_team: season?.abbr ?? '',
      positions: [],
      team_id: player.owner?.team_id ?? 0,
      status: player.owner ? 'ONTEAM' : 'FREEAGENT',
      fantasy_team_name: player.owner?.name ?? null,
      stats: ZERO_STATS,
    }
    const link = tradeLinkForPlayer(asPlayer, fantasyTeams ?? [], myTeamId)
    navigate(link.path, { state: link.state })
  }

  const error = teamsQuery.error
    ? getErrorMessage(teamsQuery.error, 'Could not load NBA teams.')
    : seasonQuery.error ? getErrorMessage(seasonQuery.error, 'Could not load this team’s games.') : null

  return {
    teamsLoading: teamsQuery.isLoading || (!userTeam && !autoReady),
    loading: teamId != null && seasonQuery.isFetching && !season,
    error,
    myTeamId,
    nbaTeams,
    team,
    teamId,
    weights,
    evenRow: (row: TeammateRow) => evenRows?.get(row.player.player_id) ?? row,
    pickTeam,
    autoNote,
    season,
    period,
    setPeriod,
    customRange,
    setCustomRange,
    /** The days compared; null for the whole season. */
    dates,
    periodLabel: period === 'custom' && customRange
      ? `${formatShort(customRange.start)} – ${formatShort(customRange.end)}` : PERIOD_LABELS[period],
    /** The team has games this season, whatever the period. */
    teamHasGames: !!fullSeason?.games.length,
    columns,
    reverse,
    picked,
    pickOptions,
    positionLabel: (id?: number) => id == null ? '' :
      playersById.get(id)?.positions.filter(position => ESPN_POSITIONS.has(position)).join('/') ?? '',
    injuryByName,
    canPickMore,
    canAdd: canPickMore && pickOptions.some(option => (option.missed ?? 0) > 0),
    pickerOpen,
    setPickerOpen,
    addPick,
    removePick,
    mode: effectiveMode,
    setMode,
    split,
    showGames,
    setShowGames,
    rows,
    hiddenSmall,
    smallSample: SMALL_SAMPLE,
    zReady: zContext !== null,
    zSource,
    faOnly,
    setFaOnly: (on: boolean) => { setFaOnlyState(on); if (on) setMineOnlyState(false) },
    mineOnly,
    setMineOnly: (on: boolean) => { setMineOnlyState(on); if (on) setFaOnlyState(false) },
    positions,
    setPositions,
    minGames,
    setMinGames,
    cellMode,
    setCellMode,
    layout,
    setLayout,
    sort,
    setSort,
    isOpen: (id: number) => openIds.includes(id),
    toggleRow: (id: number) => setOpenIds(prev => toggleIn(prev, id)),
    isLogOpen: (id: number) => logIds.includes(id),
    toggleLog: (id: number) => setLogIds(prev => toggleIn(prev, id)),
    logFilter: (id: number): LogFilter => logFilters[id] ?? 'all',
    setLogFilter: (id: number, f: LogFilter) => setLogFilters(prev => ({ ...prev, [id]: f })),
    gameLog,
    openTrade,
  }
}

export type WithWithoutState = ReturnType<typeof useWithWithout>
