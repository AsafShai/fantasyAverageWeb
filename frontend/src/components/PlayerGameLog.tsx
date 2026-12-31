import { FoldTitle } from './FoldTitle'
import { usePlayerGameLog } from '../hooks/usePlayerGameLog'
import { useSectionOpen } from '../hooks/useSectionOpen'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { PlayerGameLogGame } from '../types/api'
import { GameLogFouls } from './GameLogFouls'
import { ZValue, FantasyTeamTag } from './boxScores/panel/playerMarks'
import { GameLogZ } from './boxScores/ZScoreBreakdown'
import {
  COUNT_COLS,
  GAME_LOG_SORT_DEFAULT,
  SHOT_COLS,
  countValue,
  gameLineStats,
  logDate,
  mean,
  meanUsage,
  record,
  shotLine,
  shotPct,
  signed,
  sortGameLog,
  toggleGameLogSort,
  usageText,
  whole,
  type GameLogSort,
  type GameLogSortKey,
} from '../utils/playerGameLog'
import LoadingSpinner from './LoadingSpinner'
import ErrorMessage from './ErrorMessage'
import { getErrorMessage } from '../utils/errorMessage'
import { Card, Heading, SortHeader, Table } from '../ui'
import { WeightedMark } from './WeightedMark'

const signedTone = (value: number) => (value > 0 ? 'text-success-strong' : value < 0 ? 'text-danger' : '')

function Result({ game }: { game: PlayerGameLogGame }) {
  if (game.team_pts == null || game.opp_pts == null) {
    return <span className="text-faint">—</span>
  }
  const win = game.team_pts > game.opp_pts
  const loss = game.team_pts < game.opp_pts
  const mark = win ? 'W' : loss ? 'L' : 'T'
  const color = win
    ? 'text-success-strong'
    : loss
      ? 'text-danger'
      : 'text-muted'
  return (
    <span className="whitespace-nowrap text-2xs">
      <span className={`font-semibold ${color}`}>{mark}</span>
      <span className="ml-1 tabular-nums text-muted">
        {game.team_pts}–{game.opp_pts}
      </span>
    </span>
  )
}

const cell = 'px-2 py-2 text-center tabular-nums whitespace-nowrap text-ink-2'
const head = 'px-2 py-2 text-center text-3xs font-semibold uppercase tracking-wider text-muted'
const stickyBody = 'sticky z-10 bg-surface group-hover:bg-surface'
const stickyHead = 'sticky z-40 bg-sunken'
const stickyAvg = 'sticky z-30 bg-sunken-2'
const pinnedEdge = 'shadow-[4px_0_6px_-4px_rgba(0,0,0,0.45)]'

function SortHead({
  label,
  column,
  sort,
  onSort,
  className,
  title,
  align = 'center',
}: {
  label: string
  column: GameLogSortKey
  sort: GameLogSort
  onSort: (column: GameLogSortKey) => void
  className: string
  title?: string
  align?: 'left' | 'center'
}) {
  return (
    <SortHeader
      active={sort.key === column}
      dir={sort.dir}
      onSort={() => onSort(column)}
      align={align}
      title={title}
      className={className}
      buttonClassName={`font-semibold tracking-wider hover:text-ink-2 ${align === 'left' ? '' : 'w-full'}`}
    >
      {label}
    </SortHeader>
  )
}

