import { useState } from 'react'
import { Icon, Kicker, Strip } from './DailyRecapShareCard'
import { familyName, zChipStyle } from './recapStarters'
import { signedFixed, type TradeReport, type TradeReportPill, type TradeReportPlayer, type TradeReportSide } from './tradeReportPayload'
import './ShareCard.css'
import './DailyRecapShareCard.css'
import './TradeReportShareCard.css'

interface TradeReportShareCardProps {
  /** Site theme when the menu opened. The poster has one look and ignores it. */
  dark: boolean
  report: TradeReport
  /** `@font-face` rules for the poster's typefaces (recapFonts.ts). */
  fontCss?: string
  /** Players whose photo already failed to load: they get initials from the start. */
  noPhoto?: ReadonlySet<number>
  /** A photo failed to load. The image in hand may have been made with it broken,
   * so whoever owns the menu makes it again. */
  onPhotoError?: (playerId: number) => void
}

interface Photos {
  noPhoto?: ReadonlySet<number>
  onPhotoError?: (playerId: number) => void
}

/** ESPN's resizer, as on the Daily Recap: twice the largest tile for the 2x export. */
function headshot(id: number): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=240&h=174`
}

/** "Trey Murphy III" is TM: the family name without its suffix. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  const family = familyName(name).charAt(0)
  return `${parts[0]?.charAt(0) ?? ''}${parts.length > 1 ? family : ''}`.toUpperCase()
}

/** His ESPN cutout. A player the feed has no id for, or whose photo fails,
 * gets his initials in its place: a broken image would also fail the export. */
function Face({ player, photos }: { player: TradeReportPlayer; photos: Photos }) {
  const [failed, setFailed] = useState(false)
  if (player.id <= 0 || failed || photos.noPhoto?.has(player.id)) {
    return <div className="drc-avatar trp-mark" aria-hidden="true">{initials(player.name)}</div>
  }
  const onError = () => {
    setFailed(true)
    photos.onPhotoError?.(player.id)
  }
  return <img className="drc-avatar" src={headshot(player.id)} alt="" onError={onError} />
}

/** A figure there is no number for: a short quiet dash, not a slab of Anton. */
const NONE = <span className="trp-none">—</span>

/** The Trades tab's reading of a rank: top 50 good, past 150 poor. */
function rankTone(place: number): string | undefined {
  if (place <= 50) return 'drc-up'
  return place > 150 ? 'drc-down' : undefined
}

function toneClass(value: number | null): string | undefined {
  if (value == null || Number(Math.abs(value).toFixed(2)) === 0) return undefined
  return value > 0 ? 'drc-up' : 'drc-down'
}

const signedZ = (z: number) => signedFixed(z, 2)

const PILL_TONE: Record<TradeReportPill['tone'], string> = {
  roster: 'drc-pill drc-pill--start',
  traded: 'drc-pill trp-pill--traded',
  released: 'drc-pill',
  warn: 'drc-pill drc-pill--ir',
}

/** Past five a side, the tiles step down so six still sit on one row. */
const ROW_OF_TILES = 5

/** One side of the trade: who it received, his z on the new roster under his
 * photo, the z of a game they played, and the side's per-game line. */
function Half({ side, at, photos }: { side: TradeReportSide; at: 0 | 1; photos: Photos }) {
  const left = at === 0
  const id = (
    <div className="drc-half-id">
      <div className="drc-team">{side.name}</div>
    </div>
  )
  const figure = (
    <div className="drc-figure">
      <div className="drc-total">{side.avgZ == null ? NONE : signedZ(side.avgZ)}</div>
      <div className="drc-units"><span>Avg Z</span><span>{side.gp} {side.gp === 1 ? 'game' : 'games'}</span></div>
    </div>
  )
  return (
    <div className={`drc-half ${left ? 'drc-half--best' : 'drc-half--worst'}`} data-testid={`trade-half-${at}`}>
      <Kicker icon="swap" iconLast={!left}>{`${side.abbrev} received`}</Kicker>
      <div className="drc-half-top">
        {left ? <>{id}{figure}</> : <>{figure}{id}</>}
      </div>
      {side.players.length === 0 ? <p className="drc-empty">No players</p> : (
        <ul className={`drc-starters${side.players.length > ROW_OF_TILES ? ' trp-many' : ''}`}>
          {side.players.map((player, index) => (
            <li key={`${player.id}-${index}`} className={player.counted ? undefined : 'trp-out'}>
              <Face player={player} photos={photos} />
              <span className="drc-starter-name">{familyName(player.name)}</span>
              {/* Tinted by the z as printed: one that rounds to 0.00 stays on the ink. */}
              <span className="drc-z" style={zChipStyle(Number((player.z ?? 0).toFixed(2)))}>{player.z == null ? '—' : signedZ(player.z)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="drc-strip drc-strip--teamz">
        {side.categories.map(category => (
          <div key={category.label}>
            <b>{category.label}</b>
            <span className={category.win ? 'drc-up' : undefined}>{category.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** A side's z in one category, on the same heat as a player's chip in the duel. */
function CategoryZ({ z }: { z: number | null }) {
  // No z (the GP line, a side with no games): the empty cell keeps the columns in line.
  if (z == null) return <em className="trp-vs-z trp-vs-z--none" />
  return <em className="trp-vs-z" style={zChipStyle(Number(z.toFixed(2)))}>{signedZ(z)}</em>
}

/** "What each side got", as the Trades tab has it: a category a line, each
 * side's per-game number with its total behind it, and the bar split between them. */
function Versus({ report }: { report: TradeReport }) {
  const [a, b] = report.sides
  return (
    <div className="drc-panel trp-versus" data-testid="trade-versus">
      <div className="drc-panel-head">
        <Icon name="sum" size={32} />
        <div className="drc-panel-title">What each side got</div>
        <div className="drc-panel-rule" />
        <span className="trp-versus-note">Per game · chip: category Z · small: total · lit: the side ahead</span>
      </div>
      <div className="trp-vs-row trp-vs-head">
        <span />
        <b className="trp-vs-a">{a.abbrev}</b>
        <span />
        <b className="trp-vs-b">{b.abbrev}</b>
      </div>
      {report.rows.map(row => (
        <div key={row.label} className={`trp-vs-row${row.lead == null ? '' : ` trp-vs-row--lead${row.lead}`}`}>
          <b>{row.label}</b>
          <span className="trp-vs-a"><small>{row.notes[0]}</small><CategoryZ z={row.z[0]} /><strong>{row.values[0]}</strong></span>
          <span className="trp-vs-bar" aria-hidden="true">
            <i style={{ width: `${(row.share * 100).toFixed(1)}%` }} />
            <i style={{ width: `${((1 - row.share) * 100).toFixed(1)}%` }} />
          </span>
          <span className="trp-vs-b"><strong>{row.values[1]}</strong><CategoryZ z={row.z[1]} /><small>{row.notes[1]}</small></span>
        </div>
      ))}
    </div>
  )
}

/** A side's players in full: the dates on the new roster, what became of him,
 * his rank and z over those dates and his per-game line. */
function SidePanel({ side, at, photos }: { side: TradeReportSide; at: 0 | 1; photos: Photos }) {
  return (
    <div className="drc-panel trp-panel" data-testid={`trade-panel-${at}`}>
      <div className="drc-panel-head">
        <Icon name="swap" size={32} />
        <div className="drc-panel-title">{side.abbrev} received</div>
        <div className="drc-panel-rule" />
      </div>
      {side.players.length === 0 ? <p className="drc-empty">No players</p> : side.players.map((player, index) => (
        <div key={`${player.id}-${index}`} className={`drc-row${player.counted ? '' : ' trp-out'}`}>
          <div className="drc-row-top trp-row-top">
            <Face player={player} photos={photos} />
            <div className="drc-who">
              <div className="drc-name">{player.name}</div>
              <div className="drc-meta">{player.meta}</div>
            </div>
            <div className="trp-scores">
              <div className="drc-score">
                <b>Rank</b>
                <span className={player.rank ? rankTone(player.rank.place) : undefined}>{player.rank ? `#${player.rank.place}` : NONE}</span>
              </div>
              <div className="drc-score trp-score-z">
                <b>Z</b>
                <span className={toneClass(player.z)}>{player.z == null ? NONE : signedZ(player.z)}</span>
              </div>
            </div>
          </div>
          {/* On their own line under the name, so a wide rank never squeezes them onto two. */}
          <div className="trp-pills">
            {player.pills.map(pill => (
              <span key={pill.label} className={PILL_TONE[pill.tone]}><i />{pill.label}</span>
            ))}
          </div>
          <Strip variant="drc-strip--line" stats={player.stats} />
        </div>
      ))}
      {/* The side with fewer players runs out in pinstripes, not in a hole. */}
      <div className="trp-fill" aria-hidden="true"><i /></div>
    </div>
  )
}

