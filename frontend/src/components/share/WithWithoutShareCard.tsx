import { useShareWeights } from '../../hooks/useShareWeights'
import { weightsNote, type CategoryWeights } from '../../utils/categoryWeights'
import { useEffect, useState, type CSSProperties } from 'react'
import { ShareCardButton } from './ShareCardButton'
import { buildWithWithoutMessage, withWithoutShareUrl } from './withWithoutMessage'
import { nbaTeamLogoUrl } from '../../utils/nbaImages'
import { formatStat, formatZ, isPct, isRate, SMALL_SAMPLE, type GroupLine, type TeammateRow } from '../../utils/withWithout'
import { familyName, zChipStyle } from './recapStarters'
// The base card and recap rules first: the poster's own must come after to win.
import './ShareCard.css'
import './DailyRecapShareCard.css'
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
  /** "Last 30 days", when the split is not the whole season. */
  period?: string
  position?: string
  /** The category weights behind the row's Z. Undefined: even. */
  weights?: CategoryWeights
}

const SHOT_FIELDS: Record<string, [string, string]> = {
  'FG%': ['FGM', 'FGA'], 'FT%': ['FTM', 'FTA'], '3P%': ['3PM', '3PA'],
}

/** A Z this small prints as 0.00, so it takes no color. */
const FLAT_Z = 0.005
/** Room for the name beside the photo, in the poster's px. */
const NAME_WIDTH = 400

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
  return z !== null && Math.abs(z) < FLAT_Z ? '0.00' : formatZ(z)
}

/** ESPN's cutout, or his initials when there is none (a broken image would
 * also fail the export). The hero asks for twice the size it is drawn at. */
function Face({ player, hero = false }: { player: ComparedPlayer; hero?: boolean }) {
  const [failed, setFailed] = useState(false)
  const initials = player.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')
  return (
    <span className={`wwsp-face${hero ? ' wwsp-face--hero' : ''}`} aria-hidden="true">
      {failed ? initials : <img alt="" onError={() => setFailed(true)}
        src={`https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${player.player_id}.png&w=${hero ? '600&h=436' : '240&h=174'}`} />}
    </span>
  )
}

/** The family name as large as the room beside the photo allows. */
function nameSize(text: string): number {
  return Math.max(44, Math.min(96, Math.floor(NAME_WIDTH / (text.length * 0.49))))
}

function Section({ title, note }: { title: string; note?: string }) {
  return (
    <div className="wwsp-section-head">
      <h3>{title}</h3>
      <i aria-hidden="true" />
      {note && <span>{note}</span>}
    </div>
  )
}

function Split({ name, rule, games, z }: { name: string; rule: string; games: number; z: number | null }) {
  return (
    <div className="wwsp-split" data-split={name.toLowerCase()}>
      <div className="wwsp-split-name">
        {name}
        {games < SMALL_SAMPLE && <em className="wwsp-sample-flag">Small sample</em>}
      </div>
      <div className="wwsp-split-figure">
        <b>{posterZ(z)}</b>
        <span>Fantasy Z</span>
      </div>
      <div className="wwsp-split-numbers">
        <strong>{sampleName(games)}</strong>
        <span>{rule.charAt(0).toUpperCase() + rule.slice(1)}</span>
      </div>
    </div>
  )
}

const isScore = (z: number | undefined, text: string): z is number =>
  z !== undefined && Number.isFinite(z) && text !== '—'

function zTextColor(z: number): string | undefined {
  const magnitude = Math.abs(z)
  if (magnitude < FLAT_Z) return undefined
  const intensity = 0.18 + 0.82 * Math.min(magnitude / 2.5, 1)
  const neutral = [243, 246, 252]
  const tint = z > 0 ? [75, 230, 141] : [255, 104, 126]
  return `rgb(${neutral.map((value, i) => Math.round(value + (tint[i] - value) * intensity)).join(', ')})`
}

/** The cell's wash, as in the player report's windows: its Z as a tint. */
function heatWash(z: number): CSSProperties | undefined {
  if (Math.abs(z) < FLAT_Z) return undefined
  const strength = Math.min(Math.abs(z) / 2.5, 1)
  return { background: `rgba(${z > 0 ? '74, 222, 128' : '239, 68, 68'}, ${(0.04 + strength * 0.2).toFixed(3)})` }
}

