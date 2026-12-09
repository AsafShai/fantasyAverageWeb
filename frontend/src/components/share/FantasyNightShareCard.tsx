import { ShareCard, type ShareCardTheme } from './ShareCard'
import { chipName, formatNightZ, nightTone, type NightPlayer, type NightTeam } from '../fantasyNight/fantasyNight'
import './FantasyNightShareCard.css'

interface FantasyNightShareCardProps extends ShareCardTheme {
  /** "Monday, Dec 8" */
  dateLabel: string
  games: number
  /** Teams in the page's order, after its team filter. */
  teams: NightTeam[]
  rankedCount: number
  leagueTeamCount: number
  /** Leaves the bench out, as the page's "Starters only" does. */
  startersOnly: boolean
  /** Some teams are unticked in the page's team filter. */
  filtered: boolean
  highlightTeamId: number | null
}

/** ESPN's resizer: a small photo, so the export stays light with a hundred players. */
function headshot(id: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=96&h=70`
}

function zClass(value: number | null): string {
  if (value == null) return 'fns-none'
  if (value > 0) return 'fns-pos'
  if (value < 0) return 'fns-neg'
  return ''
}

function Chip({ player, bench = false }: { player: NightPlayer; bench?: boolean }) {
  return (
    <span className={`fns-chip fns-chip--${nightTone(player.z)}${bench ? ' fns-chip--bench' : ''}`}>
      <img className="fns-face" src={headshot(player.line.player_id)} alt="" />
      <span className="fns-name">{chipName(player.line.name)}</span>
      <b className="fns-z">{formatNightZ(player.z)}</b>
    </span>
  )
}

function rankLabel(team: NightTeam): string {
  return team.rank == null ? '–' : `${team.tied ? 'T' : ''}${team.rank}`
}

function rankClass(team: NightTeam): string {
  if (team.rank === 1) return 'fns-rank fns-rank--top'
  if (team.last) return 'fns-rank fns-rank--last'
  return 'fns-rank'
}

/**
 * The night as one poster: every team in the page's order with its rank,
 * starters' average and a chip per player (photo, name, Night Z in the
 * page's colour steps). The bench sits on its own line unless the page
 * shows starters only.
 */
export const FantasyNightShareCard = ({
  dark,
  dateLabel,
  games,
  teams,
  rankedCount,
  leagueTeamCount,
  startersOnly,
  filtered,
  highlightTeamId,
}: FantasyNightShareCardProps) => {
  const shown = teams.length
  return (
    <ShareCard
      dark={dark}
      wide
      extraWide
      className="fns"
      kicker="Night Z by fantasy team"
      title="Fantasy Night"
      subtitle={`${dateLabel} · ${games} game${games === 1 ? '' : 's'} · ${rankedCount} of ${leagueTeamCount} teams had a starter play`}
      footer={(
        <>
          <span>Night Z = mean category Z vs the season · ranked by starters avg{startersOnly ? ' · starters only' : ''}</span>
          <span>{filtered ? `${shown} of ${leagueTeamCount} teams shown` : `${shown} team${shown === 1 ? '' : 's'}`}</span>
        </>
      )}
    >
      <ol className="fns-teams">
        {teams.map(team => {
          const benchOnly = team.starters.length === 0
          const showBench = !startersOnly && !benchOnly && team.bench.length > 0
          return (
            <li key={team.key} className={`fns-team${highlightTeamId != null && team.teamId === highlightTeamId ? ' fns-team--me' : ''}`}>
              <div className="fns-head">
                <span className={rankClass(team)}>{rankLabel(team)}</span>
                <span className="fns-team-name">{team.name}</span>
                <span className="fns-avg-label">Starters avg</span>
                <span className={`fns-avg ${zClass(team.avg)}`}>{team.avg == null ? '—' : formatNightZ(team.avg)}</span>
              </div>
              <div className="fns-chips">
                {(benchOnly ? team.bench : team.starters).map(player => (
                  <Chip key={player.line.player_id || player.line.name} player={player} bench={benchOnly} />
                ))}
              </div>
              {showBench && (
                <div className="fns-chips fns-bench">
                  <span className="fns-bench-label">
                    Bench <b className={zClass(team.benchAvg)}>{team.benchAvg == null ? '—' : formatNightZ(team.benchAvg)}</b>
                  </span>
                  {team.bench.map(player => (
                    <Chip key={player.line.player_id || player.line.name} player={player} bench />
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </ShareCard>
  )
}
