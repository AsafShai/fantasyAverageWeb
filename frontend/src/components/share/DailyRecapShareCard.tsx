import type { ReactNode } from 'react'
import { familyName, zChipStyle } from './recapStarters'
import type { DailyRecap, RecapMove, RecapPlayer, RecapStat, RecapSurpriseSide, RecapTeam } from '../../utils/dailyRecap'
import { placesMoved, signedPoints } from '../../utils/dailyRecap'
import { signedZ } from '../boxScores/linesOfTheNightFormat'
import { weightsNote, type CategoryWeights } from '../../utils/categoryWeights'
import './ShareCard.css'
import './DailyRecapShareCard.css'

interface DailyRecapShareCardProps {
  /** Site theme when the menu opened. The poster has one look and ignores it. */
  dark: boolean
  subtitle: string
  /** Small line under the date: games that night, and teams that played
   * when some did not. */
  note?: string
  /** Some teams had no games and are out of the night's ranking. */
  teamsLeftOut?: boolean
  /** The night had no NBA games: one block says so instead of the sections. */
  offNight?: boolean
  recap: DailyRecap
  /** The category weights behind the night Z's. Undefined: even. */
  weights?: CategoryWeights
  /** `@font-face` rules for the poster's typefaces (recapFonts.ts). Without
   * them the card falls back to the system's condensed faces. */
  fontCss?: string
}

