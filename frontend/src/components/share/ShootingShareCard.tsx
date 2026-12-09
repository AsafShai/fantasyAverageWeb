// The Shooting tab as a poster: the Player Report's look (dark ground, Anton
// headlines, the hazard rule), the tab's own numbers and words. One look,
// whatever the site theme.
import { useState, type CSSProperties } from 'react'
import { BASKET_Y, CORNER_X, BREAK_Y, DEPTH, RIM_R, SHORT_R, cornerShots, courtY, insideArc, px } from '../shooting/court'
import { fmtDay, fmtPct, signed, vsLeague } from '../shooting/format'
import { sameShots, type ShootingShare, type ShootingTile } from './shootingSharePayload'
import type { ShotZoneKey } from '../../types/api'
import './DailyRecapShareCard.css'
import './PlayerDossierShareCard.css'
import './ShootingShareCard.css'

function headshot(id: string): string {
  return `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`
}

/** The cutout; a player with no ESPN photo gets his initials in its place. */
function Headshot({ share }: { share: ShootingShare }) {
  const [failedId, setFailedId] = useState<string | null>(null)
  const initials = [share.nameLead, share.nameTail].map(p => p.trim().charAt(0)).join('').toUpperCase()
  return (
    <div className="pds-shot">
      {failedId === share.playerId
        ? <div className="pds-shot-mark" aria-hidden="true">{initials}</div>
        : <img src={headshot(share.playerId)} alt="" onError={() => setFailedId(share.playerId)} />}
      <div className="pds-asof">Through {fmtDay(share.asOf)}</div>
    </div>
  )
}

function nameSize(text: string): number {
  if (text.length > 20) return 76
  if (text.length > 15) return 96
  return 124
}

const tone = (v: number | null, eps = 0.05) => (v == null || Math.abs(v) < eps ? '' : v < 0 ? 'ssc-down' : 'ssc-up')

function Section({ title, note }: { title: string; note?: string }) {
  return (
    <div className="pds-section">
      <h2>{title}</h2>
      <i />
      {note && <span>{note}</span>}
    </div>
  )
}

/** One stat against his Baseline: the big %, the verdict, and the luck test drawn. */
function Tile({ t }: { t: ShootingTile }) {
  const test = t.test
  const x = (v: number) => (test ? `${((Math.min(test.max, Math.max(test.min, v)) - test.min) / (test.max - test.min)) * 100}%` : '0%')
  return (
    <div className="ssc-tile">
      <div className="ssc-tile-top">
        <small>{t.stat}</small>
        {test && <em className={test.outside ? 'ssc-chip ssc-chip--out' : 'ssc-chip'}>{test.verdict}</em>}
      </div>
      <div className="ssc-tile-fig">
        <strong>{t.pct == null ? '–' : `${t.pct.toFixed(1)}%`}</strong>
        <span>{t.baseline == null ? 'No Baseline yet' : <>Baseline <b>{t.baseline.toFixed(1)}%</b></>}</span>
      </div>
      {test && t.pct != null && t.baseline != null ? (
        <>
          <div className="ssc-strip" aria-hidden="true">
            <i className="ssc-strip-track" />
            <i className="ssc-strip-band" style={{ left: x(test.low), width: `calc(${x(test.high)} - ${x(test.low)})` }} />
            <i className="ssc-strip-base" style={{ left: x(t.baseline) }} />
            <i className={`ssc-strip-dot${test.outside ? ' ssc-strip-dot--out' : ''}`} style={{ left: x(t.pct) }} />
          </div>
          <div className="ssc-tile-scale">
            <span>{test.min}%</span>
            <span>{t.made}/{t.attempts} · {signed(test.sigma, 1)}σ</span>
            <span>{test.max}%</span>
          </div>
        </>
      ) : (
        <div className="ssc-tile-scale"><span>{t.made}/{t.attempts}</span></div>
      )}
    </div>
  )
}

/** Area shading on the poster's ground: red hot, blue cold, as on the tab.
 * Opaque (pre-mixed over the panel), so a ring drawn over another area keeps its own color. */
function tint(diff: number): string {
  if (diff <= -6) return '#294e8c'
  if (diff <= -2) return '#22395f'
  if (diff < 2) return '#243047'
  if (diff < 6) return '#4a2c3a'
  return '#7a323c'
}

const LABEL = { fill: '#f3f4f6', stroke: '#0b1120', strokeWidth: 6, strokeLinejoin: 'round' as const, paintOrder: 'stroke', fontFamily: "'Barlow Condensed', 'Arial Narrow', sans-serif" }
const BIG = { ...LABEL, fontSize: 26, fontWeight: 700 }
const SUB = { ...LABEL, fill: '#d1d5db', fontSize: 17, fontWeight: 600 }

