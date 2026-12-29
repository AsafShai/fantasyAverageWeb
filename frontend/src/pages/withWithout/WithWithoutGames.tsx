import { useId } from 'react'
import { ZValue } from '../../components/boxScores/panel/playerMarks'
import { GameLogZ } from '../../components/boxScores/ZScoreBreakdown'
import type { WithWithoutEntry, WithWithoutGame, WithWithoutTeamSeason } from '../../types/withWithout'
import { formatStat, gameLogLabel, type TeammateRow } from '../../utils/withWithout'
import { matchupText, shortDate } from './format'
import { BoxScoreLink, Icon, Kind, Portrait, TeamMark } from './primitives'
import type { WithWithoutState } from './useWithWithout'
import { Table } from '../../ui'

const attendance = (entry: WithWithoutEntry) => entry == null ? 'Off team' : entry === 0 ? 'Sat' : 'Played'

function GameResult({ game }: { game: WithWithoutGame }) {
  const score = /^([WL])\s+(\d+)\s*[-–]\s*(\d+)$/.exec(game.result.trim())
  if (!score) return <span className="ww-num ww-game-score">{game.result}</span>
  const [, outcome, high, low] = score
  const win = outcome === 'W'
  return (
    <span className="ww-num ww-game-score">
      <span className="sr-only">{win ? 'Win, ' : 'Loss, '}</span>
      <span className="ww-game-decision" data-tone={win ? 'positive' : 'negative'} aria-hidden="true">{outcome}</span>
      <span>{high}–{low}</span>
    </span>
  )
}

function SeasonGameList({ s, season }: { s: WithWithoutState; season: WithWithoutTeamSeason }) {
  return (
    <div className="ww-season-games">
      <ul className="ww-game-list" aria-label="Games in this comparison">
        {season.games.map((game, i) => (
          <li key={game.game_id} className="ww-game-row">
            <div className="ww-matchup">
              <TeamMark key={game.opp} abbr={game.opp} />
              <div className="ww-matchup-info">
                <strong>{matchupText(game)}</strong>
                <div className="ww-matchup-meta">
                  <time dateTime={game.date}>{shortDate(game.date)}</time>
                  <Kind kind={s.split!.kinds[i]} />
                </div>
              </div>
            </div>
            <GameResult game={game} />
            <BoxScoreLink game={game} />
            <details className="ww-attendance">
              <summary aria-label={`Player attendance for ${shortDate(game.date)} ${matchupText(game)}`}>Player attendance <Icon name="chevron" /></summary>
              <ul>
                {s.picked.map(player => {
                  const mark = attendance(player.lines[i])
                  return <li key={player.player_id}>
                    <Portrait player={player} size={26} />
                    <strong>{player.name}</strong>
                    <span className="ww-badge" data-tone={mark === 'Sat' ? 'without' : mark === 'Played' ? 'with' : 'neutral'}>{mark}</span>
                  </li>
                })}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <p className="ww-muted ww-game-note">“Off team” means the player wasn’t on this NBA team that day. “Not used” games don’t meet either group’s attendance rule.</p>
    </div>
  )
}

export function GameSplit({ s, season }: { s: WithWithoutState; season: WithWithoutTeamSeason }) {
  const title = useId()
  const gamesId = useId()
  const { counts, names } = s.split!
  const cohorts = [
    { key: 'with', title: 'With', count: counts.with, note: s.picked.length > 1 ? 'All selected players played' : 'Selected player played' },
    { key: 'without', title: 'Without', count: counts.without, note: s.picked.length === 1 ? 'Selected player sat' : s.mode === 'any' ? 'At least one selected player sat' : 'All selected players sat' },
    { key: 'unused', title: 'Not used', count: counts.unused, note: 'Outside both groups' },
  ]
  return (
    <section className="ww-panel ww-split" aria-labelledby={title}>
      <div className="ww-section-title">
        <div>
          <h2 id={title}>Game split</h2>
          <p className="ww-muted">{names}</p>
        </div>
        <button type="button" className="ww-action" aria-expanded={s.showGames} aria-controls={s.showGames ? gamesId : undefined}
          onClick={() => s.setShowGames(!s.showGames)}>
          <Icon name="calendar" />{s.showGames ? 'Hide games' : 'View games'}
        </button>
      </div>
      <div className="ww-cohorts" data-extra={counts.unused > 0 || undefined}>
        {cohorts.filter(cohort => cohort.key !== 'unused' || cohort.count > 0).map(cohort => (
          <div className="ww-cohort" data-tone={cohort.key} key={cohort.key}>
            <span className="ww-cohort-title">{cohort.title}</span>
            <span className="ww-cohort-count"><strong className="ww-num">{cohort.count}</strong> {cohort.count === 1 ? 'game' : 'games'}</span>
            <span className="ww-cohort-note">{cohort.note}</span>
          </div>
        ))}
      </div>
      {season.games.length > 0 && (
        <div className="ww-split-bar" aria-hidden="true">
          {cohorts.map(cohort => cohort.count > 0 && <span key={cohort.key} data-tone={cohort.key} style={{ flexGrow: cohort.count }} />)}
        </div>
      )}
      {s.showGames && <div id={gamesId}><SeasonGameList s={s} season={season} /></div>}
    </section>
  )
}

export function PlayerGameLog({ s, row }: { s: WithWithoutState; row: TeammateRow }) {
  const id = row.player.player_id
  const log = s.gameLog(row)
  return (
    <div className="ww-log">
      <div className="ww-filter-row" role="group" aria-label="Which games">
        {log.tabs.map(tab => (
          <button key={tab.key} type="button" className="ww-action" aria-pressed={s.logFilter(id) === tab.key}
            onClick={() => s.setLogFilter(id, tab.key)}>{tab.label} · {tab.count}</button>
        ))}
      </div>
      <Table size="own" head="own" className="ww-table ww-log-table" caption={<>{row.player.name} game-by-game stats</>} box={{ role: 'region', 'aria-label': `${row.player.name} game log`, tabIndex: 0 }} boxClassName="ww-scroll ww-log-scroll">
        <thead>
          <tr>
            <th scope="col">Game</th>
            <th scope="col" title="This game versus the league average, by the category weights in Settings. Open it for each category.">Z</th>
            {s.columns.map(cat => <th scope="col" key={cat}>{gameLogLabel(cat)}</th>)}
          </tr>
        </thead>
        <tbody>
          {log.games.map(g => (
            <tr key={g.game.game_id}>
              <th scope="row">
                <div className="ww-log-game">
                  <strong>{shortDate(g.game.date)} {matchupText(g.game)}</strong>
                  <span className="ww-log-meta"><GameResult game={g.game} />{g.dnp ? <Kind kind="unused">DNP</Kind> : <Kind kind={g.kind} />}</span>
                  <BoxScoreLink game={g.game} />
                </div>
              </th>
              <td className="ww-num"><GameLogZ z={g.z} name={row.player.name} playerId={String(id)} stats={g.stats ?? undefined} source={s.zSource} /></td>
              {g.cells.map((value, i) => <td key={s.columns[i]} className="ww-num">{value}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {([['with', row.withVals, row.zWith], ['without', row.withoutVals, row.zWithout]] as const).map(([key, values, z]) => (
            <tr key={key}>
              <th scope="row"><Kind kind={key}>Avg {key}</Kind></th>
              <td className="ww-num">{z === null ? '—' : <ZValue z={z} />}</td>
              {s.columns.map(cat => <td className="ww-num" key={cat}>{formatStat(cat, values[cat])}</td>)}
            </tr>
          ))}
        </tfoot>
      </Table>
    </div>
  )
}
