import type { Trade } from '../../types/activity'
import { MyTeamMark } from '../MyTeamMark'
import {
  OPEN_SPOT_KEY,
  SMALL_SAMPLE_GAMES,
  categoryValue,
  countedLine,
  formatCategory,
  formatDay,
  isPctCategory,
  makesAttempts,
  missedGames,
  overridesForTrade,
  perGameSummary,
  resetTrade,
  setCounted,
  sideRows,
  stintLine,
  type SideRow,
  type StatLine,
  type StatMode,
  type TradeOverrides,
} from '../../utils/leagueActivity'
import InfoTip from '../InfoTip'
import ActivityPlayerLink from './ActivityPlayerLink'
import TransactionBadge from './TransactionBadge'
import TransactionPackage from './TransactionPackage'
import { TradeReportShareButton } from './TradeReportShareButton'
import { Pill, SideDot, StatModeToggle, ValueChips } from './shared'
import { SIDE_BAR, SIDE_PANEL } from './side.tones'
import { VALUE_EXPLAINER, VALUE_LEGEND, rankTone, signedZ, valueTitle } from './stintValue'
import { teamAbbrev, teamName, type TeamLookup } from './teams'
import { Button, Heading, Table, Checkbox } from '../../ui'

interface TradeDetailProps {
  trade: Trade
  trades: Trade[]
  teams: TeamLookup
  categories: string[]
  seasonOver: boolean
  mode: StatMode
  onModeChange: (m: StatMode) => void
  overrides: TradeOverrides
  onOverridesChange: (o: TradeOverrides) => void
  onSelectTrade: (id: string) => void
  onOpenTree: (tradeId: string, teamId: number) => void
}

function StintCaveats({ row }: { row: SideRow }) {
  const s = row.stint
  if (s.games_played < SMALL_SAMPLE_GAMES) {
    return <Pill tone="warn" title={`Fewer than ${SMALL_SAMPLE_GAMES} games on this roster`}>Small sample</Pill>
  }
  if (missedGames(s)) {
    return (
      <Pill tone="warn" title={`Played ${s.games_played} of his NBA team's ${s.team_games} games while on this roster`}>
        Missed games
      </Pill>
    )
  }
  return null
}

function ExitPill({ row, trades, teams, seasonOver, onSelectTrade }: {
  row: SideRow
  trades: Trade[]
  teams: TeamLookup
  seasonOver: boolean
  onSelectTrade: (id: string) => void
}) {
  const s = row.stint
  if (s.exit === 'traded' && s.exit_trade_id) {
    const onward = trades.find(t => t.id === s.exit_trade_id)
    return (
      <button
        type="button"
        onClick={() => onSelectTrade(s.exit_trade_id as string)}
        className="inline-flex items-center rounded-full bg-chip-blue px-2 py-0.5 text-2xs font-semibold text-on-chip-blue hover:underline"
      >
        Traded on{onward ? ` · ${formatDay(onward.date)}` : ''}
      </button>
    )
  }
  if (s.exit === 'released') {
    return (
      <>
        <Pill>Released {formatDay(s.end)}</Pill>
        {s.picked_up_after && (
          <span className="text-xs text-muted">
            then picked up by <b>{teamAbbrev(teams, s.picked_up_after.team_id)}</b> {formatDay(s.picked_up_after.date)}
          </span>
        )}
      </>
    )
  }
  return <Pill tone="ok">{seasonOver ? 'On roster at season end' : 'Still on roster'}</Pill>
}

