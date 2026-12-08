import { useSectionOpen } from '../../hooks/useSectionOpen'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useGetAllPlayersQuery, useGetNbaPlayerGamesQuery } from '../../store/api/fantasyApi'
import type { PlayerGameLogGame } from '../../types/api'
import LoadingSpinner from '../../components/LoadingSpinner'
import ErrorMessage from '../../components/ErrorMessage'
import { getErrorMessage } from '../../utils/errorMessage'
import { ZValue, FantasyTeamTag } from '../../components/boxScores/BoxScorePanel'
import { GameLogZ, type ZScoreSource } from '../../components/boxScores/ZScoreBreakdown'
import {
  COUNT_COLS,
  GAME_LOG_SORT_DEFAULT,
  SHOT_COLS,
  averageZ,
  gameLineStats,
  logDate,
  mean,
  meanUsage,
  record,
  shotLine,
  shotPct,
  signed,
  sortGameLog,
  usageText,
  whole,
  zByGame,
  type GameLogSortKey,
} from '../../utils/playerGameLog'
import { Card, DataTable, type Column, type SortState } from '../ui'
import { seasonReferencePool } from '../../utils/playerRankings'

type Row = { kind: 'avg' } | { kind: 'game'; game: PlayerGameLogGame }

function Result({ game }: { game: PlayerGameLogGame }) {
  if (game.team_pts == null || game.opp_pts == null) return <span className="mr-pp-sub">—</span>
  const win = game.team_pts > game.opp_pts
  const loss = game.team_pts < game.opp_pts
  return (
    <span className={`mr-pp-sub ${win ? 'mr-pp-win' : loss ? 'mr-pp-loss' : ''}`}>
      <b>{win ? 'W' : loss ? 'L' : 'T'}</b> {game.team_pts}–{game.opp_pts}
    </span>
  )
}

/**
 * Game log on a phone: this season, an AVG row pinned on top, date pinned
 * while the columns scroll. Every column sorts; date starts newest first.
 * Opponent opens the box score.
 */
