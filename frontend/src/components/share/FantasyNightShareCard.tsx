import { useEffect, useState, type CSSProperties } from 'react'
import type { ShareCardTheme } from './ShareCard'
import { chipName, formatNightZ, type NightPlayer, type NightTeam } from '../fantasyNight/fantasyNight'
import { familyName, zChipStyle } from './recapStarters'
// The base card rules first: the poster's own must come after to win.
import './ShareCard.css'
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
  /** Some teams are unticked in the page's team filter. */
  /** Leaves the bench line out, as the page's "Starters only" does. */
  startersOnly: boolean
  filtered: boolean
  highlightTeamId: number | null
  /** The poster's typefaces, embedded (see recapFonts.ts). Without them the
   * card falls back to the system's condensed faces. */
  fontCss?: string
}

/** ESPN's resizer: a small photo, so the export stays light with a hundred players. */
// Fetched well above the size drawn, so a face stays sharp when the image is
// zoomed: the size the Daily Recap poster asks for (one cache).
function headshot(id: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=240&h=174`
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
function Chip({ player }: { player: NightPlayer }) {
  // "S. Gilgeous-Alexander" does not fit a chip: the family name alone does.
  const short = chipName(player.line.name)
  const name = short.length > 17 ? familyName(player.line.name) : short
  return (
    <span className="fnp-chip">
      <img className="fnp-face" src={headshot(player.line.player_id)} alt="" />
      <span className={`fnp-name${name.length > 15 ? ' fnp-name--long' : ''}`}>{name}</span>
      <b className="fnp-z" style={zChipStyle(player.z)}>{formatNightZ(player.z)}</b>
    </span>
  )
}

function rankLabel(team: NightTeam): string {
  return team.rank == null ? '–' : `${team.rank}`
}

const RANK_STOPS = [[37, 99, 235], [109, 40, 217], [239, 68, 68]]   // the brand's blue, its purple, the poster's red

function rankColor(at: number): string {
  const spot = Math.max(0, Math.min(1, at)) * (RANK_STOPS.length - 1)
  const from = RANK_STOPS[Math.min(RANK_STOPS.length - 2, Math.floor(spot))]
  const to = RANK_STOPS[Math.min(RANK_STOPS.length - 1, Math.floor(spot) + 1)]
  const part = spot - Math.min(RANK_STOPS.length - 2, Math.floor(spot))
  return `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * part)).join(', ')})`
}

/** The rank column's fill: the brand's full blue for the best night, turning
 * through its purple to the poster's red for the last, a step a place. A
 * team with no starter on the floor has no rank and keeps the plain column. */
function rankFill(rank: number | null, places: number): CSSProperties | undefined {
  if (rank == null) return undefined
  const at = places > 1 ? (rank - 1) / (places - 1) : 0
  return { background: `linear-gradient(160deg, ${rankColor(at)}, ${rankColor(at + 0.14)})`, color: '#ffffff' }
}

/**
 * The night as one poster, in the Daily Recap's look: every team in the
 * page's order with its rank, the starters' average as the headline number
 * a chip per starter and the bench as small names and scores beside the
 * team's name, unless the page shows starters only. One look whatever the theme, like the recap.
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
  // The starters carry the poster; the bench is a few small words beside the
  // team's name, so it adds nothing to the image's height. A team with no starter is left out.
  const played = teams.filter(team => team.starters.length > 0)
  const shown = played.length
  // The places the night has, whatever the page's filter shows of them.
  const places = Math.max(rankedCount, ...teams.map(team => team.rank ?? 0))
  return (
    <div className="share-card share-card--recap share-card--night" data-share-scale="3">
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
        {played.map(team => {
          const mine = highlightTeamId != null && team.teamId === highlightTeamId
          return (
            <li key={team.key} className={`fnp-team${mine ? ' fnp-team--me' : ''}`}>
              <div className={team.rank == null ? 'fnp-rank' : 'fnp-rank fnp-rank--placed'} style={rankFill(team.rank, places)}>
                {team.tied && <small>Tied</small>}
                <span>{rankLabel(team)}</span>
              </div>
              <div className="fnp-body">
                <div className="fnp-head">
                  <span className="fnp-team-name">{team.name}</span>
                  {!startersOnly && team.bench.length > 0 && (
                    <p className="fnp-bench">
                      <span className="fnp-bench-label">Bench</span>
                      {team.bench.map((player, index) => (
                        <span key={player.line.player_id || player.line.name} className="fnp-bench-player">
                          {chipName(player.line.name)} <b className={signClass(player.z)}>{formatNightZ(player.z)}</b>
                          {index < team.bench.length - 1 && ','}
                        </span>
                      ))}
                    </p>
                  )}
                  <span className="fnp-avg-label">Starters<br />avg Z</span>
                  <span className={`fnp-avg ${signClass(team.avg)}`}>{team.avg == null ? '—' : formatNightZ(team.avg)}</span>
                </div>
                <div className="fnp-chips">
                  {team.starters.map(player => (
                    <Chip key={player.line.player_id || player.line.name} player={player} />
                  ))}
                </div>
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
