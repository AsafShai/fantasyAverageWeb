import { useEffect, useState } from 'react'
import { ShareCardButton } from './ShareCardButton'
import { buildWithWithoutMessage, withWithoutShareUrl } from './withWithoutMessage'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { formatStat, formatZ, isPct, isRate, SMALL_SAMPLE, type GroupLine, type TeammateRow } from '../../utils/withWithout'
import './WithWithoutShareCard.css'

interface ComparedPlayer {
  player_id: number
  name: string
}

interface WithWithoutShareCardProps {
  row: TeammateRow
  columns: string[]
  compared: readonly ComparedPlayer[]
  /** "both sat" / "either sat" when more than one player is picked. */
  modeLabel: string | null
  teamAbbr: string
  season: string
  position?: string
}

const SHOT_FIELDS: Record<string, [string, string]> = {
  'FG%': ['FGM', 'FGA'], 'FT%': ['FTM', 'FTA'], '3P%': ['3PM', '3PA'],
}

function pointsPer36({ totals }: GroupLine): number {
  return totals.MIN > 0 ? totals.PTS * 36 / totals.MIN : NaN
}

function sampleName(games: number): string {
  return `${games} ${games === 1 ? 'game' : 'games'}`
}

function valueText(cat: string, value: number): string {
  return Number.isFinite(value) ? formatStat(cat, value) : '—'
}

function deltaText(cat: string, delta: number): string {
  if (!Number.isFinite(delta)) return '—'
  const magnitude = (Math.abs(delta) * (isPct(cat) ? 100 : 1)).toFixed(1)
  const direction = Number(magnitude) === 0 ? 0 : Math.sign(delta)
  const suffix = isPct(cat) || isRate(cat) ? '%' : ''
  return `${direction > 0 ? '+' : direction < 0 ? '−' : ''}${magnitude}${suffix}`
}

function changeTone(direction: number) {
  return direction > 0 ? 'good' : direction < 0 ? 'bad' : undefined
}

function posterZ(z: number | null): string {
  return z !== null && Math.abs(z) < 0.005 ? '0.00' : formatZ(z)
}

function Face({ player, hero = false }: { player: ComparedPlayer; hero?: boolean }) {
  const [failed, setFailed] = useState(false)
  const initials = player.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')
  return (
    <span className={`wwsp-face${hero ? ' wwsp-face--hero' : ''}`} aria-hidden="true">
      {failed ? initials : <img alt="" onError={() => setFailed(true)}
        src={`https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${player.player_id}.png&w=240&h=174`} />}
    </span>
  )
}

function Split({ name, rule, games, z }: { name: string; rule: string; games: number; z: number | null }) {
  return (
    <div className="wwsp-split" data-split={name.toLowerCase()}>
      <div className="wwsp-split-meta">
        <strong>{name}</strong>
        <span>{rule}</span>
      </div>
      <div className="wwsp-split-numbers">
        <strong>{sampleName(games)}</strong>
        <span>{z === null ? 'Z unavailable' : `${posterZ(z)} Z`}</span>
      </div>
    </div>
  )
}

function zTextColor(z: number): string | undefined {
  const magnitude = Math.abs(z)
  if (magnitude < 0.005) return undefined
  const intensity = 0.18 + 0.82 * Math.min(magnitude / 2.5, 1)
  const neutral = [243, 246, 252]
  const tint = z > 0 ? [75, 230, 141] : [255, 104, 126]
  return `rgb(${neutral.map((value, i) => Math.round(value + (tint[i] - value) * intensity)).join(', ')})`
}

function HeatValue({ text, z }: { text: string; z?: number }) {
  const score = z !== undefined && Number.isFinite(z) && text !== '—' ? z : undefined
  const color = score === undefined ? undefined : zTextColor(score)
  return <strong className="wwsp-z-value" data-z={score} style={color ? { color } : undefined}>{text}</strong>
}

