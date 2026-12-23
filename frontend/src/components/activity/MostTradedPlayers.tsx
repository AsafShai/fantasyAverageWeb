import { useId, useMemo, useState } from 'react'
import { Link, type To } from 'react-router'
import type { LeagueActivity } from '../../types/activity'
import { formatDay } from '../../utils/leagueActivity'
import { rankTradedPlayers, type TradedPlayer } from '../../utils/tradeLeaderboard'
import { PlayerHeadshot } from '../PlayerHeadshot'
import PlayerNameLink from '../PlayerNameLink'
import { teamLookup, teamName, type TeamLookup } from './teams'
import './transactions.css'

const COLUMNS = 'grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(7rem,0.65fr)_5.5rem] sm:gap-4'
const CHEVRON = 'pointer-events-none size-3.5 shrink-0'

function TradedPlayerRow({ entry, rank, teams, tradeLink }: {
  entry: TradedPlayer
  rank: number
  teams: TeamLookup
  tradeLink: (id: string) => To
}) {
  const [open, setOpen] = useState(false)
  const timelineId = useId()
  const { player, trades } = entry
  const date = formatDay(trades[0].date)
  const count = `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'}`

  return (
    <li className="border-t border-slate-200 dark:border-slate-700">
      <div className={`grid items-center px-3 py-2 sm:px-5 ${COLUMNS}`}>
        <span className="text-center text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400" aria-label={`Rank ${rank}`}>{rank}</span>
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <PlayerHeadshot
            playerId={player.player_id > 0 ? player.player_id : undefined}
            fallback={player.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}
            size={38}
          />
          <div className="min-w-0">
            <PlayerNameLink name={player.name} playerId={player.player_id > 0 ? player.player_id : undefined}
              className="rounded-sm text-sm font-semibold [overflow-wrap:anywhere] hover:underline hover:underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400"
            />
            <div className="mt-0.5 text-xs text-slate-600 sm:hidden dark:text-slate-300">
              Last traded <time dateTime={trades[0].date}>{date}</time>
            </div>
          </div>
        </div>
        <div className="hidden min-w-0 text-sm sm:block">
          <time dateTime={trades[0].date} className="font-medium tabular-nums">{date}</time>
          <div className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300" title={teamName(teams, trades[0].receivedBy)}>
            To {teamName(teams, trades[0].receivedBy)}
          </div>
        </div>
        <button
          type="button"
          className="-mr-1 flex min-h-11 cursor-pointer items-center justify-end gap-1.5 rounded-lg px-1 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 sm:gap-3 dark:hover:bg-slate-700 dark:focus-visible:outline-blue-400"
          aria-expanded={open}
          aria-controls={timelineId}
          aria-label={`${open ? 'Hide' : 'Show'} trades for ${player.name}, ${count}`}
          onClick={() => setOpen(previous => !previous)}
        >
          <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-1 text-[11px] font-semibold text-slate-700 tabular-nums sm:px-2 dark:bg-slate-900 dark:text-slate-100">
            <span className="sm:hidden">{count}</span>
            <span className="hidden sm:inline">{trades.length}<span className="sr-only"> {trades.length === 1 ? 'trade' : 'trades'}</span></span>
          </span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className={`${CHEVRON} text-slate-500 motion-safe:transition-transform dark:text-slate-400 ${open ? 'rotate-180' : ''}`}>
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div id={timelineId} hidden={!open}>
        {open && (
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-3 sm:px-5 dark:border-slate-700 dark:bg-slate-900/45">
            <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300">Trade history</div>
            <ol aria-label={`Trade history for ${player.name}`} className="divide-y divide-slate-200 dark:divide-slate-700">
              {[...trades].reverse().map(trade => (
                <li key={trade.id}>
                  <Link to={tradeLink(trade.id)}
                    className="grid min-h-11 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-2 rounded-sm py-2 text-sm focus-visible:outline-2 focus-visible:outline-blue-600 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] dark:focus-visible:outline-blue-400">
                    <time dateTime={trade.date} className="text-xs text-slate-600 tabular-nums dark:text-slate-300">{formatDay(trade.date)}</time>
                    <span className="min-w-0 text-xs leading-relaxed [overflow-wrap:anywhere] sm:text-sm">
                      {trade.sentBy === null ? 'Received by ' : <>{teamName(teams, trade.sentBy)} <span aria-hidden="true">→</span><span className="sr-only">to</span> </>}
                      <strong className="font-semibold">{teamName(teams, trade.receivedBy)}</strong>
                    </span>
                    <span className="whitespace-nowrap text-xs font-semibold text-blue-700 hover:underline dark:text-blue-300">
                      View deal <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </li>
  )
}

export default function MostTradedPlayers({ activity, tradeLink }: {
  activity: LeagueActivity
  tradeLink: (id: string) => To
}) {
  const teams = useMemo(() => teamLookup(activity.teams), [activity.teams])
  const ranked = useMemo(() => rankTradedPlayers(activity.trades), [activity.trades])
  const [search, setSearch] = useState('')
  const query = search.trim().toLocaleLowerCase()
  const visible = ranked.map((entry, index) => ({ entry, rank: index + 1 }))
    .filter(({ entry }) => entry.player.name.toLocaleLowerCase().includes(query))
  const season = `${activity.season_id - 1}–${String(activity.season_id).slice(-2)}`

  return (
    <section aria-labelledby="most-traded-title" className="la-surface min-w-0">
      <header className="flex flex-wrap items-end justify-between gap-3 p-3 sm:p-5">
        <div className="min-w-0">
          <p className="mb-1 text-[11px] font-semibold tracking-wider text-blue-700 uppercase dark:text-blue-300">{season} season</p>
          <h2 id="most-traded-title" className="text-lg font-semibold tracking-tight sm:text-xl">Most traded players</h2>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm dark:text-slate-300">Ranked by completed trades.</p>
        </div>
        {ranked.length > 0 && (
          <label className="relative block w-full sm:max-w-60">
            <span className="sr-only">Search traded players</span>
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400">
              <circle cx="8.5" cy="8.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
              <path d="m12 12 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)}
              placeholder="Search players"
              className="min-h-10 w-full rounded-lg border border-slate-300 bg-slate-50 py-1 pr-3 pl-9 text-base placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:outline-1 focus-visible:outline-blue-500 sm:text-sm dark:border-slate-600 dark:bg-slate-900 dark:placeholder:text-slate-400"
            />
          </label>
        )}
      </header>
      {visible.length > 0 ? (
        <>
          <div aria-hidden="true" className={`grid items-center border-t border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-semibold tracking-wider text-slate-600 uppercase sm:px-5 dark:border-slate-700 dark:bg-slate-900/45 dark:text-slate-300 ${COLUMNS}`}>
            <span className="text-center">#</span>
            <span>Player</span>
            <span className="hidden sm:inline">Last trade</span>
            <span className="pr-1 text-right sm:pr-6">Trades</span>
          </div>
          <ol aria-label="Players ranked by completed trades">
            {visible.map(({ entry, rank }) => (
              <TradedPlayerRow key={entry.player.player_id} entry={entry} rank={rank} teams={teams} tradeLink={tradeLink} />
            ))}
          </ol>
        </>
      ) : (
        <p role="status" className="border-t border-slate-200 px-4 py-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {ranked.length === 0 ? 'No players have been traded this season.' : 'No traded players match your search.'}
        </p>
      )}
    </section>
  )
}