export default function GameLogCard({ playerId, playerName }: { playerId: string; playerName?: string }) {
  const [open, toggle] = useSectionOpen('game-log')
  const { data, error, isLoading } = useGetNbaPlayerGamesQuery(playerId, { skip: !playerId })
  const shown = useMemo(
    () => (data?.games ?? []).filter((game) => game.season === data?.current_season),
    [data],
  )
  // Every game's Z is measured against the season's pool, like the box score.
  const { data: season } = useGetAllPlayersQuery({ page: 1, limit: 1200 })
  const zs = useMemo(() => zByGame(data, season?.players), [data, season])
  const zSource = useMemo<ZScoreSource | undefined>(() => {
    const categories = data?.categories
    const players = season?.players
    if (!categories?.length || !players?.length) return undefined
    const reverseCategories = data?.reverse_categories ?? []
    const pool = seasonReferencePool(players, categories, new Set(reverseCategories))
    if (pool.length === 0) return undefined
    return { pool, categories, reverseCategories }
  }, [data, season])
  const name = playerName
    ?? season?.players?.find((player) => String(player.player_id) === playerId)?.player_name
    ?? 'Player'
  const avgZ = averageZ(shown, zs)
  const [sort, setSort] = useState<SortState>(GAME_LOG_SORT_DEFAULT)
  const ordered = useMemo(
    () => sortGameLog(shown, zs, { key: sort.key as GameLogSortKey, dir: sort.dir }),
    [shown, zs, sort],
  )
  const rows = useMemo<Row[]>(() => [{ kind: 'avg' }, ...ordered.map((game) => ({ kind: 'game' as const, game }))], [ordered])

  const columns = useMemo<Column<Row>[]>(() => {
    const count = (col: (typeof COUNT_COLS)[number]): Column<Row> => ({
      key: col.key,
      header: col.label,
      align: 'center',
      sortable: true,
      cell: (r) => {
        if (r.kind === 'avg') return <b>{mean(shown, col.key)}</b>
        const v = r.game[col.key]
        if (col.signed) return <span className={v > 0 ? 'mr-pp-win' : v < 0 ? 'mr-pp-loss' : ''}>{signed(v)}</span>
        return col.strong ? <b>{whole(v)}</b> : whole(v)
      },
    })
    const shot = (col: (typeof SHOT_COLS)[number]): Column<Row> => ({
      key: col.label,
      header: col.label,
      align: 'center',
      sortable: true,
      cell: (r) =>
        r.kind === 'avg' ? (
          <b>
            {shotPct(
              shown.reduce((sum, g) => sum + g[col.made], 0),
              shown.reduce((sum, g) => sum + g[col.att], 0),
            )}
          </b>
        ) : (
          <span title={shotPct(r.game[col.made], r.game[col.att])}>{shotLine(r.game[col.made], r.game[col.att])}</span>
        ),
    })
    return [
      {
        key: 'date',
        header: 'DATE',
        pinned: true,
        sortable: true,
        firstDir: 'desc',
        cell: (r) => {
          if (r.kind === 'avg') return <b>AVG</b>
          const d = logDate(r.game.game_date)
          return (
            <time dateTime={r.game.game_date} className="mr-pp-date">
              <span className="mr-pp-sub">{d.weekday}</span>
              {d.day}
            </time>
          )
        },
      },
      {
        key: 'opp',
        header: 'OPP',
        align: 'left',
        sortable: true,
        firstDir: 'asc',
        cell: (r) =>
          r.kind === 'avg' ? (
            <b title="Wins–losses">{record(shown)}</b>
          ) : (
            <Link
              to={`/box-scores?date=${r.game.game_date}&game=${r.game.game_id}`}
              state={{ from: `/player/${playerId}` }}
              className="mr-pp-opp"
              title="Box score"
            >
              <span>
                <span className="mr-pp-faint">{r.game.is_home ? 'vs' : '@'}</span> {r.game.opponent}
              </span>
              <Result game={r.game} />
            </Link>
          ),
      },
      {
        key: 'z',
        header: 'Z',
        align: 'center',
        sortable: true,
        headerLabel: 'This game versus the league average, equal weights. Open it for each category.',
        cell: (r) => {
          if (r.kind === 'avg') return avgZ == null ? '—' : <b><ZValue z={avgZ} /></b>
          return (
            <GameLogZ
              z={zs.get(r.game.game_id)}
              name={name}
              playerId={playerId}
              stats={gameLineStats(r.game)}
              source={zSource}
            />
          )
        },
      },
      ...COUNT_COLS.slice(0, 1).map(count),
      {
        key: 'usg',
        header: 'USG%',
        align: 'center',
        sortable: true,
        headerLabel: "Share of the team's possessions used while he was on the floor",
        cell: (r) => (r.kind === 'avg' ? <b>{meanUsage(shown)}</b> : usageText(r.game.usg)),
      },
      ...COUNT_COLS.slice(1, 6).map(count),
      ...SHOT_COLS.map(shot),
      ...COUNT_COLS.slice(6).map(count),
      {
        key: 'team',
        header: 'FANTASY',
        align: 'left',
        sortable: true,
        firstDir: 'asc',
        headerLabel: 'Fantasy team that rostered him on the night of the game',
        cell: (r) => (r.kind === 'avg' ? '—' : <FantasyTeamTag value={r.game.fantasy ?? undefined} />),
      },
    ]
  }, [shown, playerId, name, zs, avgZ, zSource])

  return (
    <Card title="Game log" aria-label="Game log" fold={{ open, onToggle: toggle }}>
      {data && (
        <span className="mr-meta">
          {data.current_season} · {shown.length} {shown.length === 1 ? 'game' : 'games'}
        </span>
      )}
      {isLoading ? (
        <div className="mr-pp-loading">
          <LoadingSpinner />
        </div>
      ) : error ? (
        <ErrorMessage message={getErrorMessage(error, 'Failed to load game log')} />
      ) : shown.length === 0 ? (
        <p className="mr-meta mr-pp-empty">No games in the log yet.</p>
      ) : (
        <DataTable
          caption="Game log. Column headers sort the games. Opponent opens the box score."
          columns={columns}
          rows={rows}
          sort={sort}
          onSortChange={setSort}
          rowKey={(r) => (r.kind === 'avg' ? 'avg' : String(r.game.game_id))}
          isHighlighted={(r) => r.kind === 'avg'}
          maxHeight={520}
        />
      )}
    </Card>
  )
}
