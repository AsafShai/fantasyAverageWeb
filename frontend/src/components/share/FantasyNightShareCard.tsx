import { useEffect, useState } from 'react'
import type { ShareCardTheme } from './ShareCard'
import { chipName, formatNightZ, type NightPlayer, type NightTeam } from '../fantasyNight/fantasyNight'
import { familyName, zChipStyle } from './recapStarters'
import './DailyRecapShareCard.css'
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
  /** The poster's typefaces, embedded (see recapFonts.ts). Without them the
   * card falls back to the system's condensed faces. */
  fontCss?: string
}

/** ESPN's resizer: a small photo, so the export stays light with a hundred players. */
function headshot(id: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=96&h=70`
}

function signClass(value: number | null): string {
  if (value == null) return 'fnp-none'
  if (value > 0) return 'fnp-up'
  if (value < 0) return 'fnp-down'
  return ''
}

/** A player: his cutout, short name and Night Z. The number's box deepens
 * with the night, as on the Daily Recap: the poster's ink at zero, its green
 * by +2.5 and its red by −2.5, so the nights that made the team's average are
 * the ones the eye lands on. */
function Chip({ player, bench = false }: { player: NightPlayer; bench?: boolean }) {
  // "S. Gilgeous-Alexander" does not fit a chip: the family name alone does.
  const short = chipName(player.line.name)
  const name = short.length > 17 ? familyName(player.line.name) : short
  return (
    <span className={`fnp-chip${bench ? ' fnp-chip--bench' : ''}`}>
      <img className="fnp-face" src={headshot(player.line.player_id)} alt="" />
      <span className={`fnp-name${name.length > 15 ? ' fnp-name--long' : ''}`}>{name}</span>
      <b className="fnp-z" style={zChipStyle(player.z)}>{formatNightZ(player.z)}</b>
    </span>
  )
}

function rankLabel(team: NightTeam): string {
  return team.rank == null ? '–' : `${team.rank}`
}

function rankClass(team: NightTeam): string {
  if (team.rank === 1) return 'fnp-rank fnp-rank--top'
  if (team.last) return 'fnp-rank fnp-rank--last'
  return 'fnp-rank'
}

/**
 * The night as one poster, in the Daily Recap's look: every team in the
 * page's order with its rank, the starters' average as the headline number
 * and a chip per player. The bench sits on its own line unless the page
 * shows starters only. One look whatever the theme, like the recap.
 */
export const FantasyNightShareCard = ({
  dateLabel,
  games,
  teams,
  rankedCount,
  leagueTeamCount,
  startersOnly,
  filtered,
  highlightTeamId,
  fontCss,
}: FantasyNightShareCardProps) => {
  const shown = teams.length
  return (
    <div className="share-card share-card--recap share-card--night">
      {fontCss && <style>{fontCss}</style>}
      <header className="drc-head">
        <div className="drc-headline">
          <div className="drc-title">Fantasy <span>Night</span></div>
          <div className="drc-brandbox">
            <div className="drc-brand">Fantasy League</div>
            <div className="drc-date">{dateLabel}</div>
            <div className="drc-night">
              {games} game{games === 1 ? '' : 's'} · {rankedCount} of {leagueTeamCount} teams had a starter play
            </div>
          </div>
        </div>
        <div className="drc-hazard" aria-hidden="true" />
      </header>
      <ol className="fnp-teams">
        {teams.map(team => {
          const benchOnly = team.starters.length === 0
          const showBench = !startersOnly && !benchOnly && team.bench.length > 0
          const mine = highlightTeamId != null && team.teamId === highlightTeamId
          return (
            <li key={team.key} className={`fnp-team${mine ? ' fnp-team--me' : ''}`}>
              <div className={rankClass(team)}>
                {team.tied && <small>Tied</small>}
                <span>{rankLabel(team)}</span>
              </div>
              <div className="fnp-body">
                <div className="fnp-head">
                  <span className="fnp-team-name">{team.name}</span>
                  <span className="fnp-avg-label">Starters<br />avg Z</span>
                  <span className={`fnp-avg ${signClass(team.avg)}`}>{team.avg == null ? '—' : formatNightZ(team.avg)}</span>
                </div>
                <div className="fnp-chips">
                  {(benchOnly ? team.bench : team.starters).map(player => (
                    <Chip key={player.line.player_id || player.line.name} player={player} bench={benchOnly} />
                  ))}
                </div>
                {showBench && (
                  <div className="fnp-chips fnp-bench">
                    <span className="fnp-bench-label">
                      <span>Bench avg</span>
                      <b className={signClass(team.benchAvg)}>{team.benchAvg == null ? '—' : formatNightZ(team.benchAvg)}</b>
                    </span>
                    {team.bench.map(player => (
                      <Chip key={player.line.player_id || player.line.name} player={player} bench />
                    ))}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <footer className="drc-foot">
        <span>Night Z: mean category Z against the season · ranked by the starters' average{startersOnly ? ' · starters only' : ''}</span>
        <span>{filtered ? `${shown} of ${leagueTeamCount} teams shown` : `${shown} team${shown === 1 ? '' : 's'}`}</span>
      </footer>
    </div>
  )
}

/** The poster with its typefaces: they ride in a separate chunk that is
 * fetched when Share opens. `onFonts` fires once the chunk has landed (or
 * failed: the poster then goes out in the system's condensed faces), so the
 * page can hold the image until the type is in. */
export function FantasyNightPoster({ onFonts, ...props }: Omit<FantasyNightShareCardProps, 'fontCss'> & { onFonts: () => void }) {
  const [fontCss, setFontCss] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    import('./recapFonts')
      .then(fonts => { if (live) setFontCss(fonts.RECAP_FONT_CSS) })
      .catch(() => undefined)
      .finally(() => { if (live) onFonts() })
    return () => { live = false }
  }, [onFonts])
  return <FantasyNightShareCard {...props} fontCss={fontCss ?? undefined} />
}