function Court({ share }: { share: ShootingShare }) {
  const z = Object.fromEntries(share.zones.map(r => [r.key, r]))
  const fg = (k: ShotZoneKey) => {
    const r = z[k]
    return r && r.attempts[1] ? (r.made[1] / r.attempts[1]) * 100 : null
  }
  const diff = (k: ShotZoneKey) => {
    const f = fg(k)
    const lg = z[k]?.league_pct
    return f == null || lg == null ? 0 : f - lg
  }
  const label = (k: ShotZoneKey) => { const f = fg(k); return f == null ? '–' : `${f.toFixed(0)}%` }
  const sub = (k: ShotZoneKey) => (z[k] ? `${z[k].made[1]}/${z[k].attempts[1]}` : '0/0')
  const [cl, cr] = [cornerShots(share.points, true), cornerShots(share.points, false)]
  const cornerPct = ([m, a]: readonly [number, number]) => (a ? `${Math.round((m / a) * 100)}%` : '–')
  const line = { fill: 'none', stroke: 'rgba(156, 163, 175, 0.55)' }
  return (
    <svg viewBox={`-74 -4 648 ${px(DEPTH) + 8}`} className="ssc-court">
      <defs><clipPath id="ssc-court"><rect x="0" y="0" width={px(50)} height={px(DEPTH)} /></clipPath></defs>
      <g clipPath="url(#ssc-court)">
        <rect x="0" y="0" width={px(50)} height={px(DEPTH)} fill={tint(diff('ab3'))} />
        <rect x="0" y="0" width={px(CORNER_X)} height={px(BREAK_Y)} fill={tint(diff('c3'))} />
        <rect x={px(50 - CORNER_X)} y="0" width={px(CORNER_X)} height={px(BREAK_Y)} fill={tint(diff('c3'))} />
        <path d={insideArc} fill={tint(diff('lmr'))} />
        <circle cx={px(25)} cy={px(BASKET_Y)} r={px(SHORT_R)} fill={tint(diff('smr'))} />
        <circle cx={px(25)} cy={px(BASKET_Y)} r={px(RIM_R)} fill={tint(diff('rim'))} />
        <path d={insideArc} {...line} strokeWidth="2.5" />
        <circle cx={px(25)} cy={px(BASKET_Y)} r={px(SHORT_R)} {...line} strokeDasharray="5 5" />
        <circle cx={px(25)} cy={px(BASKET_Y)} r={px(RIM_R)} {...line} strokeDasharray="5 5" />
        <rect x={px(17)} y="0" width={px(16)} height={px(19)} {...line} strokeWidth="1" opacity="0.6" />
        <line x1={px(22)} y1={px(4)} x2={px(28)} y2={px(4)} stroke="#9ca3af" strokeWidth="2.5" />
        <circle cx={px(25)} cy={px(BASKET_Y)} r={px(0.75)} fill="none" stroke="#f97316" strokeWidth="2.5" />
        {share.points.map(([x, y, made], i) => made
          ? <circle key={i} cx={px(x)} cy={px(courtY(y))} r="4.2" fill="rgba(243, 244, 246, 0.85)" />
          : <circle key={i} cx={px(x)} cy={px(courtY(y))} r="3.8" fill="none" stroke="rgba(156, 163, 175, 0.8)" strokeWidth="1.4" />)}
      </g>
      <rect x="0" y="0" width={px(50)} height={px(DEPTH)} fill="none" stroke="#374151" strokeWidth="2" />
      <g textAnchor="middle">
        <text x={px(25)} y={px(BASKET_Y + 3.2)} {...BIG}>{label('rim')}</text>
        <text x={px(25)} y={px(BASKET_Y + 9.4)} {...BIG}>{label('smr')}</text>
        <text x={px(25)} y={px(BASKET_Y + 11.4)} {...SUB}>{sub('smr')}</text>
        <text x={px(25)} y={px(BASKET_Y + 17)} {...BIG}>{label('lmr')}</text>
        <text x={px(25)} y={px(BASKET_Y + 19)} {...SUB}>{sub('lmr')}</text>
        <text x={px(25)} y={px(DEPTH - 3)} {...BIG}>{label('ab3')}</text>
        <text x={px(25)} y={px(DEPTH - 1)} {...SUB}>{sub('ab3')}</text>
        <text x={px(-0.8)} y={px(6)} textAnchor="end" {...BIG}>{cornerPct(cl)}</text>
        <text x={px(-0.8)} y={px(8)} textAnchor="end" {...SUB}>{cl[0]}/{cl[1]}</text>
        <text x={px(50.8)} y={px(6)} textAnchor="start" {...BIG}>{cornerPct(cr)}</text>
        <text x={px(50.8)} y={px(8)} textAnchor="start" {...SUB}>{cr[0]}/{cr[1]}</text>
      </g>
    </svg>
  )
}

