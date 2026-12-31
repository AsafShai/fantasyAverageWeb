import type { ReactNode } from 'react'
import DateRangePicker from '../../components/DateRangePicker'
import { NbaCount, OnCourt, SlotTag } from '../../components/team/boardParts'
import type { TeamBoard } from '../../hooks/useTeamBoard'
import type { TeamDetailPage } from '../../hooks/useTeamDetailPage'
import { zScoreHeatColor } from '../../utils/colorUtils'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { BottomSheet, InjuryMark, PhoneButton, Segmented, SwitchTrack } from '../../ui'

interface SheetProps {
  open: boolean
  onClose: () => void
}

function Switch({ on, onChange, label, note }: { on: boolean; onChange: (on: boolean) => void; label: string; note?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="mr-tm-option" onClick={() => onChange(!on)}>
      <span>{label}{note && <small>{note}</small>}</span>
      <SwitchTrack on={on} />
    </button>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="mr-tm-option"><span>{label}</span>{children}</div>
}

/** The choices that sit in the row above the table on a computer. */
export function BoardOptions({ t, board, open, onClose, picking, onPicking }: SheetProps & {
  t: TeamDetailPage
  board: TeamBoard
  picking: boolean
  onPicking: (on: boolean) => void
}) {
  const night = t.viewId === 'night'
  const period = t.view === 'period'
  return (
    <BottomSheet open={open} onClose={onClose} title="View options" action={<PhoneButton size="sm" onClick={onClose}>Done</PhoneButton>}>
      <div className="mr-tm-options">
        <label className="mr-tm-option">
          <span>Jump to a date</span>
          <input
            type="date" className="mr-tm-date" value={t.night} min={t.firstNight} max={t.lastNight}
            onChange={event => {
              const date = event.target.value
              if (date >= t.firstNight && date <= t.lastNight) t.pickNight(date)
            }}
          />
        </label>
        {night && t.isTonight && <Switch label="No spoilers" note="Hides tonight's scores and stats" on={t.noSpoilers} onChange={t.setNoSpoilers} />}
        {board.canFilterPlayed && <Switch label="Only players who played" on={t.onlyPlayed} onChange={t.setOnlyPlayed} />}
        {board.canColor && <Switch label="Heatmap" note="Colors every number by its Z score" on={t.heatmap} onChange={t.setHeatmap} />}
        {period && (
          <>
            <Row label="Numbers">
              <Segmented
                label="Numbers" size="sm" className="mr-fit"
                options={[{ value: 'game', label: 'Per game' }, { value: 'total', label: 'Totals' }]}
                value={t.showAverages ? 'game' : 'total'}
                onChange={value => t.setShowAverages(value === 'game')}
              />
            </Row>
            <Row label="Sort by">
              <Segmented
                label="Sort by" size="sm" className="mr-fit"
                options={[{ value: 'lineup', label: 'Lineup' }, { value: 'rank', label: 'Rank' }, { value: 'gp', label: 'Games' }]}
                value={!t.sort ? 'lineup' : t.sort.key === 'rank' || t.sort.key === 'gp' ? t.sort.key : 'none'}
                onChange={value => {
                  if (value === 'lineup') t.resetSort()
                  else if (value !== 'none' && t.sort?.key !== value) t.onSort(value)
                }}
              />
            </Row>
            <Switch label="Choose who counts" note="Tick boxes beside the players" on={picking} onChange={on => { onPicking(on); if (on) onClose() }} />
          </>
        )}
      </div>
    </BottomSheet>
  )
}

export function CustomDates({ t, open, onClose }: SheetProps & { t: TeamDetailPage }) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Custom dates">
      <DateRangePicker
        seasonStart={t.leagueSummary?.season_start}
        initialStart={t.customRange?.start ?? ''}
        initialEnd={t.customRange?.end ?? ''}
        onApply={range => { t.pickRange(range); onClose() }}
      />
    </BottomSheet>
  )
}

/** What the colors and short words in the table mean. */
export function ColorsKey({ open, onClose }: SheetProps) {
  const dark = useIsDarkTheme()
  return (
    <BottomSheet open={open} onClose={onClose} title="Colors and statuses">
      <ul className="mr-tm-key">
        <li>
          <span className="mr-tm-key-heat" aria-hidden="true">
            {[-2.5, -1, 0, 1, 2.5].map(z => <i key={z} style={{ backgroundColor: zScoreHeatColor(z, 2.5, dark) }} />)}
          </span>
          Heatmap: red is below the league average, green is above it
        </li>
        <li><span className="mr-tm-punted" aria-hidden="true"><b>FT%</b></span> Faded column: a category you punt. It does not count in the Z</li>
        <li><span className="mr-tm-key-line" aria-hidden="true" /> Orange line: half of a back-to-back</li>
        <li><span className="mr-tm-ahead"><span className="mr-tm-matchup mr-up">3PM #25 ›</span></span> The opponent's weakest defense and its rank out of 30. Tap the game for the matchup and projection</li>
        <li><span className="mr-tm-clock"><i aria-hidden="true" /></span> Green dot: the game is on now</li>
        <li><OnCourt /> and a blue ring around the photo: he is on the court right now</li>
        <li><span className="mr-tm-key-new" aria-hidden="true">8</span> A number that lights up just changed. The page updates by itself every minute</li>
        <li><span className="mr-tm-key-pair"><SlotTag slot="PG" /><SlotTag slot="BE" /><SlotTag slot="IR" /></span> Starting slot, bench, injured reserve</li>
        <li><span className="mr-tm-key-pair"><InjuryMark status="Out" /><InjuryMark status="Doubtful" /><InjuryMark status="Questionable" /><InjuryMark status="Probable" /></span> Out, doubtful, questionable, probable: the NBA injury report</li>
        <li><InjuryMark status="Day-To-Day" source="espn" hint={false} /> Tagged ESPN: ESPN's status, when his team has no NBA report that day</li>
        <li><span className="mr-tm-key-pair"><NbaCount count={11} volume="high" /><NbaCount count={7} volume="normal" /><NbaCount count={3} volume="low" /></span> NBA games that day: 10 or more, 6 to 9, 5 or fewer</li>
      </ul>
    </BottomSheet>
  )
}
