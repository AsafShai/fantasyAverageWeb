import { useState } from 'react'
import type { DossierCatTile, DossierGamePoint, DossierPeriodHeader, DossierTrend, PlayerDossier } from './playerDossierPayload'
import { ROLLING_GAMES, signedDossierZ } from './playerDossierPayload'
import './DailyRecapShareCard.css'
import './PlayerDossierShareCard.css'

const Z_CAP = 2.5
const UP = '#4ade80'
const DOWN = '#ef4444'

interface PlayerDossierShareCardProps {
  dark: boolean
  dossier: PlayerDossier
  fontCss?: string
}

/** ESPN's full PNG is a cutout with a clear ground. */
function headshot(id: string): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

function initials(dossier: PlayerDossier): string {
  return [dossier.nameLead, dossier.nameTail].map((part) => part.trim().charAt(0)).join('').toUpperCase()
}

/** The cutout on the poster's own ground. A player with no ESPN photo gets
 * his number (or initials) in its place: a broken image would also fail the
 * export, so it is taken out of the card. */
function Headshot({ dossier }: { dossier: PlayerDossier }) {
  const [failedId, setFailedId] = useState<string | null>(null)
  const missing = failedId === dossier.playerId
  return (
    <div className="pds-shot">
      {missing
        ? <div className="pds-shot-mark" aria-hidden="true">{dossier.jersey || initials(dossier)}</div>
        : <img src={headshot(dossier.playerId)} alt="" onError={() => setFailedId(dossier.playerId)} />}
      {dossier.asOf && <div className="pds-asof">Through {dossier.asOf}</div>}
    </div>
  )
}

function toneClass(z: number | null): string {
  if (z == null) return ''
  return z < 0 ? 'pds-down' : 'pds-up'
}

/** A long surname steps down so it never runs under the photo. */
function nameSize(text: string): number {
  if (text.length > 20) return 76
  if (text.length > 15) return 96
  return 124
}

function ZBar({ z }: { z: number | null }) {
  if (z == null) return <div className="pds-zbar" />
  const width = (Math.min(Math.abs(z), Z_CAP) / Z_CAP) * 50
  const positive = z >= 0
  return (
    <div className="pds-zbar" aria-hidden="true">
      <i />
      <b style={{ width: `${width}%`, ...(positive ? { left: '50%' } : { right: '50%' }) }} />
    </div>
  )
}

function CategoryTile({ tile }: { tile: DossierCatTile }) {
  return (
    <div className={`pds-tile ${toneClass(tile.z)}`}>
      <header>
        <b>{tile.cat}</b>
        <span>{tile.rank == null ? '—' : `#${tile.rank}`}</span>
      </header>
      <strong>{tile.value}</strong>
      <em>{tile.z == null ? '—' : signedDossierZ(tile.z)}</em>
      <ZBar z={tile.z} />
    </div>
  )
}

function PeriodHead({ period }: { period: DossierPeriodHeader }) {
  return (
    <div className={period.best ? 'pds-win-best' : undefined}>
      <small>{period.label.toUpperCase()}</small>
      <strong>{period.rank == null ? '—' : `#${period.rank}`}</strong>
      <p>
        <em>{period.totalZ == null ? 'Z —' : `Z ${signedDossierZ(period.totalZ)}`}</em>
        <span>{period.gp == null ? '— GP' : `${period.gp} GP`}</span>
      </p>
    </div>
  )
}

/** "+2", "0", "−1": an axis tick. */
function tick(value: number): string {
  return value === 0 ? '0' : signedDossierZ(value, 0)
}