function Areas({ share }: { share: ShootingShare }) {
  const max = Math.max(1, ...share.areas.flatMap(a => a.share))
  return (
    <div className="ssc-table ssc-areas">
      <div className="ssc-row ssc-head">
        <span>Area</span>
        <span>Share of shots</span>
        <span><i className="ssc-swatch" />{share.seasons[0]}</span>
        <span><i className="ssc-swatch ssc-swatch--now" />{share.period.season ? share.seasons[1] : 'Now'}</span>
        <span>League</span>
        <span>vs league</span>
      </div>
      {share.areas.map(a => {
        const d = a.fg[0] != null && a.fg[1] != null ? a.fg[1] - a.fg[0] : null
        const gap = a.fg[1] != null && a.league != null ? a.fg[1] - a.league : null
        return (
          <div key={a.key} className="ssc-row">
            <span className="ssc-name"><b>{a.name}</b><small>{a.sub}</small></span>
            <span className="ssc-bars">
              {([0, 1] as const).map(i => (
                <span key={i} className={i ? 'ssc-bar ssc-bar--now' : 'ssc-bar'}>
                  <i style={{ width: `${(a.share[i] / max) * 78}%` }} />
                  <em>{a.share[i].toFixed(0)}%</em>
                </span>
              ))}
            </span>
            <span className="ssc-mute">{fmtPct(a.fg[0])}</span>
            <span className="ssc-strong">
              {fmtPct(a.fg[1])}
              {d != null && Math.abs(d) >= 0.05 && <i className={d < 0 ? 'ssc-down' : 'ssc-up'}>{d < 0 ? '▼' : '▲'}</i>}
            </span>
            <span className="ssc-mute">{fmtPct(a.league)}</span>
            <span className={`ssc-strong ${tone(gap)}`}>{gap == null ? '–' : vsLeague(gap)}</span>
          </div>
        )
      })}
    </div>
  )
}

function Split({ move }: { move: NonNullable<ShootingShare['fgMove']> }) {
  const parts: [string, string, number][] = [
    ['Shot choice', 'which areas he shot from', move.choice],
    ['Shot making', 'how many went in', move.making],
  ]
  const scale = Math.max(1, ...parts.map(([, , v]) => Math.abs(v)))
  return (
    <div className="ssc-panel">
      <p className="ssc-say">{move.sentence}</p>
      <div className="ssc-unit">FG% points</div>
      {parts.map(([label, sub, v]) => {
        const w = `${(Math.abs(v) / scale) * 50}%`
        const bar: CSSProperties = v < 0 ? { right: '50%', width: w } : { left: '50%', width: w }
        return (
          <div key={label} className="ssc-split">
            <span className="ssc-name"><b>{label}</b><small>{sub}</small></span>
            <span className="ssc-split-track"><i className="ssc-split-zero" /><i className={`ssc-split-bar ${v < 0 ? 'ssc-split-bar--down' : 'ssc-split-bar--up'}`} style={bar} /></span>
            <strong className={tone(v)}>{signed(v, 1)}</strong>
          </div>
        )
      })}
    </div>
  )
}