export default function PlayerGameLog({ playerId, playerName }: { playerId: string; playerName?: string }) {
  const [open, toggle] = useSectionOpen('game-log')
  const { data, error, isLoading, shown, zs, zSource, name, avgZ } = usePlayerGameLog(playerId, playerName)
  const [sort, setSort] = useState<GameLogSort>(GAME_LOG_SORT_DEFAULT)
  const ordered = useMemo(() => sortGameLog(shown, zs, sort), [shown, zs, sort])
  const onSort = (column: GameLogSortKey) => setSort((current) => toggleGameLogSort(current, column))
  const statHeads: { key: GameLogSortKey; label: string; title?: string }[] = [
    ...COUNT_COLS.slice(0, 1).map((col) => ({ key: col.key, label: col.label })),
    { key: 'usg', label: 'USG%', title: "Share of the team's possessions used while he was on the floor" },
    ...COUNT_COLS.slice(1, 6).map((col) => ({ key: col.key, label: col.label })),
    ...SHOT_COLS.map((col) => ({ key: col.label, label: col.label })),
    ...COUNT_COLS.slice(6).map((col) => ({ key: col.key, label: col.label })),
  ]

  return (
    <Card as="section" className="mt-6 p-4 sm:p-6">
      <div className={open ? 'mb-4' : ''}>
        <div className="flex items-center gap-2.5">
          <Heading size="page">
            <FoldTitle open={open} onToggle={toggle}>Game log</FoldTitle>
          </Heading>
          <WeightedMark />
        </div>
        {data && (
          <p className="text-sm text-muted mt-0.5">
            {data.current_season}
            {' · '}
            {shown.length} {shown.length === 1 ? 'game' : 'games'}
          </p>
        )}
      </div>

      {!open ? null : isLoading ? (
        <div className="py-10">
          <LoadingSpinner />
        </div>
      ) : error ? (
        <ErrorMessage message={getErrorMessage(error, 'Failed to load game log')} />
      ) : shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-faint">No games in the log yet.</p>
      ) : (
        <Table size="own" head="own" className="text-sm border-separate border-spacing-0" caption="Game log. Column headers sort the games. Opponent opens the box score." boxClassName="overflow-auto max-h-[32rem] rounded-md border border-line">
          <thead>
            <tr>
              <SortHead label="Date" column="date" sort={sort} onSort={onSort} align="left" className={`${head} ${stickyHead} left-0 top-0 text-left min-w-[4.75rem]`} />
              <SortHead label="Opp" column="opp" sort={sort} onSort={onSort} align="left" className={`${head} ${stickyHead} ${pinnedEdge} left-[4.75rem] top-0 text-left min-w-[7.25rem]`} />
              <SortHead label="Z" column="z" sort={sort} onSort={onSort} title="This game versus the league average, by the category weights in Settings. Open it for each category." className={`${head} sticky top-0 z-20 bg-sunken`} />
              {statHeads.map((col) => (
                <SortHead key={col.label} label={col.label} column={col.key} sort={sort} onSort={onSort} title={col.title} className={`${head} sticky top-0 z-20 bg-sunken`} />
              ))}
              <SortHead label="Fantasy" column="team" sort={sort} onSort={onSort} title="Fantasy team that rostered him on the night of the game" className={`${head} sticky top-0 z-20 bg-sunken`} />
            </tr>
            <tr>
              <th scope="row" className={`${head} ${stickyAvg} left-0 top-[33px] text-left normal-case tracking-normal text-ink-3`}>Avg</th>
              <td className={`${head} ${stickyAvg} ${pinnedEdge} left-[4.75rem] top-[33px] text-left normal-case tracking-normal tabular-nums text-ink-3 min-w-[7.25rem]`} title="Wins–losses">
                {record(shown)}
              </td>
              <td className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal`}>
                {avgZ == null ? '—' : <ZValue z={avgZ} />}
              </td>
              {COUNT_COLS.slice(0, 1).map((col) => (
                <td key={col.label} className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-ink-3`}>
                  {mean(shown, col.key)}
                </td>
              ))}
              <td className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-ink-3`}>
                {meanUsage(shown)}
              </td>
              {COUNT_COLS.slice(1, 6).map((col) => (
                <td key={col.label} className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-ink-3`}>
                  {mean(shown, col.key)}
                </td>
              ))}
              {SHOT_COLS.map((col) => (
                <td key={col.label} className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-ink-3`}>
                  {shotPct(
                    shown.reduce((sum, game) => sum + game[col.made], 0),
                    shown.reduce((sum, game) => sum + game[col.att], 0),
                  )}
                </td>
              ))}
              {COUNT_COLS.slice(6).map((col) => (
                <td key={col.label} className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-ink-3`}>
                  {mean(shown, col.key)}
                </td>
              ))}
              <td className={`${head} sticky top-[33px] z-20 bg-sunken-2 normal-case tracking-normal text-faint`}>—</td>
            </tr>
          </thead>
          <tbody>
            {ordered.map((game) => {
              const date = logDate(game.game_date)
              return (
                <tr key={game.game_id} className="group">
                  <th scope="row" className={`ui-row-name ${stickyBody} left-0 border-t border-line-soft px-2 py-1.5 min-w-[4.75rem]`}>
                    <time dateTime={game.game_date} className="block leading-tight">
                      <span className="block text-3xs uppercase tracking-wide text-faint">{date.weekday}</span>
                      <span className="text-ink-3">{date.day}</span>
                    </time>
                  </th>
                  <td className={`${stickyBody} ${pinnedEdge} left-[4.75rem] border-t border-line-soft px-2 py-1.5 min-w-[7.25rem]`}>
                    <Link
                      to={`/box-scores?date=${game.game_date}&game=${game.game_id}`}
                      state={{ from: `/player/${playerId}` }}
                      className="flex flex-col items-start leading-tight text-link-strong hover:underline"
                      title="Box score"
                    >
                      <span className="whitespace-nowrap">
                        <span className="text-faint font-normal">{game.is_home ? 'vs' : '@'}</span>{' '}
                        {game.opponent}
                      </span>
                      <Result game={game} />
                    </Link>
                  </td>
                  <td className={`${cell} border-t border-line-soft`}>
                    <GameLogZ z={zs.get(game.game_id)} name={name} playerId={playerId} stats={gameLineStats(game)} source={zSource} />
                  </td>
                  {COUNT_COLS.slice(0, 1).map((col) => (
                    <td key={col.label} className={`${cell} border-t border-line-soft ${col.strong ? 'font-semibold text-ink' : ''}`}>
                      {whole(countValue(game, col.key))}
                    </td>
                  ))}
                  <td className={`${cell} border-t border-line-soft`}>
                    {usageText(game.usg)}
                  </td>
                  {COUNT_COLS.slice(1, 6).map((col) => (
                    <td key={col.label} className={`${cell} border-t border-line-soft ${col.strong ? 'font-semibold text-ink' : ''}`}>
                      {whole(countValue(game, col.key))}
                    </td>
                  ))}
                  {SHOT_COLS.map((col) => (
                    <td key={col.label} className={`${cell} border-t border-line-soft`} title={shotPct(game[col.made], game[col.att])}>
                      {shotLine(game[col.made], game[col.att])}
                    </td>
                  ))}
                  {COUNT_COLS.slice(6).map((col) => (
                    <td
                      key={col.label}
                      className={`${cell} border-t border-line-soft`}
                    >
                      {col.key === 'pf'
                        ? <GameLogFouls game={game} />
                        : col.signed
                          ? <span className={signedTone(game[col.key])}>{signed(game[col.key])}</span>
                          : whole(game[col.key])}
                    </td>
                  ))}
                  <td className={`${cell} border-t border-line-soft text-left`}>
                    <FantasyTeamTag value={game.fantasy ?? undefined} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Card>
  )
}
