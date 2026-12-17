import { CATEGORY_LABELS, type RankingCategory } from '../../utils/playerRankings'
import { categoriesLed, categoryLeader, type LeagueBaseline, type LeaguePlace, type RosterSummary } from './rosterMath'
import { categoryGap, categoryValue, ordinal, signed } from './format'

export interface CompareColumn {
  letter: string
  color: string
  name: string
  summary: RosterSummary
  places: Record<RankingCategory | 'total', LeaguePlace>
}

interface Props {
  columns: CompareColumn[]
  categories: RankingCategory[]
  reverseCategories: Set<RankingCategory>
  /** Categories that count (weight above 0); a punted one is shown, dimmed, and leads nothing. */
  counted: Set<RankingCategory>
  baselines: LeagueBaseline[]
  perPlayer: boolean
}

type ColorVar = React.CSSProperties & { '--rl-color': string }
const colorOf = (column: CompareColumn): ColorVar => ({ '--rl-color': column.color })

// Top and bottom third of the league get a colour; the middle stays quiet.
function placeTone({ rank, of }: LeaguePlace): string {
  if (rank <= Math.ceil(of / 3)) return 'rl-place-top'
  if (rank > of - Math.floor(of / 3)) return 'rl-place-low'
  return ''
}

const MIN_BAR = 6

/**
 * Bar length of a value on the league's own scale in a category: the weakest
 * team's number is a stub, the strongest team's a full bar.
 */