function Threes({ share }: { share: ShootingShare }) {
  return (
    <div className="ssc-panel">
      {share.threesLine && <p className="ssc-say">{share.threesLine}</p>}
      <div className="ssc-table ssc-threes">
        <div className="ssc-row ssc-head">
          <span />
          <span>{share.seasons[0]}</span>
          <span>{share.period.season ? share.seasons[1] : 'Now'}</span>
          <span>League</span>
          <span>vs league</span>
        </div>
        {share.threes.map(t => {
          const d = t.last != null && t.now != null ? t.now - t.last : null
          const gap = t.now != null && t.league != null ? t.now - t.league : null
          return (
            <div key={t.kind} className="ssc-row">
              <span className="ssc-name"><b>{t.kind}</b><small>{t.attempts} {t.attempts === 1 ? 'shot' : 'shots'} {share.period.season ? 'this season' : share.period.legend}</small></span>
              <span className="ssc-mute">{t.last == null ? '–' : `${t.last.toFixed(1)}%`}</span>
              <span className="ssc-strong">
                {t.now == null ? '–' : `${t.now.toFixed(1)}%`}
                {d != null && Math.abs(d) >= 0.05 && <i className={d < 0 ? 'ssc-down' : 'ssc-up'}>{d < 0 ? '▼' : '▲'}</i>}
              </span>
              <span className="ssc-mute">{fmtPct(t.league)}</span>
              <span className={`ssc-strong ${tone(gap)}`}>{gap == null ? '–' : vsLeague(gap)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ShootingShareCard({ share, fontCss }: { share: ShootingShare; fontCss?: string }) {
  const surname = share.nameTail || share.nameLead
  const makes = share.makes
  const diff = share.difficulty
  const fgMove = share.fgMove
  return (
    <div className="share-card share-card--recap share-card--player ssc">
      {fontCss && <style>{fontCss}</style>}
      <header className="pds-mast">
        <div className="pds-id">
          <div className="pds-kicker">Fantasy League · Shooting Report</div>
          {share.nameTail && <div className="pds-first">{share.nameLead}</div>}
          <div className="pds-title" style={{ fontSize: nameSize(surname) }}>{surname}</div>
          <div className="pds-meta">
            {share.teamLine && <span>{share.teamLine}</span>}
            <b>{share.frame}</b>
          </div>
        </div>
        <Headshot share={share} />
      </header>
      <div className="drc-hazard" aria-hidden="true" />

      {(share.line || makes || diff) && (
        <section className="ssc-hero">
          <div className="ssc-hero-line">
            <small>In one line</small>
            <strong>{share.line ?? '–'}</strong>
          </div>
          <div>
            <small>Makes vs the league, same shots</small>
            {makes ? (
              <div className="pds-figure">
                <strong className={tone(makes.value)}>{Math.abs(makes.value) < 0.05 ? 'EVEN' : Math.abs(makes.value).toFixed(1)}</strong>
                <div className="pds-units">
                  {Math.abs(makes.value) >= 0.05 && <span>{makes.value < 0 ? 'Below' : 'Above'}</span>}
                  <span>eFG% points</span>
                  {makes.sigma != null && <p><i className="ssc-sigma">{signed(makes.sigma, 1)}σ</i></p>}
                </div>
              </div>
            ) : <div className="pds-figure"><strong>–</strong></div>}
          </div>
          <div className="ssc-hero-diff">
            <small>Shot difficulty</small>
            {diff ? (
              <>
                <strong className="ssc-word">{diff.last == null ? 'NEW' : sameShots(diff) ? 'SAME' : diff.now > diff.last ? 'EASIER' : 'HARDER'}</strong>
                <div className="ssc-diff-note">
                  <span>{diff.last == null ? 'This season only' : 'As last season'}</span>
                  <span>League eFG% on shots like his: <b>{diff.last != null ? `${diff.last.toFixed(1)} → ` : ''}{diff.now.toFixed(1)}</b></span>
                </div>
              </>
            ) : <div className="pds-figure"><strong>–</strong></div>}
          </div>
        </section>
      )}

      <Section title="Vs his Baseline" note={`Baseline: ${share.baselineLabel} · band: normal range from luck alone · dot: ${share.period.legend}`} />
      <div className="ssc-tiles">
        {share.tiles.map(t => <Tile key={t.stat} t={t} />)}
      </div>

      {share.areas.length > 0 && (
        <>
          <Section title="Where he shoots" note={`Shots ${share.period.when}: filled made, ring missed · areas: red hot, blue cold vs the league`} />
          <div className="ssc-where">
            <div className="ssc-panel ssc-court-box"><Court share={share} /></div>
            <Areas share={share} />
          </div>
        </>
      )}

      {(fgMove || share.threes.length > 0) && (
        <>
          <Section
            title={fgMove ? `Why his FG% ${fgMove.now < fgMove.last ? 'dropped' : 'rose'}` : 'Threes by type'}
            note={fgMove ? `${share.seasons[0]} ${fgMove.last.toFixed(1)}% → ${share.seasons[1]} ${fgMove.now.toFixed(1)}% (${signed(fgMove.now - fgMove.last, 1)})` : undefined}
          />
          <div className="ssc-why">
            {fgMove && (
              <div>
                <div className="ssc-sub">Shot choice and shot making</div>
                <Split move={fgMove} />
              </div>
            )}
            {share.threes.length > 0 && (
              <div>
                {fgMove && <div className="ssc-sub">Threes by type</div>}
                <Threes share={share} />
              </div>
            )}
          </div>
        </>
      )}

      <footer className="drc-foot pds-foot">
        <span>{`/player/${share.playerId} · Shooting`}</span>
        <span>No forecast · makes and attempts: box scores · areas and shot types: ESPN play-by-play</span>
      </footer>
    </div>
  )
}

export function ShootingShareLoadingCard({ fontCss }: { fontCss?: string }) {
  return (
    <div className="share-card share-card--recap share-card--player ssc">
      {fontCss && <style>{fontCss}</style>}
      <div className="pds-kicker" style={{ padding: '32px 44px 12px' }}>Fantasy League · Shooting Report</div>
      <div className="drc-loading">Loading shooting report</div>
    </div>
  )
}
