import type { ReactNode } from 'react'
import SlateDatePicker from '../../../components/boxScores/SlateDatePicker'
import { teamFilterLabel, toggleHiddenTeam, type NightTeamRef } from '../../../components/fantasyNight/fantasyNight'
import { BottomSheet, Segmented, useSheetHistory } from '../../ui'
import '../../nba/nba.css'
import './fantasyNight.css'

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
  playerFilterSwitch: ReactNode
  startersOnly: boolean
  onStartersOnly: (on: boolean) => void
  teamOptions: NightTeamRef[]
  hiddenTeams: string[]
  onHiddenTeams: (hidden: string[]) => void
  myTeamId: number | null
  share: ReactNode
  summary: ReactNode
  /** Count live games: only while a game is on. */
  liveBar: ReactNode
  /** The category weights panel, or null on a night with nothing played. */
  weights: ReactNode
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
        className={`mr-select mr-wide ${active ? 'mr-fn-sel-on' : ''}`.trim()}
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
          <span className="mr-fn-sheet-actions">
            {active
              ? <button type="button" className="mr-link" onClick={() => onChange([])}>Select all</button>
              : <button type="button" className="mr-link" onClick={() => onChange(options.map(option => option.key))}>Clear</button>}
            <button type="button" className="mr-link" onClick={sheet.hide}>Done</button>
          </span>
        )}
      >
        <div role="group" aria-label="Fantasy teams">
          {options.map(option => (
            <label key={option.key} className="mr-opt mr-fn-check">
              <input type="checkbox" checked={!hidden.includes(option.key)} onChange={() => onChange(toggleHiddenTeam(hidden, option.key))} />
              <span className="mr-fn-check-name">{option.name}</span>
              {myTeamId != null && option.teamId === myTeamId && <span className="mr-fn-mine">My Team</span>}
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
    byPlayers, viewSwitch, playerFilterSwitch,
    startersOnly, onStartersOnly, teamOptions, hiddenTeams, onHiddenTeams, myTeamId, share, summary, liveBar, weights, ledeWeights, body,
  } = props
  return (
    <div className="mr-root mr-nba mr-fn" data-testid="mobile-fantasy-night">
      <div className="mr-nba-head">
        <div className="mr-fn-titlerow">
          <h1 className="mr-nba-title">Fantasy Night</h1>
          {share}
        </div>
        <p className="mr-nba-lede">
          {byPlayers
            ? `Every player who got on the floor, ranked by Night Z${ledeWeights ? ' using your category weights' : ''}.`
            : <>Every fantasy team that played, and each player’s Night Z: the average of the category Z’s under each stat{ledeWeights}.</>}
        </p>
      </div>

      {viewSwitch}
      {byPlayers ? playerFilterSwitch : <Segmented
        label="Players shown"
        options={[{ value: 'all', label: 'All players' }, { value: 'starters', label: 'Starters only' }]}
        value={startersOnly ? 'starters' : 'all'}
        onChange={(value) => onStartersOnly(value === 'starters')}
        className="mr-nba-grow-0"
      />}

      <div className="mr-nba-datenav">
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Previous day" disabled={!prevDate} onClick={() => prevDate && onGoTo(prevDate)}>‹</button>
        <SlateDatePicker date={date} label={dateLabel} min={min} max={max} onChange={onGoTo} />
        <button type="button" className="mr-btn mr-nba-sq" aria-label="Next day" disabled={!nextDate} onClick={() => nextDate && onGoTo(nextDate)}>›</button>
        {showHome && <button type="button" className="mr-btn" onClick={onHome}>{homeLabel}</button>}
      </div>

      {!byPlayers && <TeamSheet options={teamOptions} hidden={hiddenTeams} onChange={onHiddenTeams} myTeamId={myTeamId} />}
      {weights}

      {summary}
      {liveBar}
      {body}
    </div>
  )
}
