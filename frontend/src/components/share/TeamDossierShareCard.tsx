import type { RosterOrigin, TeamDossier, TeamSpark } from './teamDossierPayload'
import { placeHeatColor } from './teamDossierPayload'
import { signedDossierZ, trendLegs } from './playerDossierPayload'
import { formatPoints } from './shareCardFormat'
import { getHeatmapColor } from '../../utils/colorUtils'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import './DailyRecapShareCard.css'
import './PlayerDossierShareCard.css'
import './TeamDossierShareCard.css'

function headshot(id: number): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

const ORIGIN_LABEL: Record<RosterOrigin, string> = {
  draft: 'Drafted',
  trade: 'Traded for',
  pickup: 'Picked up from free agency',
}

function OriginDot({ origin }: { origin: RosterOrigin | null }) {
  if (!origin) return null
  return <i className={`tds-dot tds-dot--${origin}`} title={ORIGIN_LABEL[origin]} aria-label={ORIGIN_LABEL[origin]} />
}

function Section({ title, note }: { title: string; note: string }) {
  return (
    <div className="pds-section">
      <h2>{title}</h2>
      <i />
      <span>{note}</span>
    </div>
  )
}

const LEG_COLOR = { 1: '#4ade80', [-1]: '#ef4444', 0: '#9ca3af' } as const

/** Roto points on the analytics heatmap: a full score is bold green, none is dark red. */
function pointsHeatColor(points: number, teamCount: number): string {
  const t = teamCount <= 0 ? 0.5 : Math.max(0, Math.min(1, points / teamCount))
  return getHeatmapColor(t, false)
}

function Spark({ chart, teamCount }: { chart: TeamSpark; teamCount: number }) {
  const values = chart.values
  const w = 240
  const h = 88
  const last = values.at(-1)
  const shown = last == null ? '—' : chart.rankChart ? `#${formatPoints(last)}` : formatPoints(last)
  const color = last == null
    ? undefined
    : chart.rankChart
      ? placeHeatColor(Math.max(1, Math.round(last)), teamCount)
      : pointsHeatColor(last, teamCount)
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 1
  const span = Math.max(0.001, max - min)
  const point = (index: number) => {
    const x = 6 + (index / Math.max(values.length - 1, 1)) * (w - 12)
    const t = (values[index] - min) / span
    const y = chart.rankChart ? 8 + t * (h - 20) : 8 + (1 - t) * (h - 20)
    return `${x},${y}`
  }
  const legs = trendLegs(values).map((leg) => ({
    ...leg,
    // Rank counts down toward 1st, so a falling rank number is the rise.
    dir: chart.rankChart && leg.dir !== 0 ? (leg.dir === 1 ? -1 : 1) as 1 | -1 : leg.dir,
  }))
  return (
    <div className="pds-mini">
      <header>
        <b>{chart.label}</b>
        <strong style={color ? { color } : undefined}>{shown}</strong>
      </header>
      <svg viewBox={`0 0 ${w} ${h}`} aria-label={`${chart.label} through the season`}>
        {legs.map((leg) => (
          <polyline
            key={leg.from}
            points={values.slice(leg.from, leg.to + 1).map((_, index) => point(leg.from + index)).join(' ')}
            fill="none"
            stroke={LEG_COLOR[leg.dir]}
            strokeWidth={2.5}
          />
        ))}
      </svg>
      <footer>
        <span>{chart.firstDate ?? ''}</span>
        <span>{chart.lastDate ?? ''}</span>
      </footer>
    </div>
  )
}

