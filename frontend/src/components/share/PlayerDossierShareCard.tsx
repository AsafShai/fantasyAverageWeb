import { useState, type CSSProperties } from 'react'
import type { DossierCatTile, DossierGamePoint, DossierPeriodHeader, PlayerDossier } from './playerDossierPayload'
import { signedDossierZ } from './playerDossierPayload'
import { zScoreHeatColor } from '../../utils/colorUtils'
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

/** ESPN's full PNG is a cutout: it sits on the poster's own gradient tile. */
function headshot(id: string): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

function initials(dossier: PlayerDossier): string {
  return [dossier.nameLead, dossier.nameTail].map((part) => part.trim().charAt(0)).join('').toUpperCase()
}

/** The cutout on the gradient tile, his number (or initials) behind him. A
 * player with no ESPN photo keeps the tile and the mark: a broken image would
 * also fail the export, so it is taken out of the card. */
function Headshot({ dossier }: { dossier: PlayerDossier }) {
  const [failedId, setFailedId] = useState<string | null>(null)
  const missing = failedId === dossier.playerId
  return (
    <div className={`pds-shot${missing ? ' pds-shot--empty' : ''}`}>
      <div className="pds-shot-mark" aria-hidden="true">{dossier.jersey || initials(dossier)}</div>
      {!missing && <img src={headshot(dossier.playerId)} alt="" onError={() => setFailedId(dossier.playerId)} />}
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

/** The window cell's wash: its z as a tint, so a row reads at a glance. */
function heatWash(z: number | null): CSSProperties {
  if (z == null) return {}
  const strength = Math.min(Math.abs(z), Z_CAP) / Z_CAP
  const rgb = z >= 0 ? '74, 222, 128' : '239, 68, 68'
  return { color: zScoreHeatColor(z), background: `rgba(${rgb}, ${(0.04 + strength * 0.2).toFixed(3)})` }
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

/** The strongest and the weakest category, when the two are really apart. */
function standouts(tiles: DossierCatTile[]): { best: string | null; worst: string | null } {
  const scored = tiles.filter((tile) => tile.z != null) as (DossierCatTile & { z: number })[]
  if (scored.length < 3) return { best: null, worst: null }
  const best = scored.reduce((a, b) => (b.z > a.z ? b : a))
  const worst = scored.reduce((a, b) => (b.z < a.z ? b : a))
  return { best: best.z > 0 ? best.cat : null, worst: worst.z < 0 ? worst.cat : null }
}

function CategoryTile({ tile, mark }: { tile: DossierCatTile; mark: 'best' | 'worst' | null }) {
  return (
    <div className={`pds-tile ${toneClass(tile.z)}${mark ? ` pds-tile--${mark}` : ''}`}>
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

function FormChart({ games, seasonZ }: { games: DossierGamePoint[]; seasonZ: number | null }) {
  const gutter = 118
  const plotW = 1194
  const w = gutter + plotW
  const top = 34
  const plotH = 236
  const h = top + plotH + 86
  const values = games.map((game) => game.z)
  const maxZ = Math.min(5, Math.max(2.5, Math.ceil(Math.max(...values, seasonZ ?? 0) * 2) / 2))
  const minZ = Math.max(-4, Math.min(-1.5, Math.floor(Math.min(...values, seasonZ ?? 0) * 2) / 2))
  const slot = plotW / Math.max(games.length, 8)
  const barW = Math.min(slot * 0.62, 58)
  // A short run sits in the middle of the plot, not against its left edge.
  const lead = (plotW - slot * games.length) / 2
  const xOf = (index: number) => gutter + lead + slot * index + slot / 2
  const yOf = (z: number) => top + ((maxZ - Math.min(maxZ, Math.max(minZ, z))) / (maxZ - minZ)) * plotH
  const zeroY = yOf(0)
  const seasonY = seasonZ == null ? null : yOf(seasonZ)
  const count = games.length
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Last ${count} games, per-game z-score, with the season z as a dashed baseline`}>
      <line x1={gutter} y1={zeroY} x2={w} y2={zeroY} stroke="#4b5563" strokeWidth={2} />
      {seasonY != null && seasonZ != null && (
        <>
          <line x1={gutter} y1={seasonY} x2={w} y2={seasonY} stroke="#60a5fa" strokeWidth={2} strokeDasharray="10 8" />
          <text x={gutter - 12} y={seasonY + 6} textAnchor="end" fill="#60a5fa" fontSize={18} fontWeight={700}>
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
  const marks = standouts(dossier.tiles)
  const columns = dossier.tiles.length > 10 ? Math.ceil(dossier.tiles.length / 2) : dossier.tiles.length
  const surname = dossier.nameTail || dossier.nameLead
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
              <CategoryTile
                key={tile.cat}
                tile={tile}
                mark={tile.cat === marks.best ? 'best' : tile.cat === marks.worst ? 'worst' : null}
              />
            ))}
          </div>
        </>
      )}

      {dossier.windows.length > 0 && (
        <>
          <Section title="Windows" note="Rank, z and games played for the period · color follows the stat's z" />
          <div className="pds-windows" data-testid="player-windows">
            <div className="pds-win-head">
              <span />
              {dossier.periods.map((period) => <PeriodHead key={period.key} period={period} />)}
            </div>
            {dossier.windows.map((row) => (
              <div key={row.cat} className="pds-win-row">
                <b>{row.cat}</b>
                {row.cells.map((cell, index) => (
                  <span key={index} style={heatWash(cell.z)}>{cell.value}</span>
                ))}
              </div>
            ))}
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