/** ESPN's resizer, at twice the largest tile (120px) for the 2x export. */
function headshot(id: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${id}.png&w=240&h=174`
}

function toneClass(value: number): string | undefined {
  if (value > 0) return 'drc-up'
  if (value < 0) return 'drc-down'
  return undefined
}

function signedValue(value: string): number {
  const parsed = Number(value.replace('−', '-'))
  return Number.isFinite(parsed) ? parsed : 0
}

/** Night Z with a true minus, like every other negative on the poster. */
function signedNight(z: number): string {
  // A night that rounds to zero is "0.00", never "−0.00".
  if (Number(Math.abs(z).toFixed(2)) === 0) return '0.00'
  return signedZ(z).replace('-', '−')
}

const ICONS = {
  trophy: <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />,
  frost: <path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 4l3 3 3-3M9 20l3-3 3 3" />,
  rise: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  fall: <path d="M3 7l6 6 4-4 8 8M15 17h6v-6" />,
  flame: <path d="M12 22c4 0 7-3 7-7 0-3-2-5-3-7-1 2-2 3-3 3 0-3-1-6-4-9 0 4-4 7-4 13 0 4 3 7 7 7z" />,
  tag: <><path d="M3 12V4h8l10 10-8 8L3 12z" /><circle cx="7.5" cy="8.5" r="1.5" /></>,
  down: <><circle cx="12" cy="12" r="9" /><path d="M12 7v10M8 13l4 4 4-4" /></>,
  bench: <path d="M3 10h18M3 14h18M5 14v6M19 14v6M6 10V5M18 10V5" />,
  pickup: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v9M7.5 12h9" /></>,
  boom: <path d="M12 2l2.2 5.6L20 5l-2.6 5.8L23 13l-5.6 1.6L19 21l-5.4-3.2L12 23l-1.6-5.2L5 21l1.6-6.4L1 13l5.6-2.2L4 5l5.8 2.6L12 2z" />,
  bust: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M13 3l-3 6 4 3-3 5 2 4" /></>,
  swap: <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />,
  sum: <path d="M18 6V4H6l7 8-7 8h12v-2" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

/** Drawn marks, not emoji: an emoji paints differently on every phone and
 * wider in the export than the DOM measured it. */
export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="drc-icon" data-icon={name} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </svg>
  )
}

export function Kicker({ icon, children, iconLast = false }: { icon: IconName; children: string; iconLast?: boolean }) {
  return (
    <div className="drc-kicker">
      {!iconLast && <Icon name={icon} />}
      <span>{children}</span>
      {iconLast && <Icon name={icon} />}
    </div>
  )
}

export function Strip({ stats, variant, signed = false }: { stats: RecapStat[]; variant: string; signed?: boolean }) {
  if (stats.length === 0) return null
  return (
    <div className={`drc-strip ${variant}`}>
      {stats.map(stat => (
        <div key={stat.label}>
          <b>{stat.label}</b>
          {stat.mark
            ? <span><mark className={`drc-mark drc-mark--${stat.mark.sign} drc-mark--${stat.mark.level}${stat.value.length > 4 ? ' drc-mark--wide' : ''}`}>{stat.value}</mark></span>
            : <span className={signed ? toneClass(signedValue(stat.value)) : undefined}>{stat.value}</span>}
        </div>
      ))}
    </div>
  )
}

function TeamHalf({ side, team, empty }: { side: 'best' | 'worst'; team: RecapTeam | null; empty: string }) {
  const best = side === 'best'
  const id = (
    <div className="drc-half-id">
      {team ? <div className="drc-team">{team.name}</div> : <p className="drc-empty">{empty}</p>}
    </div>
  )
  const figure = team && (
    <div className="drc-figure">
      <div className="drc-total">{signedNight(team.averageZ)}</div>
      <div className="drc-units"><span>Avg Z</span><span>Starters</span></div>
    </div>
  )
  return (
    <div className={`drc-half drc-half--${side}`}>
      <Kicker icon={best ? 'trophy' : 'frost'} iconLast={!best}>{best ? 'Best team of the night' : 'Worst team of the night'}</Kicker>
      <div className="drc-half-top">
        {best ? <>{id}{figure}</> : <>{figure}{id}</>}
      </div>
      {team && (
        <ul className="drc-starters">
          {team.starters.map((starter, index) => (
            <li key={`${starter.id}-${index}`}>
              <img className="drc-avatar" src={headshot(starter.id)} alt="" />
              <span className="drc-starter-name">{familyName(starter.name)}</span>
              <span className="drc-z" style={zChipStyle(starter.z)}>{signedNight(starter.z)}</span>
            </li>
          ))}
        </ul>
      )}
      {/* The average again, a category at a time. */}
      {team && <Strip variant="drc-strip--teamz" stats={team.categories} signed />}
    </div>
  )
}

/** The biggest move of the night. One team has the block to itself, with its
 * category strip. Teams tied on the points share it: a row each, with only
 * the categories that moved, under the one figure they have in common. */
function MoveCard({ dir, moves, empty }: { dir: 'up' | 'down'; moves: RecapMove[]; empty: string }) {
  const [move] = moves
  const shared = moves.length > 1
  const places = move ? placesMoved(move.rankDelta) : ''
  const rows = moves.map(team => ({
    team,
    moved: team.rankDelta ? placesMoved(team.rankDelta) : '',
    categories: team.categories.filter(category => category.delta !== 0),
  }))
  // While every team has one category and kept its place, the category follows
  // the name on its line. Otherwise every row puts the categories under the
  // name, so the block reads as one list.
  const stacked = rows.some(row => row.moved || row.categories.length > 1)
  const figure = move ? signedPoints(move.totalDelta) : ''
  // "+2" is the figure at full size; "−2.5" and "+10.5" each step down.
  const figureSize = figure.length >= 5 ? ' drc-delta--xlong' : figure.length > 2 ? ' drc-delta--long' : ''
  return (
    <div className={`drc-move drc-move--${dir}${shared ? ' drc-move--shared' : ''}`}>
      <div className="drc-move-id">
        <div className="drc-move-head">
          <Kicker icon={dir === 'up' ? 'rise' : 'fall'}>{dir === 'up' ? 'Biggest rise' : 'Biggest fall'}</Kicker>
          {shared && <span className="drc-tied">{moves.length} teams tied</span>}
        </div>
        <div className="drc-move-body">
          {!move ? <p className="drc-empty">{empty}</p> : shared ? (
            <ul className={`drc-tie${stacked ? ' drc-tie--stack' : ''}${moves.length >= 4 ? ' drc-tie--many' : ''}`}>
              {rows.map(({ team, moved, categories }) => (
                <li key={team.teamId}>
                  <div className="drc-tie-top">
                    <div className="drc-team">{team.name}</div>
                    {moved && <span className="drc-tie-places">{moved}</span>}
                  </div>
                  <div className="drc-tie-cats">
                    {categories.map(category => (
                      <span key={category.category}>
                        <b>{category.category}</b> <i className={toneClass(category.delta)}>{signedPoints(category.delta)}</i>
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <>
              <div className="drc-team">{move.name}</div>
              {places && <div className="drc-places">{places}</div>}
              <Strip
                signed
                variant="drc-strip--deltas"
                stats={move.categories.map(category => ({ label: category.category, value: signedPoints(category.delta) }))}
              />
            </>
          )}
        </div>
      </div>
      {move && (
        <div className={`drc-delta${figureSize}`}>
          <strong>{figure}</strong>
          <span>PTS{shared && <><br />each</>}</span>
        </div>
      )}
    </div>
  )
}

const LINEUP: Record<'started' | 'bench' | 'ir', { tone: string; label: string }> = {
  started: { tone: 'drc-pill--start', label: 'Started' },
  bench: { tone: 'drc-pill--bench', label: 'Bench' },
  ir: { tone: 'drc-pill--ir', label: 'IR' },
}

/** The lineup light: a dot and the word, so it does not rest on color alone.
 * Always on its own line under the team, the same place on every row. */
function LineupPill({ lineup }: { lineup: RecapPlayer['lineup'] }) {
  if (!lineup) return null
  return <span className={`drc-pill ${LINEUP[lineup].tone}`}><i />{LINEUP[lineup].label}</span>
}

function Who({ name, meta, lineup, display = false }: {
  name: string
  meta: string
  lineup: RecapPlayer['lineup']
  display?: boolean
}) {
  return (
    <div className="drc-who">
      <div className={`drc-name${display ? ' drc-name--display' : ''}`}>{name}</div>
      <div className="drc-meta">{meta}</div>
      <LineupPill lineup={lineup} />
    </div>
  )
}

/** Two scales share the poster, so every score carries its label. */
function Score({ label, value, text }: { label: 'Night Z' | 'Surprise'; value: number; text: string }) {
  return (
    <div className="drc-score">
      <b>{label}</b>
      <span className={toneClass(value)}>{text}</span>
    </div>
  )
}

function playerMeta(player: RecapPlayer): string {
  return `${player.nbaTeam} ${player.home ? 'vs' : '@'} ${player.opponent} · ${player.fantasyTeamName ?? player.fantasyTeam ?? 'FA'}`
}

function LinesPanel({ title, icon, players, empty, paper = false, markLineup = false }: {
  title: string
  icon: IconName
  players: RecapPlayer[]
  empty: string
  paper?: boolean
  markLineup?: boolean
}) {
  const [first, ...rest] = players
  return (
    <div className={`drc-panel${paper ? ' drc-panel--paper' : ''}`}>
      <div className="drc-panel-head">
        <Icon name={icon} size={32} />
        <div className="drc-panel-title">{title}</div>
        <div className="drc-panel-rule" />
      </div>
      {!first ? <p className="drc-empty">{empty}</p> : (
        <>
          <div className="drc-hero">
            <div className="drc-hero-face">
              <img src={headshot(first.id)} alt="" />
              <div className="drc-hero-n">1</div>
            </div>
            <Who display name={first.name} meta={playerMeta(first)} lineup={markLineup ? first.lineup : null} />
            <Score label="Night Z" value={first.z} text={signedNight(first.z)} />
          </div>
          <Strip variant="drc-strip--line drc-strip--hero" stats={first.stats} />
          {rest.map((player, index) => (
            <div key={player.id} className="drc-row">
              <div className="drc-row-top">
                <div className="drc-n">{index + 2}</div>
                <img className="drc-avatar" src={headshot(player.id)} alt="" />
                <Who name={player.name} meta={playerMeta(player)} lineup={markLineup ? player.lineup : null} />
                <Score label="Night Z" value={player.z} text={signedNight(player.z)} />
              </div>
              <Strip variant="drc-strip--line" stats={player.stats} />
            </div>
          ))}
        </>
      )}
    </div>
  )
}

/** One player under a colored head: the worst starter (red), the best bench
 * (green) and, on a night there is one, the best pickup (the brand's blue to
 * purple). `tag` sits at the end of the head: when he was picked up. `light`
 * adds the lineup light under his name, where the title does not already say
 * whether he started. */
function SoloCard({ dir, title, icon, player, empty, tag, light = false }: {
  dir: 'up' | 'down' | 'pick'
  title: string
  icon: IconName
  player: RecapPlayer | null
  empty: string
  tag?: string
  light?: boolean
}) {
  return (
    <div className={`drc-solo drc-solo--${dir}`}>
      <div className="drc-solo-head"><Kicker icon={icon}>{title}</Kicker>{tag && <span className="drc-solo-tag">{tag}</span>}</div>
      <div className="drc-solo-body">
        {player ? (
          <>
            <div className="drc-solo-top">
              <img className="drc-solo-face" src={headshot(player.id)} alt="" />
              <div className="drc-who">
                <div className="drc-name drc-name--display">{player.name}</div>
                <div className="drc-meta">{playerMeta(player)}</div>
                {light && <LineupPill lineup={player.lineup} />}
              </div>
              <Score label="Night Z" value={player.z} text={signedNight(player.z)} />
            </div>
            <Strip variant="drc-strip--line drc-strip--solo" stats={player.stats} />
          </>
        ) : <p className="drc-empty">{empty}</p>}
      </div>
    </div>
  )
}

function SurprisePanel({ dir, side }: { dir: 'up' | 'down'; side: RecapSurpriseSide }) {
  const capped = side.total > side.shown.length
  return (
    <div className={`drc-boom drc-boom--${dir}`}>
      <div className="drc-band">
        <Icon name={dir === 'up' ? 'boom' : 'bust'} size={42} />
        <div className="drc-band-word">{dir === 'up' ? 'Boom' : 'Bust'}</div>
        <div className="drc-band-lines" aria-hidden="true" />
        {capped && <div className="drc-band-cap">top {side.shown.length} of</div>}
        <div className="drc-band-count">{side.total}</div>
      </div>
      {side.shown.length === 0 ? <p className="drc-empty">None cleared the bar</p> : side.shown.map(row => (
        <div key={row.id} className="drc-brow">
          <div className="drc-brow-top">
            <div className="drc-face"><img src={headshot(String(row.id))} alt="" /></div>
            <Who
              display
              name={row.name}
              meta={`${row.home ? 'vs' : '@'} ${row.opponent} · ${row.fantasyTeamName ?? row.fantasyTeam ?? 'FA'}`}
              lineup={row.lineup}
            />
            <Score label="Surprise" value={row.score} text={signedPoints(row.score)} />
          </div>
          <Strip variant="drc-strip--line" stats={row.stats} />
        </div>
      ))}
      {side.more.length > 0 && (
        <p className="drc-more" data-testid={`recap-more-${dir}`}>
          {side.more.map((row, index) => (
            <span key={row.id}>{row.name} <i>{signedPoints(row.score)}</i>{index < side.more.length - 1 ? ',' : ''}</span>
          ))}
        </p>
      )}
      <div className="drc-fill" aria-hidden="true" />
    </div>
  )
}

function ReportHead({ subtitle, note }: { subtitle: string; note?: string }) {
  return (
    <header className="drc-head">
      <div className="drc-headline">
        <div className="drc-title">Fantasy Daily <span>Recap</span></div>
        <div className="drc-brandbox">
          <div className="drc-brand">Fantasy League</div>
          <div className={`drc-date${subtitle.length > 14 ? ' drc-date--long' : ''}`}>{subtitle}</div>
          {note && <div className="drc-night">{note}</div>}
        </div>
      </div>
      <div className="drc-hazard" aria-hidden="true" />
    </header>
  )
}

/** One poster: five rows, two sections each. A night without NBA games has
 * nothing to rank or list, so it is the masthead and one block. */
export const DailyRecapShareCard = ({ subtitle, note, teamsLeftOut, offNight, recap, weights, fontCss }: DailyRecapShareCardProps) => {
  if (offNight) {
    return (
      <div className="share-card share-card--recap">
        {fontCss && <style>{fontCss}</style>}
        <ReportHead subtitle={subtitle} note={note} />
        <section className="drc-offnight" data-testid="recap-off-night">
          <div className="drc-offnight-word">No NBA games</div>
          <p className="drc-offnight-line">Nothing was played this night, so there is nothing to recap.</p>
        </section>
      </div>
    )
  }
  return (
    <div className="share-card share-card--recap">
      {fontCss && <style>{fontCss}</style>}
      <ReportHead subtitle={subtitle} note={note} />
      <section className="drc-duel">
        <TeamHalf side="best" team={recap.best} empty="No team started a player" />
        <TeamHalf side="worst" team={recap.worst} empty={recap.best ? 'Only one team started players' : 'No team started a player'} />
      </section>
      <section className="drc-pair">
        <MoveCard dir="up" moves={recap.rise} empty="No team gained points" />
        <MoveCard dir="down" moves={recap.fall} empty="No team lost points" />
      </section>
      <section className="drc-pair">
        <LinesPanel title="Lines of the night" icon="flame" players={recap.lines} empty="No lines yet" markLineup />
        <LinesPanel title="FA of the night" icon="tag" players={recap.freeAgents} empty="No free agents" paper />
      </section>
      {/* A night with a pickup that qualifies has three blocks in this row; any other night, the two. */}
      <section className={recap.pickup ? 'drc-pair drc-trio' : 'drc-pair'} data-testid="recap-solos">
        <SoloCard dir="down" title={recap.pickup ? 'Worst starter' : 'Worst starter performance'} icon="down" player={recap.started} empty="No starter with a line" />
        <SoloCard dir="up" title={recap.pickup ? 'Best bench' : 'Best bench performance'} icon="bench" player={recap.benched} empty="No bench player with a line" />
        {recap.pickup && (
          <SoloCard
            dir="pick" title="Best pickup" icon="pickup" player={recap.pickup} empty="" light
            tag={`Added ${recap.pickup.addedOn}`}
          />
        )}
      </section>
      <section className="drc-pair">
        <SurprisePanel dir="up" side={recap.boom} />
        <SurprisePanel dir="down" side={recap.bust} />
      </section>
      <footer className="drc-foot">
        <span>{teamsLeftOut ? 'Averages, rankings, last 1 day, teams that played' : 'Averages, rankings, last 1 day'}</span>
        <span>{weightsNote(weights)}</span>
        <span>Lines, boom and bust from last night</span>
      </footer>
    </div>
  )
}

export const DailyRecapLoadingCard = ({ fontCss }: { dark: boolean; fontCss?: string }) => (
  <div className="share-card share-card--recap">
    {fontCss && <style>{fontCss}</style>}
    <ReportHead subtitle="Last night" />
    <div className="drc-loading">Loading last night</div>
  </div>
)