export function TeamDossierShareCard({ dossier, fontCss }: { dark: boolean; dossier: TeamDossier; fontCss?: string }) {
  const charts = dossier.charts.filter((chart) => chart.values.length > 0)
  const nameSize = dossier.name.length > 24 ? 52 : dossier.name.length > 16 ? 64 : 80
  return (
    <div className="share-card share-card--recap share-card--player share-card--team">
      {fontCss && <style>{fontCss}</style>}
      <header className="pds-mast">
        <div className="pds-id">
          <div className="pds-kicker">Fantasy League · Team Report</div>
          <div className="pds-title tds-name-line" style={{ fontSize: nameSize }}>
            {dossier.nameLead}
            {dossier.nameTail ? <span> {dossier.nameTail}</span> : null}
          </div>
          <div className="pds-meta">
            <span>Averages · {dossier.asOf}</span>
            {dossier.liveLabel ? <b>{dossier.liveLabel}</b> : null}
          </div>
        </div>
      </header>
      <div className="drc-hazard" aria-hidden="true" />

      <section className="pds-hero">
        <div className="pds-hero-rank">
          <small>Averages rank</small>
          <div className="pds-figure">
            <strong>{dossier.heroRank}</strong>
            <div className="pds-units"><span>{dossier.heroOf}</span></div>
          </div>
        </div>
        <div className="pds-hero-z">
          <small>Roto points</small>
          <div className="pds-figure">
            <strong>{dossier.heroPoints}</strong>
            <div className="pds-units"><span>{dossier.heroPointsOf}</span></div>
          </div>
        </div>
        <div className="pds-hero-gp">
          <small>Games</small>
          <div className="pds-figure">
            <strong>{dossier.heroGp}</strong>
            <div className="pds-units"><span>GP</span></div>
          </div>
        </div>
      </section>

      <div className="tds-moves" data-testid="team-moves">
        <div><b>{dossier.trades}</b><span>Trades</span></div>
        <div><b>{dossier.adds}</b><span>Adds</span></div>
        <div><b>{dossier.drops}</b><span>Drops</span></div>
      </div>

      {dossier.current.length > 0 && (
        <div className="tds-places" data-testid="team-places">
          {dossier.current.map((row) => (
            <div key={row.cat} className={`tds-place tds-place--${row.tone}`}>
              <b>{row.cat}</b>
              <strong>{row.points == null ? '—' : formatPoints(row.points)}</strong>
            </div>
          ))}
        </div>
      )}

      {dossier.roster.length > 0 && (
        <>
          <Section title="Roster" note="Green drafted · yellow trade · blue free agent" />
          <div
            className="tds-roster"
            data-testid="team-roster"
            style={{ gridTemplateRows: `repeat(${Math.min(4, dossier.roster.length)}, auto)` }}
          >
            {dossier.roster.map((player) => (
              <div key={`${player.playerId ?? player.name}`} className="tds-player">
                <span className="tds-rank">
                  {player.rank == null ? '—' : `#${player.rank}`}
                  <i>{player.z == null ? '' : signedDossierZ(player.z)}</i>
                </span>
                {player.playerId != null
                  ? <img className="tds-shot" src={headshot(player.playerId)} alt="" />
                  : <span className="tds-shot" />}
                <span>
                  <span className="tds-name">
                    <span className="tds-name-text">{player.name}</span>
                    <OriginDot origin={player.origin} />
                  </span>
                  <span className="tds-pos">
                    {player.nba ? <img className="tds-logo" src={nbaTeamLogoUrl(player.nba, 64)} alt="" /> : null}
                    {player.positions}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {dossier.slots.length > 0 && (
        <>
          <Section title="Slot usage" note="Games used of the cap" />
          <div className="tds-slots" data-testid="team-slots">
            {dossier.slots.map((slot) => (
              <div key={slot.slot} className="tds-slot">
                <header>
                  <b>{slot.slot}</b>
                  <span>{slot.remaining} left</span>
                </header>
                <div className="tds-track">
                  <b style={{ width: `${slot.cap > 0 ? Math.min(100, (slot.used / slot.cap) * 100) : 0}%` }} />
                </div>
                <p>{slot.used} / {slot.cap}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {charts.length > 0 && (
        <>
          <Section title="Through the season" note="Roto points · rank has 1st at the top" />
          <div className="pds-minis" data-testid="team-charts">
            {charts.map((chart) => <Spark key={chart.label} chart={chart} teamCount={dossier.teamCount} />)}
          </div>
        </>
      )}

      <footer className="drc-foot pds-foot">
        <span>Averages standings · per game</span>
        <span>{`/team/${dossier.teamId}`}</span>
      </footer>
    </div>
  )
}

export function TeamDossierLoadingCard({ fontCss }: { dark: boolean; fontCss?: string }) {
  return (
    <div className="share-card share-card--recap share-card--player share-card--team">
      {fontCss && <style>{fontCss}</style>}
      <div className="pds-kicker" style={{ padding: '28px 44px 0' }}>Fantasy League · Team Report</div>
      <div className="drc-loading">Loading team report</div>
    </div>
  )
}