function FormChart({ games, seasonZ }: { games: DossierGamePoint[]; seasonZ: number | null }) {
  const gutter = 56
  const plotW = 1150
  const w = gutter + plotW + 106
  const top = 34
  const plotH = 236
  const h = top + plotH + 86
  const values = games.map((game) => game.z)
  const maxZ = Math.min(5, Math.max(3, Math.ceil(Math.max(...values, seasonZ ?? 0))))
  const minZ = Math.max(-4, Math.min(-2, Math.floor(Math.min(...values, seasonZ ?? 0))))
  const slot = plotW / Math.max(games.length, 8)
  const barW = Math.min(slot * 0.62, 58)
  // A short run sits in the middle of the plot, not against its left edge.
  const lead = (plotW - slot * games.length) / 2
  const xOf = (index: number) => gutter + lead + slot * index + slot / 2
  const yOf = (z: number) => top + ((maxZ - Math.min(maxZ, Math.max(minZ, z))) / (maxZ - minZ)) * plotH
  const zeroY = yOf(0)
  const seasonY = seasonZ == null ? null : yOf(seasonZ)
  const ticks = Array.from({ length: maxZ - minZ + 1 }, (_, index) => minZ + index)
  const count = games.length
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Last ${count} games, per-game z-score, with the season z as a dashed baseline`}>
      <g className="pds-axis">
        {ticks.map((value) => (
          <g key={value}>
            <line x1={gutter} x2={gutter + plotW} y1={yOf(value)} y2={yOf(value)} stroke={value === 0 ? '#6b7280' : '#374151'} strokeWidth={value === 0 ? 2 : 1} />
            <text x={gutter - 12} y={yOf(value) + 6} textAnchor="end" fill="#9ca3af" fontSize={17} fontWeight={600}>{tick(value)}</text>
          </g>
        ))}
      </g>
      {seasonY != null && seasonZ != null && (
        <>
          <line x1={gutter} y1={seasonY} x2={gutter + plotW} y2={seasonY} stroke="#60a5fa" strokeWidth={2} strokeDasharray="10 8" />
          <text x={gutter + plotW + 10} y={seasonY + 6} textAnchor="start" fill="#60a5fa" fontSize={18} fontWeight={700}>
            {`season ${signedDossierZ(seasonZ, 1)}`}
          </text>
        </>
      )}
      {games.map((game, index) => {
        const x = xOf(index)
        const y = yOf(game.z)
        const up = game.z >= 0
        const color = up ? UP : DOWN
        const barTop = Math.min(y, zeroY)
        const barH = Math.max(Math.abs(zeroY - y), 3)
        return (
          <g key={`${game.date}-${index}`}>
            <rect x={x - barW / 2} y={barTop} width={barW} height={barH} fill={color} />
            <text x={x} y={up ? barTop - 9 : barTop + barH + 23} textAnchor="middle" fill={color} fontSize={23} fontWeight={700} stroke="#1a2436" strokeWidth={7} paintOrder="stroke" strokeLinejoin="round">
              {signedDossierZ(game.z, 1)}
            </text>
            <text x={x} y={top + plotH + 44} textAnchor="middle" fill="#f3f4f6" fontSize={19} fontWeight={700} className="pds-day">
              {game.label.toUpperCase()}
            </text>
            {game.matchup && (
              <text x={x} y={top + plotH + 68} textAnchor="middle" fill="#9ca3af" fontSize={17} fontWeight={600}>
                {game.matchup}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** One stat over the same games as the chart above.
 * A league category is his z against the league: the solid line is the
 * league's average, green above it and red below, and every category shares
 * one scale, so the tiles compare at a glance. Minutes and usage have no
 * league pool here: they run on his own range, in blue. The dashed line is
 * the same measure over his season. */
function MiniTrend({ trend, domain }: { trend: DossierTrend; domain: [number, number] | null }) {
  const w = 230
  const h = 96
  const pad = 9
  const axis = 30
  const league = trend.kind === 'league' && domain != null
  const own = trend.seasonLevel == null ? trend.values : [...trend.values, trend.seasonLevel]
  // His own range, opened to whole numbers so the axis reads cleanly.
  const [lo, hi] = league ? domain : [Math.floor(Math.min(...own)), Math.max(Math.ceil(Math.max(...own)), Math.floor(Math.min(...own)) + 1)]
  const span = hi - lo
  const step = (w - axis - pad) / Math.max(trend.values.length - 1, 1)
  const x = (index: number) => axis + step * index
  const marks = league ? [...new Set([hi, 0, lo])] : [hi, lo]
  const y = (value: number) => (span === 0 ? h / 2 : pad + ((hi - Math.min(hi, Math.max(lo, value))) / span) * (h - pad * 2))
  const points = trend.values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ')
  const last = trend.values.length - 1
  const base = league ? y(0) : h
  const area = `${x(0)},${base.toFixed(1)} ${points} ${x(last)},${base.toFixed(1)}`
  const id = `pds-clip-${trend.cat.replace(/[^a-z0-9]/gi, '')}`
  const delta = trend.delta
  const moved = delta != null && Math.abs(delta) >= 0.05
  return (
    <div className={`pds-mini pds-mini--${trend.kind}`}>
      <header><b>{trend.cat}</b><strong>{trend.recent}</strong></header>
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <g className="pds-axis">
          {marks.map((value) => (
            <g key={value}>
              {!(league && value === 0) && <line x1={axis} x2={w} y1={y(value)} y2={y(value)} stroke="#374151" strokeWidth={1} />}
              <text x={axis - 7} y={y(value) + 5} textAnchor="end" fill="#9ca3af" fontSize={14} fontWeight={600}>{league ? tick(value) : String(value)}</text>
            </g>
          ))}
        </g>
        {league ? (
          <>
            <defs>
              <clipPath id={`${id}-up`}><rect x={0} y={0} width={w} height={base} /></clipPath>
              <clipPath id={`${id}-down`}><rect x={0} y={base} width={w} height={h - base} /></clipPath>
            </defs>
            <polygon points={area} fill={UP} opacity={0.3} clipPath={`url(#${id}-up)`} />
            <polygon points={area} fill={DOWN} opacity={0.38} clipPath={`url(#${id}-down)`} />
            <line x1={axis} x2={w} y1={base} y2={base} stroke="#6b7280" strokeWidth={1.5} />
          </>
        ) : <polygon points={area} fill="#60a5fa" opacity={0.16} />}
        {trend.seasonLevel != null && (
          <line x1={axis} x2={w} y1={y(trend.seasonLevel)} y2={y(trend.seasonLevel)} stroke="#f3f4f6" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.75} />
        )}
        <polyline points={points} fill="none" stroke={league ? '#f3f4f6' : '#60a5fa'} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last)} cy={y(trend.values[last])} r={4.5} fill={league ? (trend.values[last] < 0 ? DOWN : UP) : '#f3f4f6'} />
      </svg>
      <footer>
        {league
          ? <span className={trend.level < 0 ? 'pds-down' : 'pds-up'}>{`Z ${signedDossierZ(trend.level)}`}</span>
          : <span>{trend.seasonLevel == null ? 'His own range' : `Season ${trend.seasonLevel.toFixed(1)}`}</span>}
        {moved && <em className={delta < 0 ? 'pds-down' : 'pds-up'}>{`${signedDossierZ(delta, league ? 2 : 1)} vs season`}</em>}
      </footer>
    </div>
  )
}