function barScale(columns: CompareColumn[], baselines: LeagueBaseline[], cat: RankingCategory, reverse: boolean) {
  const values = [...baselines.map(b => b.summary), ...columns.map(c => c.summary)].map(s => s.lines[cat].value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  return (value: number) => {
    if (max === min) return 100
    const share = (value - min) / (max - min)
    return MIN_BAR + (100 - MIN_BAR) * (reverse ? 1 - share : share)
  }
}

/** The same scale for the overall Z-score. */
function totalScale(columns: CompareColumn[], baselines: LeagueBaseline[]) {
  const values = [...baselines.map(b => b.summary), ...columns.map(c => c.summary)].map(s => s.totalZ)
  const min = Math.min(...values)
  const max = Math.max(...values)
  return (value: number) => (max === min ? 100 : MIN_BAR + (100 - MIN_BAR) * (value - min) / (max - min))
}

function Place({ place }: { place: LeaguePlace }) {
  return <span className={`rl-place ${placeTone(place)}`}>{ordinal(place.rank)} of {place.of}</span>
}

function Meta({ z, place }: { z: number; place: LeaguePlace }) {
  return (
    <span className="rl-meta">
      <span className={`mr-num ${z >= 0 ? 'rl-up' : 'rl-down'}`}>Z {signed(z)}</span>
      <Place place={place} />
    </span>
  )
}

// A lead too small for one decimal still reads as a lead, not as +0.0.
function leadGap(cat: RankingCategory, gap: number): string {
  const text = categoryGap(cat, gap)
  return text === '+0.0' ? '<0.1' : text
}

/** Two rosters: one against the other, category by category. */
function HeadToHead({ columns, categories, reverseCategories, counted, baselines }: Omit<Props, 'perPlayer'>) {
  const [a, b] = columns
  const summaries = [a.summary, b.summary]
  const countedCats = categories.filter(cat => counted.has(cat))
  const led = categoriesLed(summaries, countedCats, reverseCategories)
  const totalLeader = categoryLeader(summaries, 'total')
  const zScale = totalScale(columns, baselines)

  const side = (column: CompareColumn, index: number) => (
    <div className={`rl-h2h-team ${index === 0 ? 'rl-side-a' : 'rl-side-b'}`} style={colorOf(column)}>
      <span className="rl-letter" aria-hidden="true">{column.letter}</span>
      <span className="rl-h2h-team-text">
        <span className="rl-h2h-name">{column.name}</span>
        <span className="rl-h2h-team-sub">
          <span className={`mr-num ${column.summary.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>Z {signed(column.summary.totalZ)}</span>
          {' · '}{ordinal(column.places.total.rank)} of {column.places.total.of}
        </span>
      </span>
    </div>
  )

  return (
    <>
      <div className="rl-h2h-head">
        {side(a, 0)}
        <div className="rl-h2h-score" aria-label={`Categories led: ${a.letter} ${led[0]}, ${b.letter} ${led[1]}`}>
          <span className={`rl-h2h-num mr-num ${led[0] > led[1] ? 'rl-h2h-win' : ''}`} style={colorOf(a)}>{led[0]}</span>
          <span className="rl-h2h-dash">–</span>
          <span className={`rl-h2h-num mr-num ${led[1] > led[0] ? 'rl-h2h-win' : ''}`} style={colorOf(b)}>{led[1]}</span>
          <span className="rl-h2h-score-sub">categories</span>
        </div>
        {side(b, 1)}
      </div>

      <ul className="rl-h2h-rows">
        <li className="rl-h2h-row rl-h2h-total">
          {[a, b].map((column, index) => {
            const state = totalLeader === index ? 'rl-half-win' : totalLeader == null ? '' : 'rl-half-lose'
            const half = (
              <div key={column.letter} className={`rl-half ${index === 0 ? 'rl-side-a' : 'rl-side-b'} ${state}`} style={colorOf(column)}>
                <span className="rl-half-num">
                  <span className="rl-value mr-num">{signed(column.summary.totalZ)}</span>
                  <span className="rl-meta"><Place place={column.places.total} /></span>
                </span>
                <span className="rl-track" aria-hidden="true">
                  <span className="rl-track-fill" style={{ width: `${zScale(column.summary.totalZ)}%` }} />
                </span>
              </div>
            )
            return index === 0 ? [half, (
              <div key="cat" className="rl-h2h-cat">
                <span className="rl-h2h-cat-name">Overall Z</span>
                {totalLeader != null && (
                  <span className="rl-h2h-gap mr-num" style={colorOf(columns[totalLeader])}>
                    {columns[totalLeader].letter} +{Math.abs(b.summary.totalZ - a.summary.totalZ).toFixed(2)}
                  </span>
                )}
              </div>
            )] : half
          })}
        </li>
        {categories.map(cat => {
          const reverse = reverseCategories.has(cat)
          const scale = barScale(columns, baselines, cat, reverse)
          const punted = !counted.has(cat)
          const leader = punted ? null : categoryLeader(summaries, cat, reverseCategories)
          const gap = b.summary.lines[cat].value - a.summary.lines[cat].value
          const half = (column: CompareColumn, index: number) => {
            const line = column.summary.lines[cat]
            const state = leader === index ? 'rl-half-win' : leader == null ? '' : 'rl-half-lose'
            return (
              <div className={`rl-half ${index === 0 ? 'rl-side-a' : 'rl-side-b'} ${state}`} style={colorOf(column)}>
                <span className="rl-half-num">
                  <span className="rl-value mr-num">{categoryValue(cat, line.value)}</span>
                  <Meta z={line.z} place={column.places[cat]} />
                </span>
                <span className="rl-track" aria-hidden="true">
                  <span className="rl-track-fill" style={{ width: `${scale(line.value)}%` }} />
                </span>
              </div>
            )
          }
          return (
            <li key={cat} className={`rl-h2h-row${punted ? ' rl-punted' : ''}`}>
              {half(a, 0)}
              <div className="rl-h2h-cat">
                <span className="rl-h2h-cat-name">{CATEGORY_LABELS[cat] ?? cat}</span>
                {punted && <span className="rl-punt-tag">punt</span>}
                {leader != null && (
                  <span className="rl-h2h-gap mr-num" style={colorOf(columns[leader])}>
                    {columns[leader].letter} {leadGap(cat, Math.abs(gap))}
                  </span>
                )}
              </div>
              {half(b, 1)}
            </li>
          )
        })}
      </ul>

    </>
  )
}

/** One roster, or three and more: a card per category, a bar per roster. */
function CategoryCards({ columns, categories, reverseCategories, counted, baselines }: Omit<Props, 'perPlayer'>) {
  const summaries = columns.map(c => c.summary)
  const countedCats = categories.filter(cat => counted.has(cat))
  const led = categoriesLed(summaries, countedCats, reverseCategories)
  const totalLeader = categoryLeader(summaries, 'total')
  const zScale = totalScale(columns, baselines)
  return (
    <>
      <div className="rl-totals">
        {columns.map((c, i) => (
          <div key={c.letter} className={`rl-total ${totalLeader === i ? 'rl-total-lead' : ''}`} style={colorOf(c)}>
            <span className="rl-letter" aria-hidden="true">{c.letter}</span>
            <span className="rl-h2h-team-text">
              <span className="rl-h2h-name">{c.name}</span>
              <span className="rl-h2h-team-sub">
                <span className={`mr-num ${c.summary.totalZ >= 0 ? 'rl-up' : 'rl-down'}`}>Z {signed(c.summary.totalZ)}</span>
                {' · '}{ordinal(c.places.total.rank)} of {c.places.total.of}
                {columns.length > 1 && ` · leads ${led[i]} of ${countedCats.length}`}
              </span>
            </span>
          </div>
        ))}
      </div>
      <div className="rl-cat-grid">
        <div className="rl-cat-card rl-cat-total">
          <span className="rl-cat-name">Overall Z-score</span>
          {columns.map((c, i) => {
            const state = totalLeader === i ? 'rl-half-win' : totalLeader == null ? '' : 'rl-half-lose'
            return (
              <div key={c.letter} className={`rl-cat-line ${state}`} style={colorOf(c)}>
                <span className="rl-letter rl-letter-sm" aria-hidden="true">{c.letter}</span>
                <span className="rl-cat-main">
                  <span className="rl-cat-top">
                    <span className="rl-value mr-num">{signed(c.summary.totalZ)}</span>
                    <span className="rl-meta"><Place place={c.places.total} /></span>
                  </span>
                  <span className="rl-track" aria-hidden="true">
                    <span className="rl-track-fill" style={{ width: `${zScale(c.summary.totalZ)}%` }} />
                  </span>
                </span>
              </div>
            )
          })}
        </div>
        {categories.map(cat => {
          const scale = barScale(columns, baselines, cat, reverseCategories.has(cat))
          const punted = !counted.has(cat)
          const leader = punted ? null : categoryLeader(summaries, cat, reverseCategories)
          return (
            <div key={cat} className={`rl-cat-card${punted ? ' rl-punted' : ''}`}>
              <span className="rl-cat-name">{CATEGORY_LABELS[cat] ?? cat}{punted && <span className="rl-punt-tag">punt</span>}</span>
              {columns.map((c, i) => {
                const line = c.summary.lines[cat]
                const state = leader === i ? 'rl-half-win' : leader == null ? '' : 'rl-half-lose'
                return (
                  <div key={c.letter} className={`rl-cat-line ${state}`} style={colorOf(c)}>
                    <span className="rl-letter rl-letter-sm" aria-hidden="true">{c.letter}</span>
                    <span className="rl-cat-main">
                      <span className="rl-cat-top">
                        <span className="rl-value mr-num">{categoryValue(cat, line.value)}</span>
                        <Meta z={line.z} place={c.places[cat]} />
                      </span>
                      <span className="rl-track" aria-hidden="true">
                        <span className="rl-track-fill" style={{ width: `${scale(line.value)}%` }} />
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </>
  )
}

export function RosterCompare(props: Props) {
  const { columns, perPlayer } = props
  return (
    <section className="rl-compare" data-count={columns.length} aria-label="Category comparison">
      {columns.length === 2 ? <HeadToHead {...props} /> : <CategoryCards {...props} />}
      <p className="rl-note">
        {perPlayer
          ? 'Numbers are the roster\'s average player per game.'
          : 'Numbers are the roster\'s players added up, per game.'}
        {' '}A full bar is the best team in the league in that category, a stub the weakest; each team is counted
        by its best players at the chosen size. FG% and FT% are makes over attempts of the whole roster.
      </p>
    </section>
  )
}