const TradeDetail = ({
  trade, trades, teams, categories, seasonOver, mode, onModeChange, overrides, onOverridesChange, onSelectTrade, onOpenTree,
}: TradeDetailProps) => {
  const sides = trade.sides.map(s => s.team_id)
  const rows = sides.map(teamId => sideRows(trade, teamId, overrides))
  const lines = rows.map(countedLine)
  const changes = overridesForTrade(overrides, trade.id)

  const toggle = (row: SideRow, counted: boolean) =>
    onOverridesChange(setCounted(overrides, trade.id, row.openSpot ? OPEN_SPOT_KEY : row.stint.player_id, counted))

  const cell = (line: StatLine, cat: string) => {
    const v = categoryValue(line, cat, mode)
    const ma = makesAttempts(line, cat)
    return (
      <>
        {formatCategory(v, cat, mode)}
        {ma && <span className="ml-1 hidden text-xs text-faint sm:inline">{ma}</span>}
      </>
    )
  }

  const shareBar = (a: number | null, b: number | null) => {
    const x = a ?? 0
    const y = b ?? 0
    const share = x + y > 0 ? (x / (x + y)) * 100 : 50
    return (
      <div className="flex h-3 gap-0.5 overflow-hidden rounded" title={`${Math.round(share)}% / ${Math.round(100 - share)}%`}>
        <span className={SIDE_BAR[0]} style={{ width: `${share}%` }} />
        <span className={SIDE_BAR[1]} style={{ width: `${100 - share}%` }} />
      </div>
    )
  }

  const gpCell = (line: StatLine) => line.gp

  return (
    <div className="min-w-0 space-y-4">
      <section className="la-surface space-y-4 p-3 sm:p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <TransactionBadge kind="trade" />
              <time className="la-meta" dateTime={trade.date}>{formatDay(trade.date)}</time>
            </div>
            <Heading size="card" className="mt-1 wrap-anywhere">
              {teamAbbrev(teams, sides[0])} ⇄ {teamAbbrev(teams, sides[1])}
            </Heading>
          </div>
          <div className="flex flex-wrap gap-2">
            {sides.map(teamId => (
              <Button key={teamId} onClick={() => onOpenTree(trade.id, teamId)} className="px-2.5 py-1">
                Tree for {teamAbbrev(teams, teamId)}
              </Button>
            ))}
            <TradeReportShareButton
              key={trade.id}
              trade={trade}
              trades={trades}
              teams={teams}
              categories={categories}
              seasonOver={seasonOver}
              overrides={overrides}
            />
          </div>
        </div>

        {trade.released_for_trade.length > 0 && (
          <TransactionPackage label="Released to make roster space" players={trade.released_for_trade} tone="drop" />
        )}

        {changes > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-tint-amber px-3 py-2 text-sm text-title-amber">
            <span>Your view: {changes} {changes === 1 ? 'change' : 'changes'} from the default. Only you see this.</span>
            <Button size="bare"
              onClick={() => onOverridesChange(resetTrade(overrides, trade.id))}
              className="border-line-amber-strong bg-surface px-2.5 py-1 text-sm text-inherit"
            >
              Reset
            </Button>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {sides.map((teamId, i) => (
            <div key={teamId} className={`min-w-0 space-y-2 rounded-lg p-3 ${SIDE_PANEL[i]}`}>
              <h3 className="font-semibold text-ink">
                <SideDot side={i as 0 | 1} />
                {teamName(teams, teamId)} received
                <MyTeamMark teamId={teamId} />
                <span className="block text-xs font-normal text-ink-4">
                  {rows[i].length ? `${lines[i].gp} games played for ${teamAbbrev(teams, teamId)}` : 'No players'}
                </span>
              </h3>
              {rows[i].map(row => {
                const s = row.stint
                const id = `count-${trade.id}-${row.openSpot ? OPEN_SPOT_KEY : s.player_id}`
                return (
                  <div
                    key={`${row.openSpot}-${s.player_id}`}
                    className={`space-y-1 rounded-md p-2.5 text-sm ${
                      row.openSpot ? 'border border-dashed border-mark' : 'bg-surface'
                    } ${row.counted ? '' : 'opacity-60'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <ActivityPlayerLink player={s} prefix={row.openSpot ? 'Open roster spot:' : undefined} />
                      <label htmlFor={id} className="-m-1.5 flex shrink-0 cursor-pointer items-center gap-1.5 rounded p-1.5 text-xs text-ink-4">
                        <Checkbox
                          id={id}
                          checked={row.counted}
                          onChange={e => toggle(row, e.target.checked)}
                          className="h-5 w-5 sm:h-4 sm:w-4"
                        />
                        Count
                      </label>
                    </div>
                    {row.openSpot && trade.open_roster_spot && (
                      <p className="text-xs text-ink-4">
                        {teamAbbrev(teams, teamId)} got one player fewer, then picked him up on{' '}
                        {formatDay(trade.open_roster_spot.added_on)} without dropping anyone. Not counted unless you tick it.
                      </p>
                    )}
                    <p className="text-xs text-ink-4 tabular-nums">
                      {formatDay(s.start)} – {formatDay(s.end)} · <b>{s.games_played} GP</b> of {s.team_games} team games ·{' '}
                      {perGameSummary(s)}
                    </p>
                    {!row.openSpot && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ValueChips stint={s} />
                        <StintCaveats row={row} />
                        <ExitPill row={row} trades={trades} teams={teams} seasonOver={seasonOver} onSelectTrade={onSelectTrade} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
        {rows.some(r => r.some(row => row.stint.value)) && (
          <p className="text-xs text-muted">{VALUE_LEGEND}</p>
        )}
      </section>

      <section className="la-surface space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">What each side got</h3>
          <StatModeToggle mode={mode} onChange={onModeChange} />
        </div>
        <p className="text-xs text-muted">
          {mode === 'totals' ? 'Totals' : 'Per-game averages'} from the counted players while they were on the receiving roster.
          The bar splits each category between the two sides. FG% and FT% are made / attempted across those games.
        </p>
        <Table aria-label="Trade by category" size="sm" className="w-full">
          <thead className="bg-transparent">
            <tr className="border-b border-line text-xs text-muted uppercase">
              <th scope="col">Cat</th>
              <th scope="col" className="text-right whitespace-nowrap"><SideDot side={0} />{teamAbbrev(teams, sides[0])}</th>
              <th scope="col" className="w-2/5 min-w-[4rem] sm:min-w-[8rem]">Share</th>
              <th scope="col" className="text-right whitespace-nowrap"><SideDot side={1} />{teamAbbrev(teams, sides[1])}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr className="border-b border-line-soft font-semibold">
              <th scope="row" className="ui-row-name text-ink">GP</th>
              <td className="text-right">{gpCell(lines[0])}</td>
              <td>{shareBar(lines[0].gp, lines[1].gp)}</td>
              <td className="text-right">{gpCell(lines[1])}</td>
            </tr>
            {categories.map(cat => (
              <tr key={cat} className="border-b border-line-soft">
                <th scope="row" className="ui-row-name text-ink">{cat}</th>
                <td className="text-right whitespace-nowrap">{cell(lines[0], cat)}</td>
                <td>
                  {isPctCategory(cat) ? (
                    <span className="text-xs text-faint">%</span>
                  ) : (
                    shareBar(categoryValue(lines[0], cat, mode), categoryValue(lines[1], cat, mode))
                  )}
                </td>
                <td className="text-right whitespace-nowrap">{cell(lines[1], cat)}</td>
              </tr>
            ))}
          </tbody>
        </Table>

        <h3 className="flex items-center gap-1.5 pt-2 font-semibold text-ink">
          By player
          <InfoTip title="Rank and Z-score" body={VALUE_EXPLAINER} />
        </h3>
        <ul className="space-y-2 sm:hidden">
          {rows.flatMap((sideRowsForTeam, i) =>
            sideRowsForTeam.map(row => (
              <li
                key={`${i}-${row.openSpot}-${row.stint.player_id}`}
                className={`rounded-md border border-line p-2.5 text-sm ${row.counted ? '' : 'text-faint italic'}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">
                    <SideDot side={i as 0 | 1} />
                    {row.stint.name}
                    {row.openSpot && <span className="ml-1 text-xs font-normal text-faint">open spot</span>}
                    {!row.counted && <span className="ml-1 text-xs font-normal">not counted</span>}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums">{row.stint.games_played} GP</span>
                </div>
                {row.stint.value && (
                  <div className="mt-1 flex flex-wrap gap-1.5 not-italic"><ValueChips stint={row.stint} /></div>
                )}
                <dl className="mt-1.5 grid grid-cols-4 gap-x-2 gap-y-1 text-xs tabular-nums">
                  {categories.map(cat => (
                    <div key={cat} className="flex justify-between gap-1">
                      <dt className="text-muted">{cat}</dt>
                      <dd>{formatCategory(categoryValue(stintLine(row.stint), cat, mode), cat, mode)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            )),
          )}
        </ul>
        <Table aria-label="Trade by player" size="sm" className="w-full" boxClassName="hidden sm:block">
          <thead className="bg-transparent">
            <tr className="border-b border-line text-xs text-muted uppercase">
              <th scope="col">Player</th>
              <th scope="col" className="text-right">GP</th>
              <th scope="col" className="text-right" title={VALUE_EXPLAINER}>Rank</th>
              <th scope="col" className="text-right" title={VALUE_EXPLAINER}>Z-score</th>
              {categories.map(cat => (
                <th scope="col" key={cat} className="text-right">{cat}</th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.flatMap((sideRowsForTeam, i) =>
              sideRowsForTeam.map(row => (
                <tr
                  key={`${i}-${row.openSpot}-${row.stint.player_id}`}
                  className={`border-b border-line-soft ${row.counted ? '' : 'text-faint italic'}`}
                >
                  <th scope="row" className="ui-row-name whitespace-nowrap">
                    <SideDot side={i as 0 | 1} />
                    {row.stint.name}
                    {row.openSpot && <span className="ml-1 text-xs text-faint">open spot</span>}
                    {!row.counted && <span className="ml-1 text-xs">not counted</span>}
                  </th>
                  <td className="text-right font-semibold">{row.stint.games_played}</td>
                  <td className="text-right" title={valueTitle(row.stint)}>
                    {row.stint.value ? (
                      <span className={`rounded px-1.5 py-0.5 font-semibold ${rankTone(row.stint.value.rank)}`}>{row.stint.value.rank}</span>
                    ) : '–'}
                  </td>
                  <td className="text-right" title={valueTitle(row.stint)}>{row.stint.value ? signedZ(row.stint.value.z) : '–'}</td>
                  {categories.map(cat => (
                    <td key={cat} className="text-right">
                      {formatCategory(categoryValue(stintLine(row.stint), cat, mode), cat, mode)}
                    </td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </Table>
      </section>
    </div>
  )
}

export default TradeDetail
