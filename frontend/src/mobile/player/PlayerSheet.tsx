import { useFollowedWeights } from '../../hooks/useCategoryWeights'
import { waiverClear } from '../../utils/waiverClear'
import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { useMyTeam } from '../../context/MyTeamContext'
import { timePeriodLabel } from '../../hooks/usePlayerProfileData'
import { useGetAllPlayersQuery, useGetNbaPlayerQuery, useGetTeamPlayersQuery } from '../../store/api/fantasyApi'
import type { CustomDateRange, Player, TimePeriod } from '../../types/api'
import { DEFAULT_CATEGORIES, getPlayerRankSummary, getRawValue, type PlayerRankSummary } from '../../utils/playerRankings'
import { orderCategories } from '../../utils/statOrder'
import { playerUsgPct } from '../../utils/teamRosterStatMeta'
import { BottomSheet, PeriodChips, StatusPill } from '../../ui'
import { usePlayerSheet } from './usePlayerSheet'
import { tradeLinkForPlayer } from './tradePreset'
import { NextGameLink } from '../../components/NextGameLink'
import { PlayerHeadshot } from '../../components/PlayerHeadshot'
import { usePlayerInjuryBadge } from '../../hooks/useInjuryBadges'
import { injuryBadgeTitle } from '../../utils/injuryBadges'
import { WeightedMark } from '../../components/WeightedMark'

/*
 * Player sheet (step 3): a quick look at a player from any player name on a
 * phone, over the page it was opened on. Only data the site already shows:
 * per-game stats from the Players list for the shared period chips (Season,
 * Last 7 / 15 / 30 days, Custom range),
 * the fantasy owner and lineup slot, and the player's overall rank and
 * z-score for the selected period (ranked the same way as the full profile).
 * No projection here (kept on the full profile). Full profile and Trade
 * Analyzer lead to the full pages.
 */

const f1 = (v: number) => v.toFixed(1)
const perGame = (total: number, games: number) => games > 0 ? f1(total / games) : '—'
/** .485 style, as in the design. */
const f3 = (v: number) => v.toFixed(3).replace(/^0/, '')
const SHEET_CATEGORIES = ['PTS', 'REB', 'AST', 'STL', 'BLK', '3PM', 'FG%', 'FT%']
const Z_CAP = 2.5 // Same centered scale as the full profile's category bars.

function slotLabel(slot: string | null | undefined): string | null {
  if (!slot) return null
  return slot === 'BE' ? 'Bench' : slot
}



/** Same green / red band as the profile's Fantasy Value card. */
function zTone(z: number): string {
  if (z >= 0.25) return 'mr-ps-up'
  if (z <= -0.25) return 'mr-ps-down'
  return ''
}

const HEADINGS: Partial<Record<TimePeriod, string>> = {
  season: 'SEASON',
  last_7: 'LAST 7 DAYS',
  last_15: 'LAST 15 DAYS',
  last_30: 'LAST 30 DAYS',
}

interface SheetStat {
  label: string
  value: string
  shots?: string
  z?: number
}

function statTiles(p: Player, zScores?: Record<string, number>): SheetStat[] {
  const s = p.stats
  const gp = s.gp
  return SHEET_CATEGORIES.map(label => {
    const z = zScores?.[label]
    const raw = getRawValue(p, label, 'totals')
    if (label === 'FG%' || label === 'FT%') {
      const [made, attempts] = label === 'FG%' ? [s.fgm, s.fga] : [s.ftm, s.fta]
      return {
        label,
        value: gp > 0 && attempts > 0 ? f3(raw) : '—',
        shots: gp > 0 ? `${perGame(made, gp)}/${perGame(attempts, gp)}` : undefined,
        z,
      }
    }
    return { label, value: perGame(raw, gp), z }
  })
}