function StatCell({ cat, value, group, z }: { cat: string; value: number; group: GroupLine; z?: number }) {
  const fields = SHOT_FIELDS[cat]
  const made = fields && group.totals[fields[0]]
  const attempts = fields && group.totals[fields[1]]
  const text = valueText(cat, value)
  const score = isScore(z, text) ? z : undefined
  return (
    <td style={score === undefined ? undefined : heatWash(score)}>
      <div className="wwsp-reading">
        <strong className="wwsp-z-value" data-z={score} style={score === undefined ? undefined : { color: zTextColor(score) }}>{text}</strong>
        {group.games > 0 && Number.isFinite(made) && Number.isFinite(attempts) &&
          <small>{(made / group.games).toFixed(1)}/{(attempts / group.games).toFixed(1)}</small>}
      </div>
    </td>
  )
}

/** The recap's chip, its number kept white until the green is truly bright:
 * these chips are full cells, where ink on a mid green reads as switched off. */
function changeChip(z: number): CSSProperties | undefined {
  if (Math.abs(z) < FLAT_Z) return undefined
  const chip = zChipStyle(z)
  return z < 1.5 ? { ...chip, color: 'rgb(255, 255, 255)' } : chip
}

/** The change is what the poster is about, so it gets the recap's solid chip. */
function ChangeCell({ text, z }: { text: string; z?: number }) {
  const score = isScore(z, text) ? z : undefined
  return (
    <td>
      <strong className="wwsp-z-value wwsp-chip" data-z={score}
        style={score === undefined ? undefined : changeChip(score)}>{text}</strong>
    </td>
  )
}

/** A portrait poster in the Daily Recap's look, large enough to read in a
 * chat on a phone. One look whatever the theme, like the recap. */
