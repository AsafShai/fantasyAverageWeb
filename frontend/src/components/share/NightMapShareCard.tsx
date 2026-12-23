import { useEffect, useMemo, useRef, useState } from 'react'
import { describeMapStat, ordinal, posterTeam } from '../fantasyNight/nightMapPoster'
import { nightCells, nightLineupOf, nightOwnerLabel, type NightScatter, type NightScatterRow } from '../fantasyNight/nightScatter'
import { createNightStrip, type StripInput } from '../fantasyNight/nightStrip'
// The base card rules first: the poster's own must come after to win.
import './ShareCard.css'
import './DailyRecapShareCard.css'
import './NightMapShareCard.css'

interface NightMapShareCardProps {
  /** "Monday, Dec 8" */
  dateLabel: string
  /** The map as the page shows it; its highlighted players carry the blue line. */
  scatter: NightScatter
  /** Who is on the map, when no team is picked out: "Every player", "Starters". */
  title: string
  /** The highlighted fantasy team; null is a map with nobody picked out. */
  teamKey: string | null
  /** The stat on the map, as the page keeps it. */
  metric: string
  /** Minutes and usage are neither good nor bad: their numbers carry no color. */
  colored: boolean
  stat: ReturnType<typeof describeMapStat>
  /** Who is on it: "195 players · 10+ minutes". */
  who: string
  /** What the number is. */
  note: string
  /** The poster's typefaces, embedded (see recapFonts.ts). */
  fontCss?: string
}

/** The chart is laid out as on a phone and drawn at twice the size: the same faces, names and numbers, readable in a chat. */
const CHART = { w: 540, h: 720 }
const NOBODY: ReadonlySet<string> = new Set()

function roomFor(rows: readonly NightScatterRow[]): { lo: number; hi: number } {
  const values = rows.map(d => d.value), lo = Math.min(0, ...values), hi = Math.max(0, ...values), pad = (hi - lo) * 0.06 || 1
  return { lo: lo - pad, hi: hi + pad }
}

/**
 * The player map as one poster, in the Daily Recap's look: the page's own
 * chart, every player a small photo at his value, under a headline that says
 * which night, which stat and how the highlighted team did. One look and one
 * size whatever the theme or the device.
 */
export const NightMapShareCard = ({ dateLabel, scatter, title, teamKey, metric, colored, stat, who, note, fontCss }: NightMapShareCardProps) => {
  const { rows, axis, average, format } = scatter
  const team = posterTeam(rows, average, teamKey, axis.flip)
  const svg = useRef<SVGSVGElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const input = useMemo<StripInput<NightScatterRow>>(() => ({
    rows, format, mark: scatter.mark, pin: scatter.pin, tipRows: scatter.tipRows,
    // The page gives a z-score as much room under 0 as above it; here one great night would leave half the poster empty.
    axis: axis.zero ? { ...axis, ...roomFor(rows), centered: false } : axis,
    selected: NOBODY, nameMarked: true,
    average: { value: average, label: `Avg of ${rows.length} shown`, text: format(average), short: `Night’s avg ${format(average)}` },
    tipCells: d => nightCells(d.row, metric),
    tipLineup: d => nightLineupOf(d.row),
    tipSub: d => nightOwnerLabel(d.row),
  }), [scatter, rows, axis, format, average, metric])
  useEffect(() => {
    if (!svg.current || !tip.current) return
    const strip = createNightStrip<NightScatterRow>(svg.current, tip.current, { onToggle: () => undefined, onZoom: () => undefined }, { size: CHART })
    strip.update(input, true)
    return () => strip.destroy()
  }, [input])

  const averageTone = !colored || !axis.zero || !team ? '' : team.average > 0 ? ' nmp-up' : ' nmp-down'
  const lineups = (['started', 'bench'] as const).flatMap(lineup => {
    const count = team ? rows.filter(d => d.marked && d.lineup === lineup).length : 0
    return count ? [{ lineup, count }] : []
  })
  return (
    <div className="share-card share-card--recap share-card--nightmap" data-share-scale="2">
      {fontCss && <style>{fontCss}</style>}
      <header className="nmp-head">
        <div className="nmp-top">
          <span className="nmp-title">Fantasy <span>Night</span></span>
          <div className="drc-brandbox">
            <div className="drc-brand">Player map</div>
            <div className="drc-date">{dateLabel}</div>
          </div>
        </div>
        <div className="drc-hazard" aria-hidden="true" />
      </header>
      <div className="nmp-band">
        <div className="nmp-id">
          <span className="nmp-stat"><b>{stat.name}</b>{stat.about !== stat.name && <span>{stat.about}</span>}</span>
          <span className={`nmp-team${(team?.name.length ?? 0) > 20 ? ' nmp-team--long' : ''}`}>{team ? team.name : title}</span>
          <span className="nmp-line">{team
            ? <><b>{team.better} of {team.count}</b> {team.basis === 'starters' ? (team.count === 1 ? 'starter' : 'starters') : team.count === 1 ? 'player' : 'players'} {colored ? 'better than' : 'above'} the night’s average</>
            : 'The whole night on one scale, best on top'}</span>
        </div>
        <div className="nmp-score">
          <span className="nmp-kicker">{!team ? 'Night’s average' : team.basis === 'starters' ? 'Starters’ average' : 'Team average'}</span>
          <span className={`nmp-big${averageTone}`}>{format(team ? team.average : average)}</span>
          {team && team.teams > 1 && <span className="nmp-line"><b>{ordinal(team.place)}</b> of {team.teams} teams</span>}
        </div>
      </div>
      <div className="nmp-plot">
        <svg ref={svg} className="nmp-chart" aria-hidden="true" />
        <div ref={tip} hidden />
      </div>
      <div className="nmp-legend">
        {lineups.map(({ lineup, count }) => (
          <span key={lineup}>
            <svg width="58" height="20" viewBox="0 0 58 20">{lineup === 'started'
              ? <><rect x="1" y="1" width="56" height="18" rx="6" fill="#3b82f6" fillOpacity="0.45" /><rect x="8" y="11" width="42" height="6" rx="3" fill="#3b82f6" /><rect x="19" y="12.5" width="20" height="3" rx="1.5" fill="#4ade80" /></>
              : <><rect x="1.5" y="1.5" width="55" height="17" rx="6" fill="#3b82f6" fillOpacity="0.1" stroke="#3b82f6" strokeWidth="2" strokeDasharray="5 4" /><rect x="8" y="11" width="42" height="6" rx="3" fill="#e5e7eb" /></>}</svg>
            <b>{count}</b> {lineup === 'started' ? 'started' : 'on the bench'}
          </span>
        ))}
        <span><svg width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="7" fill="#6b7280" /></svg>Dot: a player with no room for his face</span>
      </div>
      <footer className="drc-foot">
        <span>{note}</span>
        <span>{who}</span>
      </footer>
    </div>
  )
}

/** The poster with its typefaces, fetched when Share opens. `onFonts` fires
 * once they landed or failed, so the image can wait for them. */
export function NightMapPoster({ onFonts, ...props }: Omit<NightMapShareCardProps, 'fontCss'> & { onFonts: () => void }) {
  const [fontCss, setFontCss] = useState<string | undefined>(undefined)
  useEffect(() => {
    let live = true
    import('./recapFonts')
      .then(fonts => { if (live) setFontCss(fonts.RECAP_FONT_CSS) })
      .catch(() => undefined)
      .finally(() => { if (live) onFonts() })
    return () => { live = false }
  }, [onFonts])
  return <NightMapShareCard {...props} fontCss={fontCss} />
}