function PlayerSummary({ player, rank, busy }: { player: Player; rank: PlayerRankSummary | null; busy: boolean }) {
  const { minutes, gp } = player.stats
  const usage = gp > 0 ? playerUsgPct(player) : null
  return (
    <dl className="mr-ps-value" aria-label="Fantasy value" data-testid="sheet-rank" aria-busy={busy || undefined}>
      <div className="mr-ps-summary-stat">
        <dt className="mr-tile-k">Rank</dt>
        <dd className="mr-tile-v">
          {rank?.rank != null ? (
            `#${rank.rank}`
          ) : rank ? (
            <span className="mr-ps-rank-out">Outside top {rank.poolSize}</span>
          ) : '—'}
        </dd>
      </div>
      <div className="mr-ps-summary-stat">
        <dt className="mr-tile-k">Z<span className="sr-only">-score</span></dt>
        <dd className={`mr-tile-v ${rank ? zTone(rank.totalZ) : ''}`} data-testid="sheet-z">
          {rank ? `${rank.totalZ >= 0 ? '+' : ''}${rank.totalZ.toFixed(2)}` : '—'}
        </dd>
      </div>
      <div className="mr-ps-summary-stat">
        <dt className="mr-tile-k">MPG</dt>
        <dd className="mr-tile-v">{perGame(minutes, gp)}</dd>
      </div>
      <div className="mr-ps-summary-stat">
        <dt className="mr-tile-k">USG%</dt>
        <dd className="mr-tile-v">{usage === null ? '—' : `${f1(usage)}%`}</dd>
      </div>
    </dl>
  )
}

function StatTile({ label, value, shots, z }: SheetStat) {
  const score = z != null && Number.isFinite(z) ? z : null
  const direction = score === null || score === 0 ? undefined : score > 0 ? 'up' : 'down'
  const magnitude = score === null ? 0 : Math.min(Math.abs(score) / Z_CAP, 1)
  const style = direction
    ? { '--mr-ps-z-reach': `${50 * magnitude}%`, '--mr-ps-z-heat': `${26 * magnitude}%` } as CSSProperties
    : undefined
  return (
    <div className="mr-ps-tile" role="listitem" data-z-direction={direction} style={style}>
      <span className="mr-tile-k">{label}</span>
      <span className="mr-tile-v">{value}</span>
      {shots && (
        <span className="mr-ps-shots" title="Made / attempted per game">
          <span className="sr-only">Made / attempted per game: </span>{shots}
        </span>
      )}
      {score !== null && (
        <div className="mr-ps-stat-foot">
          <span className="mr-ps-stat-z">
            <span aria-hidden="true">Z </span><span className="sr-only">Z-score </span>
            {score >= 0 ? '+' : ''}{score.toFixed(2)}
          </span>
          <span className="mr-ps-z-track" aria-hidden="true">
            {direction && <span className="mr-ps-z-fill" />}
          </span>
        </div>
      )}
    </div>
  )
}

export default function PlayerSheet() {
  const sheet = usePlayerSheet()
  const { playerId } = sheet
  if (!playerId) return null
  // Keyed so nothing carries over between players.
  return <PlayerSheetBody key={playerId} playerId={playerId} sheet={sheet} />
}

