import type { ReactNode } from 'react'
import SlateDatePicker from '../../../components/boxScores/SlateDatePicker'
import { teamFilterLabel, toggleHiddenTeam, type NightTeamRef } from '../../../components/fantasyNight/fantasyNight'
import { BottomSheet, useSheetHistory, Checkbox } from '../../../ui'
import { WeightedMark } from '../../../components/WeightedMark'
import '../../nba/nba.css'

interface MobileFantasyNightProps {
  date: string
  dateLabel: string
  min?: string
  max?: string
  prevDate: string | null
  nextDate: string | null
  showHome: boolean
  homeLabel: string
  onGoTo: (date: string) => void
  onHome: () => void
  byPlayers: boolean
  viewSwitch: ReactNode
  playersShownSwitch: ReactNode
  teamOptions: NightTeamRef[]
  hiddenTeams: string[]
  onHiddenTeams: (hidden: string[]) => void
  myTeamId: number | null
  share: ReactNode
  summary: ReactNode
  /** Count live games: only while a game is on. */
  liveBar: ReactNode
  /** Added to the lede when the weights are not even. */
  ledeWeights: string
  body: ReactNode
}

/** Fantasy team checklist in a bottom sheet: every team ticked by default. */
function TeamSheet({ options, hidden, onChange, myTeamId }: { options: NightTeamRef[]; hidden: string[]; onChange: (hidden: string[]) => void; myTeamId: number | null }) {
  const sheet = useSheetHistory('fantasy-night-teams')
  const label = teamFilterLabel(options, hidden)
  const active = options.some(option => hidden.includes(option.key))
  return (
    <>
      <button
        type="button"
        className={`mr-select mr-wide ${active ? 'border-mr-primary! text-mr-primary!' : ''}`.trim()}
        aria-haspopup="dialog"
        aria-expanded={sheet.open}
        aria-label={`Fantasy teams: ${label}`}
        onClick={sheet.show}
      >
        <span className="mr-select-label">{label}</span>
        <span className="mr-caret" aria-hidden="true">▾</span>
      </button>
      <BottomSheet
        open={sheet.open}
        onClose={sheet.hide}
        title="Fantasy teams"
        action={(
          <span className="inline-flex gap-3.5">
            {active
              ? <button type="button" className="mr-link" onClick={() => onChange([])}>Select all</button>
              : <button type="button" className="mr-link" onClick={() => onChange(options.map(option => option.key))}>Clear</button>}
            <button type="button" className="mr-link" onClick={sheet.hide}>Done</button>
          </span>
        )}
      >
        <div role="group" aria-label="Fantasy teams">
          {options.map(option => (
            <label key={option.key} className="mr-opt flex! items-center gap-2.5">
              <Checkbox className="size-4.5 shrink-0 accent-mr-primary" checked={!hidden.includes(option.key)} onChange={() => onChange(toggleHiddenTeam(hidden, option.key))} />
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
              {myTeamId != null && option.teamId === myTeamId && <span className="shrink-0 text-xs/normal font-semibold text-mr-primary">My Team</span>}
            </label>
          ))}
        </div>
      </BottomSheet>
    </>
  )
}

/**
 * Fantasy Night on a phone: choose a view and its filters, then show the
 * same team cards or player table as desktop.
 * Data, URL and filters stay in pages/FantasyNight.
 */
export default function MobileFantasyNight(props: MobileFantasyNightProps) {
  const {
    date, dateLabel, min, max, prevDate, nextDate, showHome, homeLabel, onGoTo, onHome,
    byPlayers, viewSwitch, playersShownSwitch,
    teamOptions, hiddenTeams, onHiddenTeams, myTeamId, share, summary, liveBar, ledeWeights, body,
  } = props
  return (
    <div className="mr-root mr-page" data-testid="mobile-fantasy-night">
      <div className="mr-nba-head">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="mr-page-title mr-gradient-text">Fantasy Night</h1>
            <WeightedMark />
          </div>
          {share}
        </div>
        <p className="mr-nba-lede">
          {byPlayers
            ? `Every player who got on the floor, ranked by Night Z${ledeWeights ? ' using your category weights' : ''}.`
            : <>Every fantasy team that played, and each player’s Night Z: the average of the category Z’s under each stat{ledeWeights}.</>}
        </p>
      </div>

      {viewSwitch}
      {playersShownSwitch}

      <div className="mr-nba-datenav">
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Previous day" disabled={!prevDate} onClick={() => prevDate && onGoTo(prevDate)}>‹</button>
        <SlateDatePicker date={date} label={dateLabel} min={min} max={max} onChange={onGoTo} />
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Next day" disabled={!nextDate} onClick={() => nextDate && onGoTo(nextDate)}>›</button>
        {showHome && <button type="button" className="mr-btn" onClick={onHome}>{homeLabel}</button>}
      </div>

      {!byPlayers && <TeamSheet options={teamOptions} hidden={hiddenTeams} onChange={onHiddenTeams} myTeamId={myTeamId} />}

      {summary}
      {liveBar}
      {body}
    </div>
  )
}
