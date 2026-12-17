import { CATEGORY_LABELS, type RankingCategory } from '../../utils/playerRankings'
import { getHeatmapColor, getTextColor } from '../../utils/colorUtils'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { categoriesLed, categoryLeader, type LeaguePlace, type RosterSummary } from './rosterMath'
import { categoryDelta, categoryValue, ordinal, signed } from './format'

export type BoardKey = RankingCategory | 'total'

export interface BoardLine {
  summary: RosterSummary
  places: Record<BoardKey, LeaguePlace>
}

export interface BoardRow {
  id: string
  letter: string
  color: string
  name: string
  now: BoardLine
  /** The roster before its changes; null when there is nothing to measure against. */
  before: BoardLine | null
  /** A change being tried (a player under the pointer), not made yet. */
  preview: (BoardLine & { label: string }) | null
}

interface Props {
  rows: BoardRow[]
  categories: RankingCategory[]
  reverseCategories: Set<RankingCategory>
  /** Categories that count (weight above 0). */
  counted: Set<RankingCategory>
  active: { id: string; cat: BoardKey } | null
  onCell: (id: string, cat: BoardKey) => void
}

const valueOf = (summary: RosterSummary, cat: BoardKey) => (cat === 'total' ? summary.totalZ : summary.lines[cat].value)

/** 1 for the top of the league, 0 for the bottom. */
const standing = ({ rank, of }: LeaguePlace) => (of > 1 ? 1 - (rank - 1) / (of - 1) : 0.5)

/**
 * The answer, always in view: a row per roster, a cell per category, coloured
 * by where the roster would stand in the league. An edited roster shows what
 * its changes did; a player under the pointer shows what he would do.
 */
export function RosterBoard({ rows, categories, reverseCategories, counted, active, onCell }: Props) {
  const dark = useIsDarkTheme()
  const shown = rows.map(row => row.preview ?? row.now)
  const summaries = shown.map(line => line.summary)
  const countedCats = categories.filter(cat => counted.has(cat))
  const led = categoriesLed(summaries, countedCats, reverseCategories)
  const keys: BoardKey[] = ['total', ...categories]

  return (
    <section className="rl-board" aria-label="Category scoreboard">
      <div className="rl-board-scroll">
        <table className="rl-bd">
          <thead>
            <tr>
              <th scope="col" className="rl-bd-corner">Roster</th>
              {keys.map(cat => (
                <th key={cat} scope="col" className={cat !== 'total' && !counted.has(cat) ? 'rl-bd-punted' : undefined}>
                  {cat === 'total' ? 'Z' : (CATEGORY_LABELS[cat] ?? cat)}
                  {cat !== 'total' && !counted.has(cat) && <span className="rl-bd-punt"> punt</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const line = shown[index]
              // A preview is measured against the roster as it is; a made change against the roster before it.
              const reference = row.preview ? row.now : row.before
              return (
                <tr key={row.id} className={row.preview ? 'rl-bd-previewing' : undefined} style={{ '--rl-color': row.color } as React.CSSProperties}>
                  <th scope="row" className="rl-bd-roster">
                    <span className="rl-letter rl-letter-sm" aria-hidden="true">{row.letter}</span>
                    <span className="rl-bd-roster-text">
                      <span className="rl-bd-name">{row.name}</span>
                      <span className="rl-bd-sub">
                        {row.preview
                          ? row.preview.label
                          : rows.length > 1
                            ? `leads ${led[index]} of ${countedCats.length}`
                            : `${line.summary.size} players`}
                      </span>
                    </span>
                  </th>
                  {keys.map(cat => {
                    const punted = cat !== 'total' && !counted.has(cat)
                    const reverse = cat !== 'total' && reverseCategories.has(cat)
                    const value = valueOf(line.summary, cat)
                    const place = line.places[cat]
                    const level = standing(place)
                    const delta = reference ? value - valueOf(reference.summary, cat) : 0
                    const deltaText = cat === 'total' ? (Math.abs(delta) < 0.005 ? '' : signed(delta)) : categoryDelta(cat, delta)
                    const better = reverse ? delta < 0 : delta > 0
                    const placeBefore = reference?.places[cat]
                    const moved = placeBefore != null && placeBefore.rank !== place.rank
                    const leader = !punted && categoryLeader(summaries, cat, reverseCategories) === index
                    const on = active?.id === row.id && active.cat === cat
                    const label = cat === 'total' ? 'Overall Z' : (CATEGORY_LABELS[cat] ?? cat)
                    const text = cat === 'total' ? signed(value) : categoryValue(cat, value)
                    return (
                      <td key={cat} className={punted ? 'rl-bd-punted' : undefined}>
                        <button
                          type="button"
                          className={`rl-bd-cell${leader ? ' rl-bd-lead' : ''}${on ? ' rl-bd-on' : ''}`}
                          style={punted ? undefined : { background: getHeatmapColor(level, dark), color: getTextColor(level, dark) }}
                          aria-pressed={on}
                          aria-label={`${row.name}, ${label}: ${text}, ${ordinal(place.rank)} of ${place.of}${deltaText ? `, ${deltaText}` : ''}. Find players for it.`}
                          title={`${label}: ${ordinal(place.rank)} of ${place.of}${moved && placeBefore ? ` (was ${ordinal(placeBefore.rank)})` : ''}${cat !== 'total' ? ` · Z ${signed(line.summary.lines[cat].z)}` : ''}\nClick to find players who help here`}
                          onClick={() => onCell(row.id, cat)}
                        >
                          <span className="rl-bd-value mr-num">{text}</span>
                          <span className="rl-bd-meta mr-num">
                            {moved && placeBefore ? `${placeBefore.rank}→${ordinal(place.rank)}` : ordinal(place.rank)}
                            {deltaText && (
                              <span className="rl-bd-delta">
                                <span aria-hidden="true">{better ? '▲' : '▼'}</span>{deltaText.slice(1)}
                              </span>
                            )}
                          </span>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
