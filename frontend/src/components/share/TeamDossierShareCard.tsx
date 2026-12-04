import type { RosterOrigin, TeamDossier, TeamSpark } from './teamDossierPayload'
import { placeHeatColor } from './teamDossierPayload'
import { signedDossierZ, trendLegs } from './playerDossierPayload'
import { formatPoints, rotoPlace } from './shareCardFormat'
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

/** A small red hospital cross: the player sits in the IR slot. */
function IrMark() {
  return (
    <svg className="tds-ir" viewBox="0 0 16 16" role="img" aria-label="On IR">
      <rect x="0.5" y="0.5" width="15" height="15" rx="3" fill="#ffffff" />
      <path d="M6 2.5h4v3.5h3.5v4H10v3.5H6V10H2.5V6H6z" fill="#ef4444" />
    </svg>
  )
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

const UP = '#4ade80'
const DOWN = '#ef4444'
const LEG_COLOR = { 1: UP, [-1]: DOWN, 0: '#9ca3af' } as const
/** How far back the chart's change looks: two weeks of standings days. */
const CHANGE_DAYS = 14

/** Roto points on the analytics heatmap: a full score is bold green, none is dark red. */
function pointsHeatColor(points: number, teamCount: number): string {
  const t = teamCount <= 0 ? 0.5 : Math.max(0, Math.min(1, points / teamCount))
  return getHeatmapColor(t, false)
}

function fmtTick(value: number, rankChart: boolean): string {
  return rankChart ? `#${formatPoints(value)}` : formatPoints(value)
}

/** One standings line through the season, drawn like the player poster's
 * charts: an axis over its own range, the league's middle as the baseline
 * (green above it, red below), the line green where it climbs and red where
 * it slips. The rank chart runs with 1st at the top. */
function TeamTrend({ chart, teamCount, categoryCount }: { chart: TeamSpark; teamCount: number; categoryCount: number }) {
  const values = chart.values
  const w = 230
  const h = 96
  const pad = 9
  const axis = 34
  const last = values.length - 1
  const current = values[last]
  const shown = fmtTick(current, chart.rankChart)
  const color = chart.rankChart
    ? placeHeatColor(Math.max(1, Math.round(current)), teamCount)
    : pointsHeatColor(current / (chart.label === 'Total' ? Math.max(categoryCount, 1) : 1), teamCount)
  const all = [...values, chart.middle]
  const lo = Math.floor(Math.min(...all))
  const hi = Math.max(Math.ceil(Math.max(...all)), lo + 1)
  const span = hi - lo
  const step = (w - axis - pad) / Math.max(last, 1)
  const x = (index: number) => axis + step * index
  // Better is up: more points, or a rank nearer 1st.
  const y = (value: number) => chart.rankChart
    ? pad + ((value - lo) / span) * (h - pad * 2)
    : pad + ((hi - value) / span) * (h - pad * 2)
  const point = (value: number, index: number) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`
  const base = y(chart.middle)
  const line = values.map(point).join(' ')
  const legs = trendLegs(values).map((leg) => ({
    ...leg,
    // Rank counts down toward 1st, so a falling rank number is the climb.
    dir: chart.rankChart && leg.dir !== 0 ? (leg.dir === 1 ? -1 : 1) as 1 | -1 : leg.dir,
  }))
  const back = values[Math.max(0, last - CHANGE_DAYS)]
  const raw = current - back
  const change = chart.rankChart ? -raw : raw
  const moved = last > 0 && Math.abs(raw) >= 0.05
  const ends = [hi, lo].filter((value) => Math.abs(y(value) - base) > 13)
  const id = `tds-clip-${chart.label.replace(/[^a-z0-9]/gi, '')}`
  return (
    <div className="pds-mini">
      <header><b>{chart.label}</b><strong style={{ color }}>{shown}</strong></header>
      <svg viewBox={`0 0 ${w} ${h}`} aria-label={`${chart.label} through the season`}>
        <g className="pds-axis">
          {ends.map((value) => (
            <g key={value}>
              <line x1={axis} x2={w} y1={y(value)} y2={y(value)} stroke="#374151" strokeWidth={1} />
              <text x={axis - 7} y={y(value) + 5} textAnchor="end" fill="#9ca3af" fontSize={14} fontWeight={600}>{fmtTick(value, chart.rankChart)}</text>
            </g>
          ))}
        </g>
        <defs>
          <clipPath id={`${id}-up`}><rect x={0} y={0} width={w} height={base} /></clipPath>
          <clipPath id={`${id}-down`}><rect x={0} y={base} width={w} height={h - base} /></clipPath>
        </defs>
        {last > 0 && (
          <>
            <polygon points={`${x(0)},${base.toFixed(1)} ${line} ${x(last)},${base.toFixed(1)}`} fill={UP} opacity={0.2} clipPath={`url(#${id}-up)`} />
            <polygon points={`${x(0)},${base.toFixed(1)} ${line} ${x(last)},${base.toFixed(1)}`} fill={DOWN} opacity={0.26} clipPath={`url(#${id}-down)`} />
          </>
        )}
        <line x1={axis} x2={w} y1={base} y2={base} stroke="#f3f4f6" strokeWidth={1.5} />
        <text x={axis - 7} y={base + 5} textAnchor="end" fill="#f3f4f6" fontSize={14} fontWeight={700}>{formatPoints(chart.middle)}</text>
        <g fill="none" strokeWidth={values.length > 30 ? 2.2 : 3} strokeLinecap="round" strokeLinejoin="round">
          {legs.map((leg) => (
            <polyline
              key={leg.from}
              points={values.slice(leg.from, leg.to + 1).map((value, index) => point(value, leg.from + index)).join(' ')}
              stroke={LEG_COLOR[leg.dir]}
            />
          ))}
        </g>
        <circle cx={x(last)} cy={y(current)} r={5} fill={legs.length ? LEG_COLOR[legs[legs.length - 1].dir] : '#9ca3af'} stroke="#1a2436" strokeWidth={2} />
      </svg>
      <footer>
        <span>{chart.firstDate} – {chart.lastDate}</span>
        {moved && <em className={change < 0 ? 'pds-down' : 'pds-up'}>{`${change > 0 ? '+' : '−'}${formatPoints(Math.abs(raw))}`}</em>}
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
            <span>Season averages standings</span>
            {dossier.liveLabel ? <b>{dossier.liveLabel}</b> : null}
          </div>
        </div>
        <div className="tds-asof">Through {dossier.through ?? dossier.asOf}</div>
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
        <>
          <Section title="Categories" note={`Per-game average · roto points of ${dossier.teamCount} · color follows the league place`} />
          <div className="tds-places" data-testid="team-places">
            {dossier.current.map((row) => {
              const color = row.points == null ? undefined : placeHeatColor(rotoPlace(row.points, dossier.teamCount), dossier.teamCount)
              return (
                <div key={row.cat} className="tds-place" style={color ? { borderTopColor: color } : undefined}>
                  <b>{row.cat}</b>
                  <strong style={color ? { color } : undefined}>{row.points == null ? '—' : formatPoints(row.points)}</strong>
                  <span>{row.value ?? '—'}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      {dossier.roster.length > 0 && (
        <>
          <Section title="Roster" note="Season rank and z among all players" />
          <div className="pds-legend" data-testid="team-roster-legend">
            <span><i className="tds-dot tds-dot--draft" />Drafted</span>
            <span><i className="tds-dot tds-dot--trade" />Traded for</span>
            <span><i className="tds-dot tds-dot--pickup" />Free agent pickup</span>
            {dossier.roster.some((player) => player.ir) && <span><IrMark />Injured reserve</span>}
          </div>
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
                <span className="tds-shot-box">
                  {player.playerId != null
                    ? <img className="tds-shot" src={headshot(player.playerId)} alt="" />
                    : <span className="tds-shot" />}
                  {player.ir && <IrMark />}
                </span>
                <span>
                  <span className="tds-name">
                    <span className={`tds-name-text${player.name.length > 16 ? ' tds-name-text--long' : ''}`}>{player.name}</span>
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
          <Section title="Slot usage" note="Games used of the season cap" />
          <div className="tds-slots" data-testid="team-slots" style={{ gridTemplateColumns: `repeat(${dossier.slots.length}, minmax(0, 1fr))` }}>
            {dossier.slots.map((slot) => (
              <div key={slot.slot} className="tds-slot">
                <header>
                  <b>{slot.slot}</b>
                  <span>{slot.used}<em>/{slot.cap}</em></span>
                </header>
                <div className="tds-track">
                  <b style={{ width: `${slot.cap > 0 ? Math.min(100, (slot.used / slot.cap) * 100) : 0}%` }} />
                </div>
                <p>{slot.remaining} left</p>
              </div>
            ))}
          </div>
        </>
      )}

      {charts.length > 0 && (
        <>
          <Section
            title="Through the season"
            note={`${charts[0].firstDate} – ${charts[0].lastDate} · roto points by day · rank has 1st at the top · change: last ${CHANGE_DAYS} days`}
          />
          <div className="pds-legend" data-testid="team-charts-legend">
            <span><i className="pds-key pds-key--league" />League middle</span>
            <span><i className="pds-key pds-key--up" />Above it</span>
            <span><i className="pds-key pds-key--down" />Below it</span>
            <span><i className="pds-key pds-key--rise" /><i className="pds-key pds-key--fall" />Line: climbing, slipping</span>
          </div>
          <div className="pds-minis" data-testid="team-charts">
            {charts.map((chart) => <TeamTrend key={chart.label} chart={chart} teamCount={dossier.teamCount} categoryCount={dossier.categories.length} />)}
          </div>
        </>
      )}

      <footer className="drc-foot pds-foot">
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