function PlayerSheetBody({ playerId, sheet }: { playerId: string; sheet: ReturnType<typeof usePlayerSheet> }) {
  // Same request the Players page and the profile make, so usually cached.
  const { data: all, isLoading: listLoading } = useGetAllPlayersQuery({ page: 1, limit: 1200 })
  const player = all?.players.find((p) => p.player_id != null && String(p.player_id) === playerId) ?? null
  const onTeam = player?.status === 'ONTEAM' && player.team_id > 0
  // Lineup slot only comes with a team's roster.
  const { data: roster } = useGetTeamPlayersQuery(player?.team_id ?? 0, { skip: !onTeam })
  const slot = slotLabel(roster?.players.find((p) => p.player_id === player?.player_id)?.lineup_slot)
  // Not in the league's player list (e.g. no games yet): name and team from the bio.
  const { data: bio } = useGetNbaPlayerQuery(playerId, { skip: listLoading || !!player })
  const { teams, myTeamId } = useMyTeam()
  const [period, setPeriod] = useState<TimePeriod>('season')
  const [customRange, setCustomRange] = useState<CustomDateRange | null>(null)
  const isCustom = period === 'custom' && !!customRange
  // The same per-period list Players / Player Rankings use; Season is the query above.
  const { currentData: periodList, isFetching: periodFetching } = useGetAllPlayersQuery(
    { page: 1, limit: 1200, time_period: period, ...(isCustom ? { start: customRange.start, end: customRange.end } : {}) },
    { skip: period === 'season' || (period === 'custom' && !customRange) },
  )
  const periodPlayer =
    period === 'season'
      ? player
      : periodList?.players.find((p) => p.player_id != null && String(p.player_id) === playerId && p.has_data !== false) ?? null
  // Rank for the selected period, computed exactly like the full profile's
  // Fantasy Value card (per game, the site's category weights, league categories).
  const rankList = period === 'season' ? all : periodList
  const categories = rankList?.categories?.length ? rankList.categories : all?.categories?.length ? all.categories : DEFAULT_CATEGORIES
  const weights = useFollowedWeights()
  const rankSummary = useMemo(() => {
    if (!rankList) return null
    return getPlayerRankSummary(rankList.players, Number(playerId), orderCategories(categories), new Set(rankList.reverse_categories ?? all?.reverse_categories ?? []), weights)
  }, [rankList, categories, all?.reverse_categories, playerId, weights])
  const heading = isCustom
    ? timePeriodLabel('custom', customRange).toUpperCase()
    : HEADINGS[period] ?? 'SEASON'

  const name = player?.player_name ?? bio?.display_name ?? (listLoading ? 'Loading…' : 'Player')
  const injury = usePlayerInjuryBadge(player?.player_name ?? bio?.display_name)
  const sub = player
    ? [player.pro_team, player.positions.join('/'), slot, `${player.stats.gp} GP`].filter(Boolean).join(' · ')
    : bio
      ? `${bio.team_abbr} · ${bio.position} · No season stats yet`
      : listLoading
        ? ''
        : 'No season stats yet'

  const profileState = { from: sheet.behind }

  return (
    <BottomSheet open onClose={sheet.close} title={name} hideTitle className="mr-ps-sheet">
      <div className="mr-card-head mr-ps-head">
        <div className="mr-ps-id">
          <PlayerHeadshot playerId={playerId} size={52} />
          <div className="mr-ps-who">
            <h2 className="mr-h1">{name}</h2>
            {injury && <StatusPill status={injury.status} source={injury.source} title={injuryBadgeTitle(injury)} returnDate={injury.return_date} player={name} />}
            {sub && <span className="mr-meta">{sub}</span>}
          </div>
        </div>
        {player && <OwnerBadge player={player} onGo={(path) => sheet.leaveTo(path)} />}
      </div>
      <NextGameLink proTeam={player?.pro_team ?? bio?.team_abbr} row onGo={sheet.leaveTo} />

      {player && (
        <>
          {/* block wrapper: the chip row is a flex item that would grow in the sheet's column */}
          <div className="mr-ps-periods">
            <PeriodChips value={period} onChange={setPeriod} customRange={customRange} onCustomRangeChange={setCustomRange} />
          </div>
          <div className="flex items-center gap-2">
            <span className="mr-meta mr-ps-label">
              {heading} · PER GAME
              {periodPlayer && period !== 'season' ? ` · ${periodPlayer.stats.gp} GP` : ''}
            </span>
            <WeightedMark stripe={false} />
          </div>
          {periodPlayer ? (
            <>
              <PlayerSummary player={periodPlayer} rank={rankSummary} busy={periodFetching} />
              <div className="mr-ps-grid" role="list" aria-label="Per game" aria-busy={periodFetching || undefined}>
                {statTiles(periodPlayer, rankSummary?.zScores).map(tile => <StatTile key={tile.label} {...tile} />)}
              </div>
            </>
          ) : (
            <p className="mr-meta mr-ps-empty">{periodFetching || !periodList ? 'Loading…' : 'No games in this period.'}</p>
          )}
        </>
      )}

      <div className="mr-ps-actions">
        <button type="button" className="mr-btn mr-pri mr-grow" onClick={() => sheet.leaveTo(`/player/${playerId}`, profileState)}>
          Full profile
        </button>
        <button
          type="button"
          className="mr-btn mr-grow"
          onClick={() => {
            if (!player) return sheet.leaveTo('/trade')
            const link = tradeLinkForPlayer(player, teams, myTeamId)
            sheet.leaveTo(link.path, link.state)
          }}
        >
          Trade Analyzer
        </button>
      </div>
    </BottomSheet>
  )
}

function OwnerBadge({ player, onGo }: { player: Player; onGo: (path: string) => void }) {
  if (player.status === 'ONTEAM' && player.fantasy_team_name) {
    const to = `/team/${player.team_id}`
    return (
      <Link
        to={to}
        className="mr-ps-badge mr-ps-owner"
        onClick={(e) => {
          e.preventDefault()
          onGo(to)
        }}
      >
        {player.fantasy_team_name}
      </Link>
    )
  }
  const clear = player.status === 'WAIVERS' ? waiverClear(player.waiver_clears_at) : null
  if (clear)
    return (
      <span className={`mr-ps-badge ${clear.soon ? 'mr-ps-waiver-soon' : 'mr-ps-free'}`} title={clear.full}>
        Waivers · clears {clear.when}
      </span>
    )
  return <span className="mr-ps-badge mr-ps-free">{player.status === 'WAIVERS' ? 'Waivers' : 'Free Agent'}</span>
}