/** One trade as a poster, in the Daily Recap's look: the two sides face to
 * face, what each side got a category at a time, then every player with what
 * became of him. */
export function TradeReportShareCard({ report, fontCss, noPhoto, onPhotoError }: TradeReportShareCardProps) {
  const photos: Photos = { noPhoto, onPhotoError }
  return (
    <div className="share-card share-card--recap share-card--trade">
      {fontCss && <style>{fontCss}</style>}
      <header className="drc-head">
        <div className="drc-headline">
          <div className="drc-title">Trade <span>Report</span></div>
          <div className="drc-brandbox">
            <div className="drc-brand">Fantasy League</div>
            <div className="drc-date">{report.date}</div>
            <div className="drc-night">{report.span}</div>
          </div>
        </div>
        <div className="drc-hazard" aria-hidden="true" />
      </header>
      <section className="drc-duel">
        <Half side={report.sides[0]} at={0} photos={photos} />
        <Half side={report.sides[1]} at={1} photos={photos} />
      </section>
      <section className="trp-block">
        <Versus report={report} />
      </section>
      <section className="drc-pair">
        <SidePanel side={report.sides[0]} at={0} photos={photos} />
        <SidePanel side={report.sides[1]} at={1} photos={photos} />
      </section>
      <footer className="drc-foot">
        <span>Per game and totals while on the receiving roster</span>
        <span>Rank and Z against every player over the same dates · 0 = an average top-300 player</span>
        {report.leftOut > 0 && <span>{report.leftOut} {report.leftOut === 1 ? 'player' : 'players'} left out of the totals</span>}
      </footer>
    </div>
  )
}

export const TradeReportLoadingCard = ({ fontCss }: { dark: boolean; fontCss?: string }) => (
  <div className="share-card share-card--recap share-card--trade">
    {fontCss && <style>{fontCss}</style>}
    <header className="drc-head">
      <div className="drc-headline">
        <div className="drc-title">Trade <span>Report</span></div>
        <div className="drc-brandbox"><div className="drc-brand">Fantasy League</div></div>
      </div>
      <div className="drc-hazard" aria-hidden="true" />
    </header>
    <div className="drc-loading">Loading the trade</div>
  </div>
)