/** One scale for every league category: at least −1 to +3, wider (in whole z) when he goes past it. */
function leagueDomain(trends: DossierTrend[]): [number, number] | null {
  const values = trends.filter((trend) => trend.kind === 'league').flatMap((trend) => [...trend.values, trend.seasonLevel ?? 0])
  if (values.length === 0) return null
  return [Math.max(-4, Math.floor(Math.min(-1, ...values))), Math.min(6, Math.ceil(Math.max(3, ...values)))]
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

export function PlayerDossierShareCard({ dossier, fontCss }: PlayerDossierShareCardProps) {
  const columns = dossier.tiles.length > 10 ? Math.ceil(dossier.tiles.length / 2) : dossier.tiles.length
  const surname = dossier.nameTail || dossier.nameLead
  const domain = leagueDomain(dossier.trends)
  const gameCount = dossier.games.length
  return (
    <div className="share-card share-card--recap share-card--player">
      {fontCss && <style>{fontCss}</style>}
      <header className="pds-mast">
        <div className="pds-id">
          <div className="pds-kicker">Fantasy League · Player Report</div>
          {dossier.nameTail && <div className="pds-first">{dossier.nameLead}</div>}
          <div className="pds-title" style={{ fontSize: nameSize(surname) }}>{surname}</div>
          <div className="pds-meta">
            <span>{dossier.teamLine}</span>
            {dossier.rosterLabel ? <b>{dossier.rosterLabel}</b> : null}
          </div>
        </div>
        <Headshot dossier={dossier} />
      </header>
      <div className="drc-hazard" aria-hidden="true" />

      <section className="pds-hero">
        <div className="pds-hero-rank">
          <small>Season rank</small>
          <div className="pds-figure">
            <strong>{dossier.heroRank}</strong>
            <div className="pds-units">
              <span>{dossier.heroPool}</span>
              {dossier.positionRanks.length > 0 && (
                <p>{dossier.positionRanks.map((rank) => <i key={rank}>{rank}</i>)}</p>
              )}
            </div>
          </div>
        </div>
        <div className="pds-hero-z">
          <small>Z-score</small>
          <div className="pds-figure">
            <strong className={toneClass(dossier.heroZValue)}>{dossier.heroZ}</strong>
            <div className="pds-units"><span>Per game</span><span>Equal weights</span></div>
          </div>
        </div>
        <div className="pds-hero-gp">
          <small>Games</small>
          <div className="pds-figure">
            <strong>{dossier.heroGp}</strong>
            <div className="pds-units"><span>{dossier.heroMpg}</span></div>
          </div>
        </div>
      </section>

      {dossier.tiles.length > 0 && (
        <>
          <Section title="Season categories" note="Per game · league rank · z vs the pool" />
          <div className="pds-tiles" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {dossier.tiles.map((tile) => (
              <CategoryTile key={tile.cat} tile={tile} />
            ))}
          </div>
        </>
      )}

      {dossier.periods.length > 0 && (
        <>
          <Section title="Windows" note="Rank, z and games played for the period" />
          <div className="pds-windows" data-testid="player-windows">
            <div className="pds-win-head">
              {dossier.periods.map((period) => <PeriodHead key={period.key} period={period} />)}
            </div>
          </div>
        </>
      )}

      {gameCount > 0 && (
        <>
          <Section
            title={`Last ${gameCount} ${gameCount === 1 ? 'game' : 'games'}`}
            note={`${dossier.gamesRange} · game z vs the season pool`}
          />
          <div className="pds-chart" data-testid="player-form">
            <FormChart games={dossier.games} seasonZ={dossier.periods.find((period) => period.key === 'season')?.totalZ ?? null} />
          </div>
          {dossier.trends.length > 0 && (
            <>
              <div className="pds-legend" data-testid="player-trends-legend">
                <b>{`The same ${gameCount} games, stat by stat · the big number is his average over them`}</b>
                <p>
                  <span><i className="pds-key pds-key--league" />League average (z 0)</span>
                  <span><i className="pds-key pds-key--season" />His season</span>
                  <span><i className="pds-key pds-key--up" />Above the league</span>
                  <span><i className="pds-key pds-key--down" />Below it</span>
                  <span><i className="pds-key pds-key--own" />Minutes and usage: his own numbers</span>
                  <span>Each point: {ROLLING_GAMES} games</span>
                </p>
              </div>
              <div className="pds-minis" data-testid="player-trends" style={{ gridTemplateColumns: `repeat(${dossier.trends.length > 6 ? Math.ceil(dossier.trends.length / 2) : dossier.trends.length}, minmax(0, 1fr))` }}>
                {dossier.trends.map((trend) => <MiniTrend key={trend.cat} trend={trend} domain={domain} />)}
              </div>
            </>
          )}
        </>
      )}

      <footer className="drc-foot pds-foot">
        <span>Ranks match Player Rankings · per game · equal weights</span>
        <span>{`/player/${dossier.playerId}`}</span>
      </footer>
    </div>
  )
}

export function PlayerDossierLoadingCard({ fontCss }: { dark: boolean; fontCss?: string }) {
  return (
    <div className="share-card share-card--recap share-card--player">
      {fontCss && <style>{fontCss}</style>}
      <div className="pds-kicker" style={{ padding: '32px 44px 12px' }}>Fantasy League · Player Report</div>
      <div className="drc-loading">Loading player report</div>
    </div>
  )
}
