import { useState, type CSSProperties, type ReactNode } from 'react'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import { CATEGORY_DISPLAY_NAMES } from '../../hooks/useTeamDetailPage'
import { useGetRankChangesQuery } from '../../store/api/fantasyApi'
import type { TeamDetail } from '../../types/api'
import { averagesNote, liveSectionNote, startersNote, tonightGp, tonightPoints } from '../../utils/live'
import { orderCategories } from '../../utils/statOrder'
import SlotUsageTable from '../SlotUsageTable'
import TeamTrades from './TeamTrades'
import { hasSlotUsage } from '../../utils/slotUsageAnalysis'
import { useBoxHeight } from './useBoxHeight'
import { useTeamTrades } from './useTeamTrades'

/** The team's own numbers: the right column on a computer, the other tabs on a phone. */

interface TeamPart {
  t: TeamDetailPage
  team: TeamDetail
}

/** League-best is solid blue, top half light blue, bottom third orange. */
function categoryTone(points: number, teamCount: number): string {
  if (points >= teamCount) return 'mr-tm-cat-top'
  const share = points / Math.max(teamCount, 1)
  if (share >= 0.66) return 'mr-tm-cat-high'
  if (share > 0.33) return 'mr-tm-cat-mid'
  return 'mr-tm-cat-low'
}

function CategoryTiles({ t, team }: TeamPart) {
  const points = team.category_ranks
  return (
    <div className="mr-tm-cats" role="list" aria-label="Category points">
      {orderCategories(Object.keys(points)).map(category => (
        <div
          key={category}
          role="listitem"
          className={`mr-tm-cat ${categoryTone(points[category], t.teamCount)}`}
          aria-label={`${category}: ${points[category]} points`}
        >
          <span>{category}</span>
          <b>{points[category]}</b>
        </div>
      ))}
    </div>
  )
}

/** "▲2 since yesterday"; nothing until it is known. */
function RankMove({ teamId }: { teamId: number }) {
  const { data } = useGetRankChangesQuery('averages')
  const move = data?.teams?.find(team => team.team_id === teamId)?.rank_delta
  if (typeof move !== 'number') return null
  return (
    <span className={move > 0 ? 'mr-tm-up' : move < 0 ? 'mr-tm-down' : 'mr-meta'} title="Rank change since yesterday (averages)">
      {move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : '–'} since yesterday
    </span>
  )
}

export function TonightPoints({ team }: { team: TeamDetail }) {
  const points = tonightPoints(team.live, team.tonight)
  if (!points) return null
  return <span className={(team.tonight?.points ?? 0) < 0 ? 'mr-tm-down' : 'mr-tm-up'}>{points}</span>
}

const Tonight = ({ children }: { children: string | null }) => (children ? <span className="mr-tm-up">{children}</span> : null)

/** Rank, points, games played, and the points of each category. */
export function TeamSummary({ t, team }: TeamPart) {
  const playing = startersNote(team.live, team.tonight)
  return (
    <>
      <dl className="mr-tm-facts">
        <div>
          <dt>Rank</dt>
          <dd><b>#{team.ranking_stats.rank ?? '—'}</b><RankMove teamId={team.team.team_id} /></dd>
        </div>
        <div>
          <dt>Points</dt>
          <dd><b>{team.ranking_stats.total_points}</b><TonightPoints team={team} /></dd>
        </div>
        <div>
          <dt>GP</dt>
          <dd><b>{team.raw_averages.gp}</b><Tonight>{tonightGp(team.live, team.tonight)}</Tonight></dd>
        </div>
      </dl>
      <CategoryTiles t={t} team={team} />
      {playing && <p className="mr-meta" data-testid="starters-playing-note">{playing}</p>}
    </>
  )
}

export function SlotUsagePart({ t, team }: TeamPart) {
  const note = liveSectionNote(team.live, 'slots')
  return (
    <>
      <SlotUsageTable slotUsage={team.slot_usage} pace={t.slotPace} tonightNote={t.slotTonight} />
      {note && <p className="mr-meta">{note}</p>}
    </>
  )
}

const percent = (value: number) => `${(value * 100).toFixed(2)}%`

export function ShootingPart({ t, team }: TeamPart) {
  const { shot_chart: shots } = team
  const note = averagesNote(team.live, 'averages', t.phone) ?? liveSectionNote(team.live, 'stats')
  return (
    <>
      <dl className="mr-tm-shooting">
        <div><dt>Field goals</dt><dd>{shots.fgm}/{shots.fga} ({percent(shots.fg_percentage)})</dd></div>
        <div><dt>Free throws</dt><dd>{shots.ftm}/{shots.fta} ({percent(shots.ft_percentage)})</dd></div>
      </dl>
      <dl className="mr-tm-averages" aria-label="Averages per game">
        {t.perGameCategories.map(key => (
          <div key={key} title={`${CATEGORY_DISPLAY_NAMES[key] ?? key} per game`}>
            <dt>{key}</dt>
            <dd>{(team.raw_averages.stats?.[key] ?? 0).toFixed(2)}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mr-meta">{note}</p>}
    </>
  )
}

function RailCard({ title, open: startsOpen = true, children }: { title: string; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startsOpen)
  return (
    <section className="mr-tm-panel" aria-label={title}>
      <h2>
        <button type="button" className="mr-fold mr-tm-fold" aria-expanded={open} onClick={() => setOpen(now => !now)}>
          {title}
          <svg className={`mr-fold-chev${open ? '' : ' mr-fold-closed'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </h2>
      {open && children}
    </section>
  )
}

export function TeamRail({ t, team }: TeamPart) {
  const { hasTrades, isLoading, isError } = useTeamTrades(team.team.team_id)
  const [rail, height] = useBoxHeight<HTMLElement>()
  return (
    <aside ref={rail} className="mr-tm-rail" aria-label="Team numbers" style={{ '--rail': `${height}px` } as CSSProperties}>
      <section className="mr-tm-panel" aria-label="Team summary"><TeamSummary t={t} team={team} /></section>
      {hasSlotUsage(team.slot_usage) && (
        <section className="mr-tm-panel" id="slot-usage" aria-label="Slot usage">
          <h2>Slot usage</h2>
          <SlotUsagePart t={t} team={team} />
        </section>
      )}
      <RailCard title="Shooting and averages"><ShootingPart t={t} team={team} /></RailCard>
      {hasTrades && !isLoading && !isError && <RailCard title="Trades"><TeamTrades teamId={team.team.team_id} /></RailCard>}
    </aside>
  )
}