export function WithWithoutShareCard({
  row, columns, compared, modeLabel, teamAbbr, season, period, position, weights, fontCss,
}: WithWithoutShareCardProps & { fontCss?: string }) {
  const { player, withGroup, withoutGroup } = row
  const family = familyName(player.name)
  const given = player.name.trim().slice(0, -family.length).trim()
  const categories = columns.filter(cat => cat !== 'MIN' && cat !== 'USG%')
  const withPer36 = pointsPer36(withGroup)
  const withoutPer36 = pointsPer36(withoutGroup)
  const zChange = row.zDelta ?? 0
  const context = [
    { key: 'MIN', label: 'Minutes / game', withValue: row.withVals.MIN, withoutValue: row.withoutVals.MIN, delta: row.deltas.MIN },
    { key: 'USG%', label: 'Usage', withValue: row.withVals['USG%'], withoutValue: row.withoutVals['USG%'], delta: row.deltas['USG%'] },
    { key: 'PTS/36', label: 'Points / 36 min', withValue: withPer36, withoutValue: withoutPer36, delta: withoutPer36 - withPer36 },
  ].filter(stat => Number.isFinite(stat.withValue) || Number.isFinite(stat.withoutValue))

  return (
    <article className="share-card share-card--recap wwsp-poster" aria-label="With / Without share poster">
      {fontCss && <style>{fontCss}</style>}
      <header className="wwsp-mast">
        <div className="wwsp-brand">
          <strong>With <i>/</i> Without</strong>
          <span>{period ? `${season} · ${period}` : `Fantasy League · ${season}`}</span>
        </div>
        <div className="wwsp-identity">
          <h2>
            {given && <><span className="wwsp-given">{given}</span>{' '}</>}
            <span className="wwsp-family" style={{ fontSize: nameSize(family) }}>{family}</span>
          </h2>
          <div className="wwsp-meta">
            <div className="wwsp-pro"><img src={nbaTeamLogoUrl(teamAbbr, 96)} alt="" /><span>{teamAbbr}{position ? ` · ${position}` : ''}</span></div>
            <b className={player.owner ? 'wwsp-owner' : 'wwsp-owner wwsp-owner--free'}>{player.owner ? player.owner.name : 'Fantasy free agent'}</b>
          </div>
        </div>
        <Face key={player.player_id} player={player} hero />
      </header>
      <div className="drc-hazard" aria-hidden="true" />

      <div className="wwsp-body">
        <section aria-label="Teammates in the comparison">
          <Section title="Compared with" />
          <ul className="wwsp-roster" data-count={compared.length}>
            {compared.map(teammate => (
              <li key={teammate.player_id}>
                <Face player={teammate} />
                <strong>{teammate.name}</strong>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label={`Games played by ${player.name}`}>
          <div className="wwsp-duel">
            <Split name="With" rule={compared.length === 1 ? 'Played' : 'All played'} games={withGroup.games} z={row.zWith} />
            <Split name="Without" rule={modeLabel ?? 'Sat'} games={withoutGroup.games} z={row.zWithout} />
          </div>
          <div className="wwsp-change" data-tone={changeTone(Math.abs(zChange) >= FLAT_Z ? Math.sign(zChange) : 0)}>
            <span>Fantasy Z change</span>
            <i aria-hidden="true" />
            <strong>{posterZ(row.zDelta)}</strong>
          </div>
        </section>

        {context.length > 0 && (
          <section aria-label="Playing time and scoring context">
            <Section title="Role & production" note="With → Without" />
            <div className="wwsp-context" style={{ gridTemplateColumns: `repeat(${context.length}, minmax(0, 1fr))` }}>
              {context.map(stat => (
                <div className="wwsp-metric" key={stat.key}>
                  <span>{stat.label}</span>
                  <div><b>{valueText(stat.key, stat.withValue)}</b><i>→</i><strong>{valueText(stat.key, stat.withoutValue)}</strong></div>
                  <small>{deltaText(stat.key, stat.delta)}</small>
                </div>
              ))}
            </div>
          </section>
        )}

        {categories.length > 0 && <section aria-label="Scoring categories">
          <Section title="Category breakdown" note="Per game unless %" />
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
                    <StatCell cat={cat} value={row.withVals[cat]} group={withGroup} z={withZ} />
                    <StatCell cat={cat} value={row.withoutVals[cat]} group={withoutGroup} z={withoutZ} />
                    <ChangeCell text={deltaText(cat, row.deltas[cat])} z={changeZ} />
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>}
      </div>
      {/* Not a <footer>: the dark site repaints every one of those. */}
      <div className="wwsp-foot">
        <span>Fantasy Z vs. the season rankings pool · Splits don’t show causation</span>
        <span>{weightsNote(weights)}</span>
        <span>Color: category Z vs. the season pool · Change color: shift in Z</span>
        <span>Percentage changes are point differences · Changes use unrounded values</span>
      </div>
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

/**
 * One report, shared from either the results cards or the results table.
 * `evenRow` is the row with every category counting the same, which the image
 * starts with; `row` follows the reader's `weights`.
 */
export function WithWithoutShareButton({ sheet = false, evenRow, weights, ...shown }: WithWithoutShareCardProps & { sheet?: boolean; evenRow: TeammateRow }) {
  const [fontCss, setFontCss] = useState<string | null>()
  const shareWeights = useShareWeights(weights)
  const props = { ...shown, row: shareWeights.on ? shown.row : evenRow, weights: shareWeights.weights }
  const { row, compared, modeLabel, columns, season, period, teamAbbr, position } = props
  const names = compared.map(player => player.name).join(' & ')
  const shareText = buildWithWithoutMessage(
    row.player.name, names, modeLabel, row.zDelta, row.withGroup.games, row.withoutGroup.games, withWithoutShareUrl(), period,
  )
  const contentKey = JSON.stringify([
    row.player.player_id, row.player.name, row.player.owner?.name, compared, modeLabel, columns,
    season, period, teamAbbr, position, row.withGroup, row.withoutGroup, row.withVals, row.withoutVals, row.deltas,
    row.withCategoryZ, row.withoutCategoryZ, row.zWith, row.zWithout, row.zDelta,
  ])
  return (
    <ShareCardButton
      title={`${row.player.name} without ${names}`}
      shareText={shareText}
      contentKey={contentKey}
      weights={shareWeights}
      pending={fontCss === undefined}
      sheet={sheet}
      renderCard={() => <PosterLoader {...props} fontCss={fontCss} onFonts={setFontCss} />}
    />
  )
}