function StatReading({ cat, value, group, z }: { cat: string; value: number; group: GroupLine; z?: number }) {
  const fields = SHOT_FIELDS[cat]
  const made = fields && group.totals[fields[0]]
  const attempts = fields && group.totals[fields[1]]
  return (
    <>
      <HeatValue text={valueText(cat, value)} z={z} />
      {group.games > 0 && Number.isFinite(made) && Number.isFinite(attempts) &&
        <small>{(made / group.games).toFixed(1)}/{(attempts / group.games).toFixed(1)}</small>}
    </>
  )
}

/** A self-contained portrait poster, using the same display type and colors as the Recap. */
export function WithWithoutShareCard({
  row, columns, compared, modeLabel, teamAbbr, season, position, fontCss,
}: WithWithoutShareCardProps & { fontCss?: string }) {
  const { player, withGroup, withoutGroup } = row
  const categories = columns.filter(cat => cat !== 'MIN' && cat !== 'USG%')
  const withPer36 = pointsPer36(withGroup)
  const withoutPer36 = pointsPer36(withoutGroup)
  const zChange = row.zDelta ?? 0
  const context = [
    { key: 'MIN', label: 'Minutes / game', withValue: row.withVals.MIN, withoutValue: row.withoutVals.MIN, delta: row.deltas.MIN },
    { key: 'USG%', label: 'Usage', withValue: row.withVals['USG%'], withoutValue: row.withoutVals['USG%'], delta: row.deltas['USG%'] },
    { key: 'PTS/36', label: 'Points / 36 min', withValue: withPer36, withoutValue: withoutPer36, delta: withoutPer36 - withPer36 },
  ].filter(stat => Number.isFinite(stat.withValue) || Number.isFinite(stat.withoutValue))
  const smallSample = Math.min(withGroup.games, withoutGroup.games) < SMALL_SAMPLE

  return (
    <article className="share-card wwsp-poster" aria-label="With / Without share poster">
      {fontCss && <style>{fontCss}</style>}
      <header className="wwsp-header">
        <div className="wwsp-masthead">
          <strong>WITH <span>/</span> WITHOUT</strong>
          <span>Fantasy League <b>·</b> {season}</span>
        </div>
        <div className="wwsp-hero">
          <div className="wwsp-identity">
            <Face key={player.player_id} player={player} hero />
            <div className="wwsp-identity-text">
              <div className="wwsp-pro"><img src={nbaTeamLogoUrl(teamAbbr, 64)} alt="" /> {teamAbbr}{position ? ` · ${position}` : ''}</div>
              <h2>{player.name}</h2>
              <span>{player.owner ? `Fantasy: ${player.owner.name}` : 'Fantasy free agent'}</span>
            </div>
          </div>
          <div className="wwsp-hero-z" data-tone={changeTone(Math.abs(zChange) >= 0.005 ? Math.sign(zChange) : 0)}>
            <span>Fantasy Z change</span>
            <strong>{posterZ(row.zDelta)}</strong>
          </div>
        </div>
      </header>
      <div className="wwsp-body">
        <section className="wwsp-matchup" aria-label="Teammates in the comparison">
          <h3>Compared with</h3>
          <ul className="wwsp-roster" style={{ gridTemplateColumns: `repeat(${Math.max(1, compared.length)}, minmax(0, 1fr))` }}>
            {compared.map(teammate => (
              <li key={teammate.player_id}>
                <Face player={teammate} />
                <strong>{teammate.name}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section aria-label={`Games played by ${player.name}`}>
          <div className="wwsp-section-head">
            <h3>{player.name}’s games</h3>
            {smallSample && <span className="wwsp-sample-flag">Small sample</span>}
          </div>
          <div className="wwsp-splits">
            <Split name="With" rule={compared.length === 1 ? 'Played' : 'All played'} games={withGroup.games} z={row.zWith} />
            <Split name="Without" rule={modeLabel ?? 'Sat'} games={withoutGroup.games} z={row.zWithout} />
          </div>
        </section>
        {context.length > 0 && (
          <section aria-label="Playing time and scoring context">
            <div className="wwsp-section-head"><h3>Role &amp; production</h3><span>With → Without</span></div>
            <div className="wwsp-context" style={{ gridTemplateColumns: `repeat(${context.length}, minmax(0, 1fr))` }}>
              {context.map(stat => (
                <div className="wwsp-metric" key={stat.key}>
                  <span>{stat.label}</span>
                  <div><strong>{valueText(stat.key, stat.withValue)}</strong><span>→</span><strong>{valueText(stat.key, stat.withoutValue)}</strong></div>
                  <small>{deltaText(stat.key, stat.delta)}</small>
                </div>
              ))}
            </div>
          </section>
        )}
        {categories.length > 0 && <section className="wwsp-stat-section" aria-label="Scoring categories">
          <div className="wwsp-section-head"><h3>Category breakdown</h3><span>Per game unless %</span></div>
          <table>
            <thead>
              <tr><th scope="col">Stat</th><th scope="col">With</th><th scope="col">Without</th><th scope="col">Change</th></tr>
            </thead>
            <tbody>
              {categories.map(cat => {
                const withZ = row.withCategoryZ?.[cat]
                const withoutZ = row.withoutCategoryZ?.[cat]
                const changeZ = withZ !== undefined && withoutZ !== undefined ? withoutZ - withZ : undefined
                return (
                  <tr key={cat}>
                    <th scope="row">{cat}</th>
                    <td><StatReading cat={cat} value={row.withVals[cat]} group={withGroup} z={withZ} /></td>
                    <td><StatReading cat={cat} value={row.withoutVals[cat]} group={withoutGroup} z={withoutZ} /></td>
                    <td><HeatValue text={deltaText(cat, row.deltas[cat])} z={changeZ} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>}
      </div>
      <footer className="wwsp-footer">
        <span>Fantasy Z vs. the season rankings pool · Splits don’t show causation</span>
        <span>Color: category Z vs. the season pool · Change color: shift in Z</span>
        <span>Percentage changes are point differences · Changes use unrounded values</span>
      </footer>
    </article>
  )
}

// Lazy-load the Recap fonts only when the share dialog mounts its export.
// The button holds the PNG until the embedded fonts (or their fallback) are ready.
function PosterLoader({ fontCss, onFonts, ...props }: WithWithoutShareCardProps & {
  fontCss: string | null | undefined
  onFonts: (fontCss: string | null) => void
}) {
  useEffect(() => {
    if (fontCss !== undefined) return
    let active = true
    import('./recapFonts')
      .then(module => { if (active) onFonts(module.RECAP_FONT_CSS) })
      .catch(() => { if (active) onFonts(null) })
    return () => { active = false }
  }, [fontCss, onFonts])
  return <WithWithoutShareCard {...props} fontCss={fontCss ?? undefined} />
}

/** One report, shared from either the results cards or the results table. */
export function WithWithoutShareButton({ sheet = false, ...props }: WithWithoutShareCardProps & { sheet?: boolean }) {
  const [fontCss, setFontCss] = useState<string | null>()
  const { row, compared, modeLabel, columns, season, teamAbbr, position } = props
  const names = compared.map(player => player.name).join(' & ')
  const shareText = buildWithWithoutMessage(
    row.player.name, names, modeLabel, row.zDelta, row.withGroup.games, row.withoutGroup.games, withWithoutShareUrl(),
  )
  const contentKey = JSON.stringify([
    row.player.player_id, row.player.name, row.player.owner?.name, compared, modeLabel, columns,
    season, teamAbbr, position, row.withGroup, row.withoutGroup, row.withVals, row.withoutVals, row.deltas,
    row.withCategoryZ, row.withoutCategoryZ, row.zWith, row.zWithout, row.zDelta,
  ])
  return (
    <ShareCardButton
      title={`${row.player.name} without ${names}`}
      shareText={shareText}
      contentKey={contentKey}
      pending={fontCss === undefined}
      sheet={sheet}
      renderCard={() => <PosterLoader {...props} fontCss={fontCss} onFonts={setFontCss} />}
    />
  )
}
