import type { BoxTeamBox, FantasyNightContext, BoxPlayerLine } from '../../../types/boxScore'
import { TeamMark, StatCell, PlayerName, FantasyTeamTag, OnCourtDot, JerseyNumber, PlayerMarks, ZValue } from './playerMarks'
import { BOX_LINE_COLUMNS, isMine, MINE_ROW, MINE_EDGE, type PlayerValues } from './boxLine'
import { ZScoreButton, type ZScoreSource } from '../ZScoreBreakdown'
import { lineupGroups, fouledOut } from '../lineupGroups'
import { Heading, Table } from '../../../ui'
import { ON_COURT_DOT_CLASS, resolveFantasyContext } from '../fantasyLineupMark'
import { PlayerHeadshot } from '../../PlayerHeadshot'
import { nameCellWrapClass, wrapFriendlyName } from '../../../utils/wrapName'
import PlayerNameLink from '../../PlayerNameLink'

/** One team of the box score: the table, or just the names with No spoilers on. */

export function PlayerTable({ team, hideScores, values, fantasyPlayers, mineIds, live, zSource }: {
  team: BoxTeamBox
  hideScores: boolean
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
  mineIds?: ReadonlySet<string>
  live: boolean
  zSource?: ZScoreSource
}) {
  const groups = lineupGroups(team, live)
  const starterIds = live ? new Set(team.starters.map(player => player.player_id || player.name)) : null
  const accent = team.color ? `#${team.color}` : undefined
  // Photo, the live dot, and the status marks scroll away. Only the name stays pinned.
  const lead = (live ? 1 : 0) + 3 + (values ? 2 : 0)

  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2" style={accent ? { borderTop: `3px solid ${accent}`, paddingTop: '0.75rem' } : undefined}>
        <TeamMark team={team} />
        <div className="min-w-0">
          <Heading size="small" className="font-semibold truncate">{team.name}</Heading>
          {team.record && !hideScores && (
            <p className="text-2xs text-faint">{team.record}</p>
          )}
        </div>
      </div>
      {groups.length === 0 ? (
        <p className="py-6 text-sm text-faint">The box score is not available yet.</p>
      ) : hideScores ? (
        <NameList groups={groups} teamName={team.name} mineIds={mineIds} live={live} starterIds={starterIds} values={values} fantasyPlayers={fantasyPlayers} />
      ) : (
        <Table size="own" head="own" caption={`${team.name} box score`} className="text-xs" boxClassName="rounded-lg border border-line">
          <thead className="bg-sunken text-2xs uppercase tracking-wide text-muted">
            <tr>
              {live && <th className="p-0" aria-hidden="true" />}
              <th className="p-0" aria-hidden="true" />
              <th scope="col" className="sticky left-0 z-20 whitespace-nowrap bg-sunken px-3 py-2 text-left font-semibold">Player</th>
              <th className="p-0" aria-hidden="true" />
              {values && (
                <>
                  <th scope="col" className="px-2 py-2 text-left font-semibold" title="Fantasy team that rostered him on the night of the game">Fantasy</th>
                  <th scope="col" className="px-2 py-2 text-right font-semibold" title="This game versus the league average: the average of each category's z-score, by the category weights in Settings. 0 matches the league average.">Z</th>
                </>
              )}
              {BOX_LINE_COLUMNS.map(column => (
                <th
                  scope="col"
                  key={column.key}
                  className="px-2 py-2 text-right font-semibold"
                  title={column.key === 'usg' ? "Share of the team's possessions used while he was on the floor" : undefined}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map(group => (
            <tbody key={group.label}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={BOX_LINE_COLUMNS.length + lead}
                  className="bg-sunken px-3 py-1 text-left text-3xs font-semibold uppercase tracking-wider text-faint"
                >
                  <span className={`sticky left-3 inline-flex items-center gap-1.5 ${group.label === 'On the court' ? 'text-good' : ''}`}>
                    {group.label === 'On the court' && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${ON_COURT_DOT_CLASS}`} />}
                    {group.label}
                  </span>
                </th>
              </tr>
              {group.players.map(player => (
                <PlayerRow
                  key={player.player_id || player.name}
                  player={player}
                  values={values}
                  fantasyPlayers={fantasyPlayers}
                  mine={isMine(mineIds, player.player_id)}
                  live={live}
                  started={starterIds?.has(player.player_id || player.name) ?? false}
                  zSource={zSource}
                />
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="border-t-2 border-line font-semibold">
              {live && <td />}
              <td />
              <th scope="row" className="sticky left-0 z-10 bg-surface px-3 py-2 text-left text-ink-2">Total</th>
              <td />
              {values && <td colSpan={2} />}
              {BOX_LINE_COLUMNS.map(column => (
                <td key={column.key} className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-ink-2">
                  {column.key === 'usg' ? null : <StatCell value={team.totals[column.key]} hide={false} />}
                </td>
              ))}
            </tr>
          </tfoot>
        </Table>
      )}
      {!hideScores && <Shooting team={team} />}
      {team.did_not_play.length > 0 && (
        <p className="mt-2 text-2xs leading-relaxed text-faint">
          <span className="font-semibold uppercase tracking-wide">Did not play </span>
          {team.did_not_play.map((player, index) => {
            const label = hideScores || !player.reason ? player.name : `${player.name} (${player.reason})`
            const mine = isMine(mineIds, player.player_id)
            return (
              <span key={player.player_id || player.name}>
                {index > 0 && ', '}
                <span className={mine ? 'rounded-sm bg-chip-blue px-0.5 font-medium text-title-blue' : undefined}>
                  {player.jersey && <span className="mr-1 tabular-nums font-medium text-muted">{player.jersey}</span>}
                  <span>{label}</span>
                </span>
              </span>
            )
          })}
        </p>
      )}
    </div>
  )
}

function NameList({ groups, teamName, mineIds, live, starterIds, values, fantasyPlayers }: {
  groups: { label: string; players: BoxPlayerLine[] }[]
  teamName: string
  mineIds?: ReadonlySet<string>
  live: boolean
  starterIds: ReadonlySet<string> | null
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
}) {
  return (
    <div className="rounded-lg border border-line">
      {groups.map(group => (
        <div key={group.label}>
          <p className={`bg-table-head/80 px-3 py-1 text-3xs font-semibold uppercase tracking-wider ${group.label === 'On the court' ? 'text-good' : 'text-faint'}`}>
            {group.label}
          </p>
          <ul>
            {group.players.map(player => (
              <li key={player.player_id || player.name} className={`flex items-center justify-between gap-2 border-t border-line-soft px-3 py-1.5 text-xs font-medium ${isMine(mineIds, player.player_id) ? `${MINE_ROW} ${MINE_EDGE}` : ''}`}>
                <PlayerName player={player} live={live} nameOnly started={starterIds?.has(player.player_id || player.name) ?? false} />
                <FantasyTeamTag value={resolveFantasyContext(player.player_id, values, fantasyPlayers)} showLineup={Boolean(values || fantasyPlayers)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="sr-only">{teamName} players. Stats are hidden.</p>
    </div>
  )
}

function PlayerRow({
  player,
  values,
  fantasyPlayers,
  mine,
  live,
  started,
  zSource,
}: {
  player: BoxPlayerLine
  values?: PlayerValues
  fantasyPlayers?: Record<string, FantasyNightContext>
  mine: boolean
  live: boolean
  started: boolean
  zSource?: ZScoreSource
}) {
  const value = resolveFantasyContext(player.player_id, values, fantasyPlayers)
  const slateValue = values?.get(String(player.player_id))
  return (
    <tr className={`border-t border-line-soft ${mine ? MINE_ROW : ''}`}>
      {live && (
        <td className="whitespace-nowrap py-1.5 pl-3 pr-1 text-left align-middle">
          {player.on_court && <OnCourtDot />}
        </td>
      )}
      <td className="py-1.5 pl-1.5 pr-1 align-middle">
        <PlayerHeadshot playerId={player.player_id} size={28} />
      </td>
      <th scope="row" className={`sticky left-0 z-10 py-1.5 pl-1.5 pr-1.5 text-left align-middle font-medium ${mine ? `${MINE_ROW} ${MINE_EDGE}` : 'bg-surface'}`}>
        <span className="flex items-center gap-1.5">
          <JerseyNumber jersey={player.jersey} />
          <span className={`leading-snug ${nameCellWrapClass(player.name)}`}>
            <PlayerNameLink
              name={wrapFriendlyName(player.name)}
              playerId={player.player_id}
              className="text-ink-2 hover:underline"
            />
          </span>
          {player.position && <span className="shrink-0 text-3xs font-normal text-faint">{player.position}</span>}
        </span>
      </th>
      <td className="whitespace-nowrap py-1.5 pr-2 text-left align-middle">
        <span className="inline-flex items-center gap-1.5">
          <PlayerMarks player={player} started={started} position={false} />
        </span>
      </td>
      {values && (
        <>
          <td className="whitespace-nowrap px-2 py-1.5 text-left">
            <FantasyTeamTag value={value} />
          </td>
          <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">
            {slateValue && zSource ? (
              <ZScoreButton z={slateValue.z} name={player.name} playerId={player.player_id} live={live} stats={slateValue.stats} source={zSource} />
            ) : slateValue ? (
              <ZValue z={slateValue.z} />
            ) : (
              <span className="text-ghost">—</span>
            )}
          </td>
        </>
      )}
      {BOX_LINE_COLUMNS.map(column => (
        <td key={column.key} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-ink-3">
          <StatCell value={player[column.key]} hide={false} emphasize={column.key === 'plus_minus'} alert={column.key === 'pf' && fouledOut(player.pf)} />
        </td>
      ))}
    </tr>
  )
}

function Shooting({ team }: { team: BoxTeamBox }) {
  const items = [
    { label: 'FG%', value: team.shooting.fg_pct },
    { label: '3P%', value: team.shooting.fg3_pct },
    { label: 'FT%', value: team.shooting.ft_pct },
    { label: 'Paint', value: team.shooting.points_in_paint },
    { label: 'Fast break', value: team.shooting.fast_break_points },
    { label: 'Off turnovers', value: team.shooting.turnover_points },
    { label: 'Biggest lead', value: team.shooting.largest_lead },
  ].filter(item => item.value)
  if (items.length === 0) return null
  return (
    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-muted">
      {items.map(item => (
        <div key={item.label} className="flex gap-1">
          <dt>{item.label}</dt>
          <dd className="font-semibold tabular-nums text-ink-3">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
