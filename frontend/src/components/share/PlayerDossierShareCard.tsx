import type { PlayerDossier, DossierGamePoint } from './playerDossierPayload'
import { signedDossierZ } from './playerDossierPayload'
import { zScoreHeatColor } from '../../utils/colorUtils'
import './DailyRecapShareCard.css'
import './PlayerDossierShareCard.css'

const Z_CAP = 2.5

interface PlayerDossierShareCardProps {
  dark: boolean
  dossier: PlayerDossier
  fontCss?: string
}

/** ESPN's full PNG is a cutout. The combiner flattens it onto a colored box. */
function headshot(id: string): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

function ZBar({ z }: { z: number | null }) {
  if (z == null) return <div className="pds-zbar" />
  const width = (Math.min(Math.abs(z), Z_CAP) / Z_CAP) * 50
  const positive = z >= 0
  return (
    <div className="pds-zbar" aria-hidden="true">
      <i />
      <b
        className={positive ? 'pds-up' : 'pds-down'}
        style={{
          width: `${width}%`,
          background: positive ? '#4ade80' : '#ef4444',
          ...(positive ? { left: '50%' } : { right: '50%' }),
        }}
      />
    </div>
  )
}

function FormChart({ games, seasonZ }: { games: DossierGamePoint[]; seasonZ: number | null }) {
  const gutter = 118
  const plotW = 1280
  const w = gutter + plotW
  const h = 210
  const minZ = -2
  const maxZ = 3
  const slot = plotW / Math.max(games.length, 1)
  const xOf = (index: number) => gutter + slot * index + slot / 2
  const yOf = (z: number) => {
    const clamped = Math.min(maxZ, Math.max(minZ, z))
    return 28 + ((maxZ - clamped) / (maxZ - minZ)) * (h - 78)
  }
  const seasonY = seasonZ == null ? null : yOf(seasonZ)
  const line = games.map((game, index) => `${xOf(index)},${yOf(game.z)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Last 15 games, per-game z-score, with the season z as a dashed baseline">
      {seasonY != null && seasonZ != null && (
        <>
          <line x1={gutter} y1={seasonY} x2={w} y2={seasonY} stroke="#9ca3af" strokeWidth={1.5} strokeDasharray="8 7" opacity={0.55} />
          <text x={gutter - 10} y={seasonY + 4} textAnchor="end" fill="#9ca3af" fontSize={13} opacity={0.85}>
            {`season ${signedDossierZ(seasonZ, 1)}`}
          </text>
        </>
      )}
      {games.length > 1 && <polyline points={line} fill="none" stroke="#60a5fa" strokeWidth={3} />}
      {games.map((game, index) => {
        const x = xOf(index)
        const y = yOf(game.z)
        const up = game.z >= 0
        return (
          <g key={`${game.date}-${index}`}>
            <circle cx={x} cy={y} r={5} fill={up ? '#4ade80' : '#ef4444'} />
            <text x={x} y={y - 12} textAnchor="middle" fill={up ? '#4ade80' : '#ef4444'} fontSize={16} fontWeight={800}>
              {signedDossierZ(game.z, 1)}
            </text>
          </g>
        )
      })}
      <text x={gutter} y={h - 8} fill="#9ca3af" fontSize={13}>Game z-score versus the season pool · oldest to newest</text>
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
  return (
    <div className="share-card share-card--recap share-card--player">
      {fontCss && <style>{fontCss}</style>}
      <header className="pds-mast">
        <div>
          <div className="pds-kicker">Fantasy league · Player report</div>
          <div className="pds-title">
            {dossier.nameLead}{dossier.nameTail ? <> <span>{dossier.nameTail}</span></> : null}
          </div>
          <div className="pds-meta">
            {dossier.teamLine}
            {dossier.rosterLabel ? <b>{dossier.rosterLabel}</b> : null}
          </div>
        </div>
        <img className="pds-shot" src={headshot(dossier.playerId)} alt="" />
      </header>
      <div className="pds-rule" />

      <div className="pds-hero">
        <div>
          <small>Season rank</small>
          <strong>{dossier.heroRank}</strong>
          <em>{dossier.heroRankSub}</em>
        </div>
        <div>
          <small>Z-score</small>
          <strong className="pds-z">{dossier.heroZ}</strong>
          <em>per game · equal weights</em>
        </div>
        <div className="pds-hero-ink">
          <small>Games</small>
          <strong>{dossier.heroGp}</strong>
          <em>{dossier.heroMpg}</em>
        </div>
      </div>

      {dossier.tiles.length > 0 && (
        <>
          <Section title="Season categories" note="Per game · league rank · z vs pool" />
          <div className="pds-tiles">
            {dossier.tiles.map((tile) => (
              <div key={tile.cat} className="pds-tile">
                <header>
                  <b>{tile.cat}</b>
                  <span>{tile.rank == null ? '—' : `#${tile.rank}`}</span>
                </header>
                <p>
                  <strong>{tile.value}</strong>
                  <b className={tile.z != null && tile.z < 0 ? 'pds-down' : 'pds-up'}>
                    {tile.z == null ? '—' : signedDossierZ(tile.z)}
                  </b>
                </p>
                <ZBar z={tile.z} />
              </div>
            ))}
          </div>
        </>
      )}

      {dossier.windows.length > 0 && (
        <>
          <Section title="Windows" note="Rank and z for the period · color follows that stat's z-score" />
          <div className="pds-windows" data-testid="player-windows">
            <div className="pds-win-head">
              <span />
              {dossier.periods.map((period) => (
                <div key={period.key}>
                  <small className={period.best ? 'pds-up' : undefined}>{period.label.toUpperCase()}</small>
                  <strong className={period.best ? 'pds-up' : undefined}>{period.rank == null ? '—' : `#${period.rank}`}</strong>
                  <em>{period.totalZ == null ? 'Z —' : `Z ${signedDossierZ(period.totalZ)}`}</em>
                </div>
              ))}
            </div>
            {dossier.windows.map((row) => (
              <div key={row.cat} className="pds-win-row">
                <b>{row.cat}</b>
                {row.cells.map((cell, index) => (
                  <span key={index} style={{ color: cell.z == null ? undefined : zScoreHeatColor(cell.z) }}>
                    {cell.value}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {dossier.games.length > 0 && (
        <>
          <Section title="Last 15 games" note="Per-game z-score vs the season pool" />
          <div className="pds-chart" data-testid="player-form">
            <FormChart games={dossier.games} seasonZ={dossier.periods.find((period) => period.key === 'season')?.totalZ ?? null} />
          </div>
        </>
      )}

      <footer className="pds-foot">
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
      <div className="pds-kicker" style={{ padding: '28px 44px 0' }}>Fantasy league · Player report</div>
      <div className="drc-loading">Loading player report</div>
    </div>
  )
}
