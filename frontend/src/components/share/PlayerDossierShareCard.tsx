import { weightsNote } from '../../utils/categoryWeights'
import { useState, type CSSProperties } from 'react'
import type { DossierGamePoint, DossierPeriodHeader, DossierTrend, PlayerDossier } from './playerDossierPayload'
import { signedDossierZ, TREND_GAMES, trendLegs } from './playerDossierPayload'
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

/** The window cell's wash: its z as a tint, so a row reads at a glance. */
function heatWash(z: number | null): CSSProperties {
  if (z == null) return {}
  const strength = Math.min(Math.abs(z), Z_CAP) / Z_CAP
  const rgb = z >= 0 ? '74, 222, 128' : '239, 68, 68'
  return { color: zScoreHeatColor(z), background: `rgba(${rgb}, ${(0.04 + strength * 0.2).toFixed(3)})` }
}

function PeriodHead({ period }: { period: DossierPeriodHeader }) {
  return (
    <div>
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

/** A color a fantasy team, in the order he reached them. None is green, red or
 * the line's blue: those already mean something on the poster. */
const OWNER_COLORS = ['#fbbf24', '#a78bfa', '#22d3ee', '#f472b6', '#fb923c', '#2dd4bf', '#818cf8', '#e879f9', '#facc15', '#38bdf8']
const FREE_AGENT = '#4b5563'
/** The light vertical rule where he changed hands. */
const MOVE_COLOR = '#9ca3af'

type OwnerColor = (abbr: string | null) => string

/** Runs of consecutive games held by the same team: [first index, last index, team]. */
function ownerRuns(owners: (string | null)[]): [number, number, string | null][] {
  const runs: [number, number, string | null][] = []
  owners.forEach((owner, index) => {
    const run = runs[runs.length - 1]
    if (run && run[2] === owner) run[1] = index
    else runs.push([index, index, owner])
  })
  return runs
}

/** The games at which he changed hands: traded to another fantasy team, picked
 * up from free agency or dropped to it. */
function moveGames(owners: (string | null)[]): number[] {
  return owners.flatMap((owner, index) => (index > 0 && owner !== owners[index - 1] ? [index] : []))
}

const LINEUP_LABEL = { started: 'Started', bench: 'Bench', ir: 'IR' } as const

/** The recap's lineup light, drawn: a lit green dot for a night in his fantasy
 * team's lineup, a hollow ring for the bench, amber for the injured list. */
function LineupLight({ lineup, cx, cy }: { lineup: 'started' | 'bench' | 'ir'; cx: number; cy: number }) {
  if (lineup === 'bench') return <circle className="pds-light pds-light--bench" cx={cx} cy={cy} r={5} fill="none" stroke="#9ca3af" strokeWidth={2} />
  const color = lineup === 'started' ? '#34d399' : '#fbbf24'
  return (
    <g className={`pds-light pds-light--${lineup}`}>
      {lineup === 'started' && <circle cx={cx} cy={cy} r={9.5} fill={color} opacity={0.28} />}
      <circle cx={cx} cy={cy} r={5.5} fill={color} />
    </g>
  )
}

function FormChart({ games, seasonZ, colorOf }: { games: DossierGamePoint[]; seasonZ: number | null; colorOf: OwnerColor | null }) {
  const gutter = 56
  const plotW = 1150
  const w = gutter + plotW + 106
  const top = 34
  const plotH = 236
  // Under the dates: a row of lineup lights, then the ownership band and its names.
  const lights = colorOf && games.some((game) => game.lineup) ? 24 : 0
  const band = colorOf ? 40 + lights : 0
  const h = top + plotH + 86 + band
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
      {colorOf && (
        <g className="pds-moves">
          {moveGames(games.map((game) => game.owner)).map((from) => (
            <line key={from} x1={xOf(from) - slot / 2} x2={xOf(from) - slot / 2} y1={top - 10} y2={top + plotH + 84 + lights} stroke={MOVE_COLOR} strokeWidth={2} strokeDasharray="5 5" />
          ))}
        </g>
      )}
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
      {lights > 0 && (
        <g className="pds-lights">
          {games.map((game, index) => (game.lineup ? <LineupLight key={index} lineup={game.lineup} cx={xOf(index)} cy={top + plotH + 90} /> : null))}
          {(['started', 'bench', 'ir'] as const).filter((lineup) => games.some((game) => game.lineup === lineup)).map((lineup, index) => (
            <g key={lineup}>
              <LineupLight lineup={lineup} cx={gutter + plotW + 18} cy={top + plotH + 46 + index * 22} />
              <text x={gutter + plotW + 30} y={top + plotH + 51 + index * 22} fill="#9ca3af" fontSize={15} fontWeight={700}>{LINEUP_LABEL[lineup]}</text>
            </g>
          ))}
        </g>
      )}
      {colorOf && (
        <g className="pds-owners">
          {ownerRuns(games.map((game) => game.owner)).map(([from, to, owner]) => {
            const left = xOf(from) - slot / 2 + 3
            const width = slot * (to - from + 1) - 6
            return (
              <g key={from}>
                <rect x={left} y={top + plotH + 86 + lights} width={width} height={8} fill={colorOf(owner)} />
                <text x={left + width / 2} y={top + plotH + 86 + lights + 30} textAnchor="middle" fill={owner ? colorOf(owner) : '#9ca3af'} fontSize={17} fontWeight={700}>
                  {owner ?? 'FA'}
                </text>
              </g>
            )
          })}
        </g>
      )}
    </svg>
  )
}

/** One stat over his season, in its own units: the
 * line is his moving average over a short run of games, drawn like a ticker
 * (green where it rises, red where it falls, by leg: see trendLegs), the solid baseline the league's average for
 * it, green where he is above it and red where he is below. The axis runs
 * over his own range (the baseline included), opened to whole numbers. */
/** A ticker's colors for a leg of the line: green rising, red falling, grey when it holds. */
const LEG_COLOR: Record<1 | -1 | 0, string> = { 1: UP, [-1]: DOWN, 0: '#9ca3af' }
/** The line through his first games, before a full run of games stands behind a point. */
const WARM_COLOR = '#6b7280'

function MiniTrend({ trend, owners, colorOf }: { trend: DossierTrend; owners: (string | null)[] | null; colorOf: OwnerColor | null }) {
  const w = 230
  const h = 96
  const pad = 9
  const axis = 34
  const all = trend.league == null ? trend.values : [...trend.values, trend.league]
  const lo = Math.floor(Math.min(...all))
  const hi = Math.max(Math.ceil(Math.max(...all)), lo + 1)
  const span = hi - lo
  // A point a game, so the ownership band under the line is a slot a game too. A stat
  // that skipped games (no attempts, no usage) does not line up with them: no band.
  const band = owners && colorOf && owners.length === trend.values.length ? owners : null
  const step = (w - axis - pad) / Math.max(trend.values.length - 1, 1)
  const x = (index: number) => axis + step * index
  const y = (value: number) => pad + ((hi - value) / span) * (h - pad * 2)
  const point = (value: number, index: number) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`
  const last = trend.values.length - 1
  const base = trend.league == null ? null : y(trend.league)
  const id = `pds-clip-${trend.cat.replace(/[^a-z0-9]/gi, '')}`
  // His first games average fewer than TREND_GAMES games, so they jump around:
  // that stretch is drawn in grey, with no green or red on the line or under it,
  // and the legs are read from where the full run begins.
  const warm = Math.min(TREND_GAMES - 1, last)
  const settled = trend.values.slice(warm).map((value, index) => point(value, warm + index)).join(' ')
  const legs = trendLegs(trend.values.slice(warm)).map((leg) => ({ ...leg, from: leg.from + warm, to: leg.to + warm }))
  const delta = trend.delta
  const moved = delta != null && Math.abs(delta) >= 0.05
  // The range's ends, unless one would sit on the league's label.
  const ends = [hi, lo].filter((value) => base == null || Math.abs(y(value) - base) > 13)
  return (
    <div className="pds-mini">
      <header><b>{trend.cat}</b><strong style={trend.z == null ? undefined : { color: zScoreHeatColor(trend.z) }}>{trend.recent}</strong></header>
      <svg viewBox={`0 0 ${w} ${h + (band ? 28 : 0)}`} aria-hidden="true">
        <g className="pds-axis">
          {ends.map((value) => (
            <g key={value}>
              <line x1={axis} x2={w} y1={y(value)} y2={y(value)} stroke="#374151" strokeWidth={1} />
              <text x={axis - 7} y={y(value) + 5} textAnchor="end" fill="#9ca3af" fontSize={14} fontWeight={600}>{value}</text>
            </g>
          ))}
        </g>
        {band && (
          <g className="pds-moves">
            {moveGames(band).map((from) => (
              <line key={from} x1={axis + step * (from - 0.5)} x2={axis + step * (from - 0.5)} y1={pad - 4} y2={h + 2} stroke={MOVE_COLOR} strokeWidth={1.5} strokeDasharray="3 3" />
            ))}
          </g>
        )}
        {base != null && trend.league != null && (
          <>
            <defs>
              <clipPath id={`${id}-up`}><rect x={0} y={0} width={w} height={base} /></clipPath>
              <clipPath id={`${id}-down`}><rect x={0} y={base} width={w} height={h - base} /></clipPath>
            </defs>
            {warm < last && (
              <>
                <polygon points={`${x(warm)},${base.toFixed(1)} ${settled} ${x(last)},${base.toFixed(1)}`} fill={UP} opacity={0.2} clipPath={`url(#${id}-up)`} />
                <polygon points={`${x(warm)},${base.toFixed(1)} ${settled} ${x(last)},${base.toFixed(1)}`} fill={DOWN} opacity={0.26} clipPath={`url(#${id}-down)`} />
              </>
            )}
            <line className="pds-league" x1={axis} x2={w} y1={base} y2={base} stroke="#f3f4f6" strokeWidth={1.5} />
            <text className="pds-league-mark" x={axis - 7} y={base + 5} textAnchor="end" fill="#f3f4f6" fontSize={14} fontWeight={700}>{trend.league.toFixed(1)}</text>
          </>
        )}
        <g className="pds-run" fill="none" strokeWidth={trend.values.length > 30 ? 2.2 : 3} strokeLinecap="round" strokeLinejoin="round">
          {warm > 0 && (
            <polyline className="pds-warm" points={trend.values.slice(0, warm + 1).map(point).join(' ')} stroke={WARM_COLOR} strokeWidth={2} />
          )}
          {legs.map((leg) => (
            <polyline
              key={leg.from}
              points={trend.values.slice(leg.from, leg.to + 1).map((value, index) => point(value, leg.from + index)).join(' ')}
              stroke={LEG_COLOR[leg.dir]}
            />
          ))}
        </g>
        <circle cx={x(last)} cy={y(trend.values[last])} r={5} fill={legs.length ? LEG_COLOR[legs[legs.length - 1].dir] : WARM_COLOR} stroke="#1a2436" strokeWidth={2} />
        {band && colorOf && (
          <g className="pds-owners">
            {ownerRuns(band).map(([from, to, owner]) => {
              // A game's slot runs half a step either side of it; the season's ends stop at the plot.
              const left = Math.max(axis, axis + step * (from - 0.5))
              const right = Math.min(axis + step * (band.length - 1), axis + step * (to + 0.5))
              const width = Math.max(right - left - 1.5, 1)
              return (
                <g key={from}>
                  <rect x={left + 0.75} y={h + 4} width={width} height={7} fill={colorOf(owner)} />
                  {width >= 20 && (
                    <text x={left + 0.75 + width / 2} y={h + 24} textAnchor="middle" fill={owner ? colorOf(owner) : '#9ca3af'} fontSize={11.5} fontWeight={700}>
                      {owner ?? 'FA'}
                    </text>
                  )}
                </g>
              )
            })}
          </g>
        )}
      </svg>
      <footer>
        <span>{trend.league == null ? 'No league average' : `League ${trend.league.toFixed(1)}${trend.percent ? '%' : ''}`}</span>
        {moved && <em className={delta < 0 ? 'pds-down' : 'pds-up'}>{signedDossierZ(delta, 1)}</em>}
      </footer>
    </div>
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
  const surname = dossier.nameTail || dossier.nameLead
  // The ownership band shows only for a player a fantasy team has held this season.
  const colorOf: OwnerColor | null = dossier.ownerTeams.length
    ? (abbr) => (abbr ? OWNER_COLORS[dossier.ownerTeams.findIndex((team) => team.abbr === abbr) % OWNER_COLORS.length] ?? FREE_AGENT : FREE_AGENT)
    : null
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
            <div className="pds-units"><span>Per game</span><span>{dossier.weights ? 'My weights' : 'Equal weights'}</span></div>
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

      {dossier.periods.length > 0 && (
        <>
          <Section title="Windows" note="Rank, z and games played for the period · color follows the stat's z · FG/FT made/att per game" />
          <div className="pds-windows" data-testid="player-windows">
            <div className="pds-win-head">
              <span />
              {dossier.periods.map((period) => <PeriodHead key={period.key} period={period} />)}
            </div>
            {dossier.windows.map((row) => (
              <div key={row.cat} className="pds-win-row">
                <b>{row.cat}</b>
                {row.cells.map((cell, index) => (
                  <span key={index} className={cell.detail ? 'pds-win-split' : undefined} style={heatWash(cell.z)}>
                    {cell.value}
                    {cell.detail && <small className="pds-win-detail">{cell.detail}</small>}
                  </span>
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
            <FormChart games={dossier.games} seasonZ={dossier.periods.find((period) => period.key === 'season')?.totalZ ?? null} colorOf={colorOf} />
          </div>
        </>
      )}

      {dossier.trends.length > 0 && (
        <>
          <Section
            title="Season per night"
            note={`${dossier.seasonRange} · ${dossier.seasonGames} games · ${TREND_GAMES}-game moving average · big number: season average`}
          />
          <div className="pds-legend" data-testid="player-trends-legend">
            <span><i className="pds-key pds-key--league" />League average</span>
            <span><i className="pds-key pds-key--up" />Above it</span>
            <span><i className="pds-key pds-key--down" />Below it</span>
            <span><i className="pds-key pds-key--rise" /><i className="pds-key pds-key--fall" />Line: rising, falling</span>
            <span><i className="pds-key pds-key--warm" />First {TREND_GAMES - 1} games</span>
            <span data-testid="player-scale">
              Number color: season z
              <i className="pds-scale" style={{ background: `linear-gradient(90deg, ${[-Z_CAP, -Z_CAP / 2, 0, Z_CAP / 2, Z_CAP].map((z) => zScoreHeatColor(z)).join(', ')})` }} />
              <em>{`${signedDossierZ(-Z_CAP, 1)} to ${signedDossierZ(Z_CAP, 1)}`}</em>
            </span>
          </div>
          {colorOf && (
            <div className="pds-legend pds-legend--owners" data-testid="player-owners">
              <span>Bar under each chart: his fantasy team at every game · dotted line: he changed hands</span>
              {dossier.ownerTeams.map((team) => (
                <span key={team.abbr}><i className="pds-key pds-key--owner" style={{ background: colorOf(team.abbr) }} />{team.name}</span>
              ))}
              {dossier.owners.includes(null) && <span><i className="pds-key pds-key--owner" style={{ background: FREE_AGENT }} />Free agent</span>}
            </div>
          )}
          <div className="pds-minis" data-testid="player-trends" style={{ gridTemplateColumns: `repeat(${dossier.trends.length > 6 ? Math.ceil(dossier.trends.length / 2) : dossier.trends.length}, minmax(0, 1fr))` }}>
            {dossier.trends.map((trend) => <MiniTrend key={trend.cat} trend={trend} owners={dossier.owners} colorOf={colorOf} />)}
          </div>
        </>
      )}

      <footer className="drc-foot pds-foot">
        <span>{`/player/${dossier.playerId}`}</span>
        <span>{weightsNote(dossier.weights)}</span>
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
